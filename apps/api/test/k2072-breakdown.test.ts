// K-2072 の一時の測り（数を取ったら消す）：何が大きいのかを関数ごとに並べ、線の高さごとの効きを比べる。
import { describe, expect, it } from "vitest";
import { createPool } from "@kaname/db/pool";
import { ADMIN, kb, memoryKit, READS, say, wait, type MemoryKit } from "./_memory-kit.js";
import { startPooler } from "./_pooler.js";

interface Ctx {
  name: string;
  ident: string | null;
  bytes: number;
}
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const chunk = (label: string, rows: unknown[], n = 20) => {
  for (let i = 0; i < rows.length; i += n) say(label, rows.slice(i, i + n));
};
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)] ?? 0;

async function breakdown(k: MemoryKit, label: string) {
  const ctx = await k.onPool(
    async (c) =>
      (await c.query<Ctx>("select name, ident, total_bytes::float8 as bytes from pg_backend_memory_contexts")).rows,
  );
  const fns = (
    await k.admin.query<{ f: string; src: string; trig: boolean }>(
      `select p.oid::regprocedure::text as f, p.prosrc as src, p.prorettype = 'trigger'::regtype as trig
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
        where n.nspname in ('public', 'app', 'kaname_auth') and l.lanname = 'plpgsql'`,
    )
  ).rows.map((x) => ({ ...x, src: norm(x.src), key: x.f.replace(/^app\./, "").split("(")[0]! }));
  const loaded = new Set(
    ctx.filter((c) => c.name === "PL/pgSQL function").map((c) => c.ident!.replace(/^app\./, "").split("(")[0]!),
  );
  const live = fns.filter((f) => loaded.has(f.key));
  const by = new Map<string, { fns: number; fn: number; plans: number; src: number; query: number; plan: number }>();
  const add = (key: string, k2: "fn" | "src" | "query" | "plan", bytes: number) => {
    const r = by.get(key) ?? { fns: 0, fn: 0, plans: 0, src: 0, query: 0, plan: 0 };
    r[k2] += bytes;
    if (k2 === "fn") r.fns += 1;
    if (k2 === "src") r.plans += 1;
    by.set(key, r);
  };
  const cache = new Map<string, string>();
  const owner = (ident: string | null): string => {
    const t = norm(ident ?? "").slice(0, 900);
    if (/^SELECT 1 FROM ONLY/.test(t)) return "(外のキーの確かめ)";
    const hit = cache.get(t);
    if (hit) return hit;
    const f = live.find((x) => x.src.includes(t));
    const out = f ? f.key : `(分からない) ${t.slice(0, 60)}`;
    cache.set(t, out);
    return out;
  };
  let last = "";
  const texts = new Map<string, { n: number; bytes: number }>();
  for (const c of ctx) {
    if (c.name === "PL/pgSQL function") add(c.ident!.replace(/^app\./, "").split("(")[0]!, "fn", c.bytes);
    else if (c.name === "CachedPlanSource") add((last = owner(c.ident)), "src", c.bytes);
    else if (c.name === "CachedPlanQuery") add(last, "query", c.bytes);
    else if (c.name === "CachedPlan") add(owner(c.ident), "plan", c.bytes);
    if (c.name.startsWith("CachedPlan")) {
      const key = c.name === "CachedPlanQuery" ? "" : norm(c.ident ?? "").slice(0, 100);
      const t = texts.get(key) ?? { n: 0, bytes: 0 };
      texts.set(key, { n: t.n + (c.name === "CachedPlanSource" ? 1 : 0), bytes: t.bytes + c.bytes });
    }
  }
  const rows = [...by].map(([f, r]) => ({ f, ...r, sum: r.fn + r.src + r.query + r.plan }));
  rows.sort((a, b) => b.sum - a.sum);
  const trig = new Set(fns.filter((f) => f.trig).map((f) => f.key));
  const total = rows.reduce((a, r) => a + r.sum, 0);
  say(`${label} まとめ`, {
    totalKB: kb(ctx.reduce((a, c) => a + c.bytes, 0)),
    fnsKB: kb(total),
    n: rows.length,
    top10: kb(rows.slice(0, 10).reduce((a, r) => a + r.sum, 0)),
    top50: kb(rows.slice(0, 50).reduce((a, r) => a + r.sum, 0)),
    trigKB: kb(rows.filter((r) => trig.has(r.f)).reduce((a, r) => a + r.sum, 0)),
  });
  chunk(
    `${label} 関数（名前・写し・文の数・組立・元・元の文・計画・計 KB）`,
    rows.slice(0, 160).map((r) => [r.f, r.fns, r.plans, kb(r.fn), kb(r.src), kb(r.query), kb(r.plan), kb(r.sum)]),
  );
  const dup = [...texts].filter(([t, r]) => t && r.n > 1).sort((a, b) => b[1].bytes - a[1].bytes);
  chunk(
    `${label} 同じ文（字・数・KB・元の文は含まない）`,
    dup.slice(0, 40).map(([t, r]) => [t, r.n, kb(r.bytes)]),
  );
}

const SIZE = "select app.connection_bytes()::float8 as b";
const sizeOf = (k: MemoryKit) => k.onPool(async (c) => (await c.query<{ b: number }>(SIZE)).rows[0]!.b);

describe("K-2072 一時の測り", () => {
  it("内訳", async () => {
    const k = await memoryKit();
    try {
      let at = await sizeOf(k);
      const first: [string, number, number][] = [];
      await k.readAll(async (path, _s, ms) => {
        const now = await sizeOf(k);
        first.push([path, kb(now - at), Math.round(ms)]);
        at = now;
      });
      const warm: number[] = [];
      await k.readAll((_p, _s, ms) => void warm.push(ms));
      say("読む口 1 回目と 2 回目の時間", {
        n: first.length,
        cold: Math.round(first.reduce((a, r) => a + r[2], 0)),
        warm: Math.round(warm.reduce((a, r) => a + r, 0)),
      });
      chunk(
        "読む口ごとの増え（道・KB・1 回目 ms・2 回目 ms）",
        first
          .map((r, i) => [...r, Math.round(warm[i]!)] as const)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 60),
      );
      await breakdown(k, "読む");
      const ms: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const t0 = performance.now();
        await k.daily();
        ms.push(Math.round(performance.now() - t0));
      }
      say("毎日の時間（読む口の後）", ms);
      await k.writeAll();
      await k.writeAll();
      await breakdown(k, "混ぜた");
      const cost = await k.onPool(async (c) => {
        const out: number[] = [];
        for (let i = 0; i < 20; i += 1) {
          const t0 = performance.now();
          await c.query(SIZE);
          out.push(performance.now() - t0);
        }
        return out;
      });
      say("大きさを読む時間（混ぜた後）", { p50: pct(cost, 0.5), max: Math.max(...cost), bytes: kb(await sizeOf(k)) });
      await k.admin.query(
        "select pg_terminate_backend(pid) from pg_stat_activity where usename = 'kaname_app' and datname = current_database()",
      );
      await wait(500);
      const cold: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const t0 = performance.now();
        await k.daily();
        cold.push(Math.round(performance.now() - t0));
      }
      say("毎日の時間（作り直した直後から）", cold);
      await breakdown(k, "毎日");
    } finally {
      await k.close();
    }
  }, 400_000);

  for (const mb of [0, 32, 24, 16])
    it(`線 ${mb}`, async () => {
      const pooler = await startPooler(ADMIN, 6);
      const pool = createPool({
        databaseUrl: pooler.url("kaname_app"),
        max: 12,
        ...(mb ? { limit: { maxBytes: mb * 1024 * 1024, maxAgeMs: 1_800_000 } } : {}),
      });
      const k = await memoryKit(pool);
      try {
        let seed = 7;
        const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        const peaks: number[] = [];
        const sums: number[] = [];
        let on = true;
        const watch = (async () => {
          while (on) {
            const r = await k.rss(pooler.pids("kaname_app"));
            peaks.push(Math.max(0, ...r));
            sums.push(r.reduce((a, b) => a + b, 0));
            await wait(100);
          }
        })();
        const daily: number[] = [];
        const read: number[] = [];
        const errors: string[] = [];
        const before = pooler.opened.length;
        const t0 = Date.now();
        const worker = async () => {
          for (let i = 0; i < 130; i += 1) {
            const t = performance.now();
            if (rand() < 0.4) {
              await k.daily().catch((e: Error) => errors.push(e.message.slice(0, 200)));
              daily.push(performance.now() - t);
            } else {
              const s = await k.readOne(Math.floor(rand() * READS.length));
              if (s === 500) errors.push("読む 500");
              read.push(performance.now() - t);
            }
          }
        };
        await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
        const ms = Date.now() - t0;
        on = false;
        await watch;
        const r1 = (n: number) => Math.round(n * 10) / 10;
        say(`線 ${mb} MB`, {
          ms,
          opened: pooler.opened.length,
          before,
          openMs: r1(
            pct(
              pooler.opened.map((o) => o.tookMs),
              0.5,
            ),
          ),
          oneMaxKB: Math.max(...peaks),
          sumMaxKB: Math.max(...sums),
          sumP50KB: pct(sums, 0.5),
          daily: [0.5, 0.95, 1].map((p) => r1(pct(daily, p))),
          read: [0.5, 0.95, 1].map((p) => r1(pct(read, p))),
          errors: errors.length,
          first: errors.slice(0, 5),
          seen: Object.fromEntries(k.seen),
        });
        expect(errors).toEqual([]);
      } finally {
        await k.close();
        await pooler.close();
      }
    }, 300_000);
});
