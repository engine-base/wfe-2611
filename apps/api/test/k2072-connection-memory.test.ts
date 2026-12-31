// K-2072「使い続けた DB の接続 1 本のメモリ」を測る。増え止まるか・増え続けるか・何が減らすかを、CI の記録に数で残す（[k2072-mem] の行）。
//   Pool の先の接続は束ね役が使い回すので、ここでは 1 本の接続に同じ仕事を 1・10・50・200 回流して読む。
//   行 ID（K2072-MEM-001〜004）は 11_tickets/K-2072.md の表と 1 対 1。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ActionGateway, RateLimiter } from "@kaname/actions";
import { createAuth } from "@kaname/auth";
import { migrateAuth } from "@kaname/auth/migrate";
import type { Config } from "@kaname/config";
import { ENDPOINTS } from "@kaname/contracts";
import { MemoryVault, SecretsGateway } from "@kaname/secrets";
import { ObjectStore } from "@kaname/storage";
import { localDriver } from "@kaname/storage/local";
import { HOOK_MODULES } from "../src/hooks/all.generated.js";
import { buildHooks } from "../src/hooks/registry.js";
import { applyFuzzLimits } from "./fuzz/limits.js";
import { makeHarness, type Harness, type Who } from "./harness.js";
import { jstDay } from "./jst-clock.js";

const ADMIN = process.env["DATABASE_URL"]!;
const MARKS = [1, 10, 50, 200];
/** 1 つの仕事にかける上限。過ぎたら、そこまでの回数で測って終える（台の時間を取りすぎない） */
const BUDGET_MS = 150_000;
let h: Harness;
let admin: pg.Pool;
let authPool: pg.Pool;

const say = (what: string, v: unknown) => console.warn(`[k2072-mem] ${what} ${JSON.stringify(v)}`);
const kb = (n: number) => Math.round(n / 1024);

const BY_NAME = `select name, count(*)::int as n, sum(total_bytes)::float8 as total
  from pg_backend_memory_contexts group by name order by 3 desc`;
const BY_IDENT = `select name, left(regexp_replace(coalesce(ident, ''), '\\s+', ' ', 'g'), 90) as ident, count(*)::int as n,
    sum(total_bytes)::float8 as total
  from pg_backend_memory_contexts where name in ('CachedPlan', 'CachedPlanSource', 'CachedPlanQuery', 'PL/pgSQL function', 'SQL function')
  group by 1, 2 order by 4 desc limit 12`;

/** その接続が今持つメモリ：文脈の名前ごと（KB）と、OS から見た実メモリ（kB・今と、これまでの最大） */
async function memory(c: Pick<pg.ClientBase, "query">) {
  const pid = (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
  const rows = (await c.query<{ name: string; n: number; total: number }>(BY_NAME)).rows;
  const status = (
    await admin.query<{ s: string }>("select pg_read_file($1, 0, 8192) as s", [`/proc/${pid}/status`])
  ).rows[0]!.s;
  const os = (k: string) => Number(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(status)?.[1] ?? -1);
  return {
    pid,
    totalKB: kb(rows.reduce((a, r) => a + r.total, 0)),
    anonKB: os("RssAnon"),
    peakKB: os("VmHWM"),
    by: Object.fromEntries(rows.slice(0, 9).map((r) => [`${r.name}(${r.n})`, kb(r.total)])),
  };
}
async function onPool<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await h.pool.connect();
  try {
    return await fn(c);
  } finally {
    c.release();
  }
}
const now = () => onPool(memory);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 業務の接続を全部閉じ、次の仕事を新しい接続から始める */
async function fresh(): Promise<void> {
  await admin.query(
    "select pg_terminate_backend(pid) from pg_stat_activity where usename = 'kaname_app' and datname = current_database()",
  );
  for (let i = 0; i < 100 && h.pool.totalCount > 0; i += 1) await wait(50);
  expect(h.pool.totalCount).toBe(0);
}

/** DB 全体の読み書き（表ごとの全表の読み・書き換え・WAL・一時ファイル） */
async function activity() {
  await wait(1_500); // 統計が届くのを待つ
  const t = await admin.query<{ t: string; seq: number; tup: number; upd: number }>(
    `select relname as t, seq_scan::float8 as seq, seq_tup_read::float8 as tup, (n_tup_upd + n_tup_del)::float8 as upd
       from pg_stat_user_tables`,
  );
  const w = await admin.query<{ wal: number; tmp: number }>(
    `select pg_wal_lsn_diff(pg_current_wal_lsn(), '0/0')::float8 as wal, temp_bytes::float8 as tmp
       from pg_stat_database where datname = current_database()`,
  );
  return { tables: new Map(t.rows.map((r) => [r.t, r])), ...w.rows[0]! };
}
async function repeat(label: string, once: () => Promise<void>) {
  await fresh();
  const before = await activity();
  say(`${label} 0 回`, await now());
  const totals: Record<number, number> = {};
  const t0 = Date.now();
  let i = 0;
  while (i < MARKS.at(-1)! && Date.now() - t0 < BUDGET_MS) {
    await once();
    i += 1;
    if (!MARKS.includes(i)) continue;
    const m = await now();
    totals[i] = m.totalKB;
    say(`${label} ${i} 回`, m);
  }
  say(`${label} 終わり`, { times: i, ms: Date.now() - t0, connections: h.pool.totalCount, last: await now() });
  say(`${label} 大きい控え`, (await onPool((c) => c.query(BY_IDENT))).rows.map((r) => [r.name, r.ident, r.n, kb(r.total)]));
  const after = await activity();
  const diff = [...after.tables.values()].map((r) => {
    const b = before.tables.get(r.t);
    return { t: r.t, seq: r.seq - (b?.seq ?? 0), tup: r.tup - (b?.tup ?? 0), upd: r.upd - (b?.upd ?? 0) };
  });
  const top = (k: "tup" | "upd") => [...diff].sort((a, b) => b[k] - a[k]).slice(0, 8);
  say(`${label} DB 全体`, {
    walKBperTime: kb((after.wal - before.wal) / i),
    tempKB: kb(after.tmp - before.tmp),
    fullReads: top("tup").map((r) => [r.t, r.seq, r.tup]),
    rewrites: top("upd").map((r) => [r.t, r.upd]),
  });
  return totals;
}

beforeAll(async () => {
  h = await makeHarness();
  await migrateAuth(ADMIN);
  admin = new pg.Pool({ connectionString: ADMIN, max: 1 });
  await admin.query("grant pg_read_all_stats to kaname_app"); // 自分の接続の文脈を読むため（終わりに外す）
  const login = createAuth({
    authDatabaseUrl: ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@"),
    appPool: h.pool,
    secret: "k2072-mem-secret-0123456789-abcdefghij",
    baseURL: "http://localhost",
    poolMax: 2,
  });
  authPool = login.pool;
  const actions = new ActionGateway(h.repo, {}, new RateLimiter(600), 1_000, async () => {
    throw new Error("測る試験は外に出ない");
  });
  Object.assign(
    h.hooks,
    buildHooks(
      HOOK_MODULES,
      {
        auth: login.auth,
        appPool: h.pool,
        authPool,
        repo: h.repo,
        actions,
        objects: new ObjectStore(h.repo, localDriver(mkdtempSync(join(tmpdir(), "k2072-mem-"))), {
          signingSecret: "k2072-mem-files",
          externalSigner: { presignGet: async () => null },
        }),
        secrets: new SecretsGateway(h.repo, new MemoryVault(), randomBytes(32)),
        config: {
          opsEmail: "ops@example.com",
          webBaseUrl: "http://127.0.0.1",
          baseUrl: "http://127.0.0.1",
          bridgeReleaseDir: "",
          bridgeReleaseBase: "",
        } as unknown as Config,
      },
      "fuzz",
    ),
  );
  applyFuzzLimits(h, ENDPOINTS);
}, 180_000);
afterAll(async () => {
  await admin?.query("revoke pg_read_all_stats from kaname_app");
  await authPool?.end();
  await admin?.end();
  await h?.close();
});

const seen = new Map<string, number>();
async function hit(method: string, path: string, body?: unknown, who: Who = "boss"): Promise<Response> {
  const r = await h.fetch(
    new Request(`http://localhost/api/v1${path}`, {
      method,
      headers: { "content-type": "application/json", authorization: `Bearer ${who}`, "idempotency-key": randomUUID() },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const key = `${method} ${path.replace(/[0-9a-f-]{36}/g, ":id").replace(/\?.*/, "")} ${r.status}`;
  seen.set(key, (seen.get(key) ?? 0) + 1);
  return r;
}
const dataOf = async <T>(r: Response) => ((await r.json()) as { data: T }).data;

let kindId = "";
/** 毎日の仕事 1 回：作る・開く・一覧・話す・決める・直す・知る・消す */
async function daily(): Promise<void> {
  kindId ||= (await dataOf<{ id: string }[]>(await hit("GET", "/ticket_kinds")))[0]!.id;
  const made = await hit("POST", "/tickets", {
    scope_id: h.S.scopeRootA,
    kind_id: kindId,
    title: `測る ${randomUUID().slice(0, 8)}`,
    assignee_member_id: h.S.bossA,
    due_on: jstDay(3),
    body: { doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "測る" }] }] } },
  });
  expect(made.status, await made.clone().text()).toBe(201);
  const { id } = await dataOf<{ id: string }>(made);
  await hit("GET", `/tickets/${id}`);
  await hit("GET", "/tickets?limit=50");
  await hit("GET", "/shell");
  await hit("POST", `/tickets/${id}/messages`, { body: "測る字" });
  await hit("POST", `/tickets/${id}/decisions`, { text: "測る決め" });
  await hit("GET", `/tickets/${id}/timeline`);
  await hit("PATCH", `/tickets/${id}`, { title: "測る 2" });
  await hit("GET", "/members?limit=200");
  await hit("GET", "/notifications");
  await hit("GET", "/approvals/queue");
  await hit("DELETE", `/tickets/${id}`);
}
const READS = ENDPOINTS.filter(
  (e) => e.method === "GET" && (e.auth === "member" || e.auth === "ops") && !/:(?!id\b)/.test(e.path),
);
/** 読む口を全部 1 回ずつ */
async function readAll(): Promise<void> {
  for (const e of READS) {
    const id = h.S.rows[e.table]?.visible;
    const r = await h.call(e, e.auth === "ops" ? "ops" : "boss", id ? { id } : {});
    const key = `読む口 ${r.status}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
}
/** 書ける表の全部に、1 行ずつ足して・直して・戻す（引き金・行の守り・外のキーの確かめが全部動く） */
async function writeAll(): Promise<void> {
  await onPool(async (c) => {
    await c.query("begin");
    await c.query(
      "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)",
      [h.S.tenantA, h.S.bossA],
    );
    for (const [table, seed] of Object.entries(h.S.rows)) {
      if (!seed.insert) continue;
      const row = seed.insert(h.S.tenantA);
      const keys = Object.keys(row).filter((k) => row[k] !== null && row[k] !== undefined);
      const t = c.escapeIdentifier(table);
      const steps: [string, unknown[]][] = [
        [
          `insert into ${t} (${keys.map((k) => c.escapeIdentifier(k)).join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
          keys.map((k) => row[k]),
        ],
        [`update ${t} set ${c.escapeIdentifier(keys[0]!)} = ${c.escapeIdentifier(keys[0]!)}`, []],
      ];
      for (const [sql, params] of steps) {
        await c.query("savepoint s");
        const ok = await c.query(sql, params).then(
          () => true,
          () => false, // 直の書き込みを断る表もある。断られた数は記録に残す
        );
        await c.query(ok ? "release savepoint s" : "rollback to savepoint s");
        const key = `${sql.slice(0, 6)} ${ok ? "できた" : "断られた"}`;
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
    }
    await c.query("rollback");
  });
}
const flushSeen = (label: string) => {
  say(`${label} 答え`, Object.fromEntries(seen));
  seen.clear();
};

describe("K-2072 使い続けた接続 1 本のメモリ", () => {
  it("K2072-MEM-001 毎日の仕事（書く・読む）を 1 本の接続で繰り返す", async () => {
    const t = await repeat("毎日", daily);
    flushSeen("毎日");
    expect(t[1]).toBeGreaterThan(0);
  }, 400_000);

  it("K2072-MEM-002 読む口の全部を 1 本の接続で繰り返す", async () => {
    const t = await repeat("読む", readAll);
    flushSeen("読む");
    expect(t[1]).toBeGreaterThan(0);
  }, 400_000);

  it("K2072-MEM-003 書ける表の全部を 1 本の接続で繰り返し、控えを捨てる手の効きを見る", async () => {
    const t = await repeat("書く", writeAll);
    flushSeen("書く");
    expect(t[1]).toBeGreaterThan(0);
    // 全部を混ぜた接続（API の接続が行き着く形）で、捨てる手を軽い順に当てる
    await daily();
    await readAll();
    say("混ぜた後", await now());
    for (const sql of ["discard plans", "discard all"]) {
      await onPool((c) => c.query(sql));
      say(`混ぜた後 ${sql}`, await now());
    }
    await fresh();
    say("混ぜた後 接続を作り直す", await now());
    seen.clear();
  }, 400_000);

  it("K2072-MEM-004 自分たちの関数を全部 1 回ずつ呼んだ接続 1 本（関数の控えの上の目安）", async () => {
    const c = new pg.Client({ connectionString: ADMIN });
    await c.connect();
    try {
      say("関数 前", await memory(c));
      const fns = await c.query<{ call: string }>(
        `select format('select %s(%s)', p.oid::regproc,
                (select string_agg('null::' || format_type(a.t, null), ', ' order by a.i) from unnest(p.proargtypes) with ordinality a(t, i))) as call
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname in ('public', 'app') and p.prokind = 'f'
            and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
            and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`,
      );
      await c.query("begin");
      await c.query("set local statement_timeout = 2000");
      let ok = 0;
      for (const f of fns.rows) {
        await c.query("savepoint s");
        const done = await c.query(f.call).then(
          () => true,
          () => false, // 引数が空なので断る関数が多い。組み立ては済む
        );
        if (done) ok += 1;
        await c.query("rollback to savepoint s");
      }
      await c.query("rollback");
      say("関数 後", { fns: fns.rows.length, ok, ...(await memory(c)) });
      expect(fns.rows.length).toBeGreaterThan(100);
    } finally {
      await c.end();
    }
  }, 300_000);
});
