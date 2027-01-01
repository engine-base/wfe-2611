// K-2072 の測りの土台：業務 6 本＋認証 6 本の裏の接続を束ね役の代わりで使い回し、混ざった仕事を流して、実メモリと速さを読む。
import { createPool, poolsSettled } from "@kaname/db/pool";
import { ADMIN, memoryKit, READS, say, wait, type MemoryKit } from "./_memory-kit.js";
import { startPooler } from "./_pooler.js";

/** staging の束ね役の本数（役ごと） */
const SIZE = 6;
const WORKERS = 6;
const TURNS = 130;
const pct = (xs: readonly number[], p: number) =>
  Math.round(([...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)] ?? 0) * 10) / 10;

/** 裏の接続の実メモリの最大（kB）：業務 1 本・認証 1 本・同じ瞬間の 12 本の合計 */
export interface Peak {
  app: number;
  auth: number;
  sum: number;
}
export interface LoadResult {
  /** 毎日の仕事・読む口・ログインを混ぜている間 */
  usual: Peak;
  /** 続けて、書ける表の全部を 1 取引で 6 本同時に流した時（1 取引でいちばん太る仕事。取引の間は閉じない） */
  heavy: Peak;
  /** 作った裏の接続の数（業務・認証）。初めの 6 本ずつを含む */
  opened: number;
  authOpened: number;
  errors: string[];
}

/** maxUses が null なら上限なし。くじの種が同じなので、仕事の並びは毎回同じ */
export async function mixedLoad(label: string, maxUses: number | null): Promise<LoadResult> {
  const pooler = await startPooler(ADMIN, SIZE);
  const limit = maxUses === null ? null : { maxUses, maxAgeMs: 1_800_000 };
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
  const peaks: Record<"usual" | "heavy", Peak[]> = { usual: [], heavy: [] };
  let phase: keyof typeof peaks = "usual";
  let on = true;
  const watch = (async () => {
    while (on) {
      const at = phase;
      const [app, auth] = [await k.rss(pooler.pids("kaname_app")), await k.rss(pooler.pids("kaname_auth"))];
      const sum = [...app, ...auth].reduce((a, b) => a + b, 0);
      peaks[at].push({ app: Math.max(0, ...app), auth: Math.max(0, ...auth), sum });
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
  // 認証の接続も 6 本まで開かせる：12 人が同時に入る
  for (let i = 0; i < 2; i += 1) await Promise.all(Array.from({ length: 12 }, () => timed([], () => k.signIn(9))));
  phase = "heavy";
  await Promise.all(Array.from({ length: SIZE }, () => timed([], k.writeAll)));
  for (let i = 0; i < 60; i += 1) await k.readOne(i);
  on = false;
  await watch;
  const peak = (ps: readonly Peak[]): Peak => ({
    app: Math.max(...ps.map((p) => p.app)),
    auth: Math.max(...ps.map((p) => p.auth)),
    sum: Math.max(...ps.map((p) => p.sum)),
  });
  const out: LoadResult = {
    usual: peak(peaks.usual),
    heavy: peak(peaks.heavy),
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
      peaks.usual.map((p) => p.sum),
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

/** 種類の違う仕事だけを続けて流す（1 本がいちばん早く太る並び）：読む口の全部 → 書ける表の全部を 1 取引 → 毎日の仕事。
 *  1 つずつ流すので、束ね役の代わりは後から返った同じ 1 本を貸し続ける。1 つごとに実メモリを読み、最大（kB）を返す */
export async function widestLoad(maxUses: number): Promise<{ peakKB: number; opened: number; errors: string[] }> {
  const pooler = await startPooler(ADMIN, 3);
  const pool = createPool({ databaseUrl: pooler.url("kaname_app"), max: 3, limit: { maxUses, maxAgeMs: 1_800_000 } });
  const k = await memoryKit({ pool });
  try {
    const sizes: number[] = [];
    const errors: string[] = [];
    const look = async () => void sizes.push(Math.max(0, ...(await k.rss(pooler.pids("kaname_app")))));
    await k.readAll(async (path, status) => {
      if (status === 500) errors.push(path);
      await look();
    });
    const readKB = Math.max(...sizes);
    await k.writeAll();
    await look();
    await k.daily();
    await look();
    await poolsSettled();
    const out = { peakKB: Math.max(...sizes), opened: pooler.opened.length, errors };
    say("種類の違う仕事だけを続けた 1 本", { ...out, readKB, maxUses });
    return out;
  } finally {
    await k.close();
    await pooler.close();
  }
}
