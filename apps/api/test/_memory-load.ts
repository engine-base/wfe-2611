// K-2072 の測りの土台：業務 6 本＋認証 6 本の裏の接続を束ね役の代わりで使い回し、混ざった仕事を流して、実メモリと速さを読む。
import { createPool } from "@kaname/db/pool";
import { ADMIN, memoryKit, READS, say, wait, type MemoryKit } from "./_memory-kit.js";
import { startPooler } from "./_pooler.js";

export const MB = 1024 * 1024;
/** staging の束ね役の本数（役ごと） */
const SIZE = 6;
const WORKERS = 6;
const TURNS = 130;
const pct = (xs: readonly number[], p: number) =>
  Math.round(([...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)] ?? 0) * 10) / 10;

export interface LoadResult {
  /** 裏の接続 1 本の実メモリの最大（kB・業務と認証） */
  oneMaxKB: number;
  authMaxKB: number;
  /** 同じ瞬間の 12 本の合計の最大（kB） */
  sumMaxKB: number;
  /** 作った裏の接続の数（業務・認証）。初めの 6 本ずつを含む */
  opened: number;
  authOpened: number;
  errors: string[];
}

/** maxBytes が null なら上限なし。くじの種が同じなので、仕事の並びは毎回同じ */
export async function mixedLoad(label: string, maxBytes: number | null): Promise<LoadResult> {
  const pooler = await startPooler(ADMIN, SIZE);
  const limit = maxBytes === null ? null : { maxBytes, maxAgeMs: 1_800_000 };
  const pool = createPool({ databaseUrl: pooler.url("kaname_app"), max: 12, ...(limit ? { limit } : {}) });
  const k = await memoryKit({
    pool,
    auth: { url: pooler.url("kaname_auth"), poolMax: 12, ...(limit ? { connectionLimit: limit } : {}) },
  });
  try {
    return await run(label, k, pooler);
  } finally {
    await k.close();
    await pooler.close();
  }
}

async function run(label: string, k: MemoryKit, pooler: Awaited<ReturnType<typeof startPooler>>): Promise<LoadResult> {
  await k.signIn(0); // 使う人を先に作る
  const made = (user: string) => pooler.opened.filter((o) => o.user === user).length;
  const peaks: { app: number; auth: number; sum: number }[] = [];
  let on = true;
  const watch = (async () => {
    while (on) {
      const [app, auth] = [await k.rss(pooler.pids("kaname_app")), await k.rss(pooler.pids("kaname_auth"))];
      const sum = [...app, ...auth].reduce((a, b) => a + b, 0);
      peaks.push({ app: Math.max(0, ...app), auth: Math.max(0, ...auth), sum });
      await wait(100);
    }
  })();
  const times = { daily: [] as number[], read: [] as number[], login: [] as number[] };
  const errors: string[] = [];
  const timed = async (into: number[], fn: () => Promise<unknown>) => {
    const t = performance.now();
    await fn().catch((e: Error) => errors.push(e.message.slice(0, 200)));
    into.push(performance.now() - t);
  };
  const worker = async (w: number) => {
    let seed = 7 + w * 1_000;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < TURNS; i += 1) {
      if (rand() < 0.4) await timed(times.daily, k.daily);
      else
        await timed(times.read, async () => {
          if ((await k.readOne(Math.floor(rand() * READS.length))) === 500) errors.push("読む 500");
        });
      await timed(times.login, () => k.signIn(i));
    }
  };
  const t0 = Date.now();
  await Promise.all(Array.from({ length: WORKERS }, (_, w) => worker(w)));
  const ms = Date.now() - t0;
  // 書ける表の全部も 1 度に 6 本へ流す（一番太る仕事）
  await Promise.all(Array.from({ length: SIZE }, () => timed([], k.writeAll)));
  for (let i = 0; i < 60; i += 1) await k.readOne(i);
  on = false;
  await watch;
  const max = (key: "app" | "auth" | "sum") => Math.max(...peaks.map((p) => p[key]));
  const out: LoadResult = {
    oneMaxKB: max("app"),
    authMaxKB: max("auth"),
    sumMaxKB: max("sum"),
    opened: made("kaname_app"),
    authOpened: made("kaname_auth"),
    errors,
  };
  const spread = (xs: number[]) => [0.5, 0.95, 1].map((p) => pct(xs, p));
  say(`混ぜた仕事 ${label}`, {
    ...out,
    errors: errors.length,
    first: errors.slice(0, 5),
    ms,
    sumP50KB: pct(
      peaks.map((p) => p.sum),
      0.5,
    ),
    openMs: pct(
      pooler.opened.map((o) => o.tookMs),
      0.5,
    ),
    daily: spread(times.daily),
    read: spread(times.read),
    login: spread(times.login),
    logins: Object.fromEntries([...k.seen].filter(([key]) => key.startsWith("ログイン"))),
  });
  return out;
}
