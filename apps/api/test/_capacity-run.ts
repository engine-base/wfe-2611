// K-2072 人数の測り：箱・束ね役・API の実体・人を組み立て、人数を上げながら流して、数を 1 区切り 1 行で残す（[k2072-cap] の行）。
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import pg from "pg";
import { migrateAuth } from "@kaname/auth/migrate";
import { migrate } from "@kaname/db/migrate";
import { BOX_URL, squeeze, startBox, stopBox, type Box, type Limits } from "./_capacity-box.js";
import { spread, startChild, type Child } from "./_capacity-child.js";
import { addWide, BASE_URL, book, live, makePeople, SECRET, seedTickets, useApis, type Act, type Hit, type Person } from "./_capacity-people.js";
import { READS, wait } from "./_memory-kit.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPANIES = 10;
/** API の実体の数（仮の決め。1 つにつき業務 3・認証 2 なので、裏の 6 本ずつより多くなる） */
const INSTANCES = 4;
const POOLER_SIZE = 6;
/** 考える間（ms）：3〜13 秒、平均 8 秒に 1 操作（仮の決め） */
const THINK = [3_000, 13_000] as const;
const USUAL = { think: THINK, people: [5, 10, 20, 40, 80, 160, 320], warmMs: 15_000, runMs: 60_000 };
const PUSH = { think: null, people: [5, 10, 20, 40, 80], warmMs: 5_000, runMs: 20_000 };
const say = (what: string, v: unknown) => console.warn(`[k2072-cap] ${what} ${JSON.stringify(v)}`);
const round = (n: number) => Math.round(n * 100) / 100;

interface Stage {
  box: Box;
  apis: Child<string>[];
  pooler: Child<{ app: string; auth: string }>;
  people: Person[];
  /** DB の側の合計（取引・WAL）。束ね役を通さない管理者の 1 本で読む */
  counters: () => Promise<Record<string, number>>;
}
const COUNTERS = `select (select sum(xact_commit) from pg_stat_database)::float8 as commits, wal_bytes::float8 / 1048576 as "walMB",
  wal_write::float8 as "walWrites", wal_sync::float8 as "walSyncs" from pg_stat_wal`;
const apiEnv = (db: string, auth: string): Record<string, string> => ({
  NODE_ENV: "development",
  BASE_URL,
  WEB_BASE_URL: "http://127.0.0.1:3124",
  DATABASE_URL: db,
  AUTH_DATABASE_URL: auth,
  AUTH_SECRET: SECRET,
  SECRETS_MASTER_KEY: Buffer.alloc(32, 7).toString("base64"),
  STORAGE_ENDPOINT: "http://127.0.0.1:9000",
  STORAGE_REGION: "ap-northeast-1",
  STORAGE_BUCKET: "kaname-ci",
  STORAGE_ACCESS_KEY_ID: "ci",
  STORAGE_SECRET_ACCESS_KEY: "ci",
  KANAME_DEV_STORAGE_DIR: mkdtempSync(join(tmpdir(), "k2072-cap-")),
});
const startApis = (db: string, auth: string): Promise<Child<string>[]> =>
  Promise.all(Array.from({ length: INSTANCES }, () => startChild<string>(join(HERE, "_capacity-api.ts"), apiEnv(db, auth))));
const as = (user: string) => BOX_URL.replace(/\/\/[^@]*@/, `//${user}:${user}@`);

/** 子の記録から数える：[db-limit] で閉じた数・聞けなかった数・3 秒を超えて DB を待った要求・ほかの知らせ */
function logs(children: readonly Child<unknown>[]) {
  const all = children.flatMap((c) => c.lines());
  const n = (s: string) => all.filter((l) => l.includes(s)).length;
  const other = all.filter((l) => l.trim() && !/\[db-limit\]|\[slow-db\]/.test(l));
  return {
    closed: n("[db-limit] 線を超えた"),
    unasked: n("[db-limit] 接続の大きさを聞けなかった"),
    slowDb: n("[slow-db]"),
    other: other.length,
    sample: [...new Set(other.map((l) => l.slice(0, 160)))].slice(0, 4),
  };
}

const by = <T>(xs: readonly T[], key: (x: T) => string, ms: (x: T) => number) =>
  Object.fromEntries(
    [...new Set(xs.map(key))].map((k) => {
      const of = xs.filter((x) => key(x) === k).map(ms);
      return [k, [of.length, ...spread(of)]];
    }),
  );

/** 1 区切り：n 人で、ならしの後に測る。失敗が 2 割か 95% が 15 秒を超えたら、その先の人数は流さない */
async function level(label: string, s: Stage, n: number, o: typeof USUAL | typeof PUSH): Promise<boolean> {
  let on = true;
  const crowd = Promise.all(s.people.slice(0, n).map((p) => live(p, o.think, () => !on)));
  await wait(o.warmMs);
  const children = [s.pooler, ...s.apis];
  await Promise.all(children.map((c) => c.mark()));
  logs(children);
  const hits: Hit[] = (book.hits = []);
  const acts: Act[] = (book.acts = []);
  const wal0 = await s.counters();
  const before = s.box.totals();
  const own = performance.eventLoopUtilization();
  const t0 = performance.now();
  const memory: ReturnType<Box["memory"]>[] = [];
  while (performance.now() - t0 < o.runMs) {
    memory.push(s.box.memory());
    await wait(1_000);
  }
  book.hits = book.acts = null; // この後に始まった分は数えない。始まっていた分は、終わった時に hits へ入る
  const sec = (performance.now() - t0) / 1_000;
  const after = s.box.totals();
  const wal1 = await s.counters();
  const [pooler, ...apis] = await Promise.all(children.map((c) => c.mark()));
  const me = performance.eventLoopUtilization(own).utilization;
  on = false;
  await crowd;
  const notes = logs(children);
  const good = hits.filter((h) => h.status >= 200 && h.status < 300);
  const limited = hits.filter((h) => h.status === 429).length;
  const failed = hits.length - good.length - limited;
  const ms = hits.filter((h) => h.status !== 429).map((h) => h.ms);
  const top = (k: keyof (typeof memory)[number]) => Math.max(...memory.map((m) => m[k]));
  say(label, {
    people: n,
    requests: hits.length,
    perSec: round(hits.length / sec),
    ms: spread(ms),
    acts: [acts.length, ...spread(acts.map((a) => a.ms))],
    failed,
    whys: [...new Set(hits.filter((h) => h.why && h.status !== 429).map((h) => h.why))].slice(0, 4),
    limited,
    statuses: Object.fromEntries([...new Set(hits.map((h) => h.status))].map((c) => [c, hits.filter((h) => h.status === c).length])),
    over1s: ms.filter((x) => x > 1_000).length,
    over3s: ms.filter((x) => x > 3_000).length,
    stmtOver3s: good.filter((h) => h.top > 3_000).length,
    db: spread(good.map((h) => h.db)),
    wait: spread(good.map((h) => h.wait)),
    pooler,
    mem: Object.fromEntries((["used", "anon", "file", "shmem", "swap", "procs", "procsAnon", "procsSwap", "biggest"] as const).map((k) => [k, top(k)])),
    used: Object.fromEntries(Object.keys(after).map((k) => [k, round(k === "oomKill" ? after[k]! - before[k]! : (after[k]! - before[k]!) / sec)])), // 1 秒あたり
    wal: Object.fromEntries(Object.keys(wal1).map((k) => [k, round((wal1[k]! - wal0[k]!) / sec)])), // 1 秒あたり
    apis: apis.map((a) => [a["busy"], a["cpuSec"]]),
    me: round(me),
    ...notes,
    byOp: by(good, (h) => h.op, (h) => h.ms),
  });
  const p95 = spread(ms)[1];
  const stop = failed > hits.length * 0.2 || p95 > 15_000;
  if (stop) say(`${label} ここで止めた`, { people: n, failed, p95 });
  await wait(3_000);
  return !stop;
}

async function climb(label: string, s: Stage, o: typeof USUAL | typeof PUSH): Promise<void> {
  for (const n of o.people) if (!(await level(label, s, n, o))) return;
}

/** 起こす → 種を入れる（絞らない箱に直につなぐ）→ 立ち上げ直して絞る → 束ね役を通して、ふつう・押し続けるの順に流す */
export async function capacity(label: string, limits: Limits): Promise<void> {
  const kept = process.env["DATABASE_URL"];
  const open: { stop: () => void }[] = [];
  const t0 = Date.now();
  const lap = (what: string) => say(`${label} 進み`, { what, sec: Math.round((Date.now() - t0) / 1_000) });
  try {
    await startBox();
    process.env["DATABASE_URL"] = BOX_URL; // _pending.ts の管理者の接続も、この箱へ向ける
    await migrate(BOX_URL, join(HERE, "..", "..", "..", "packages", "db"));
    await migrateAuth(BOX_URL);
    lap("表ができた");
    const people = await makePeople(BOX_URL, COMPANIES, Math.max(...USUAL.people));
    lap("人ができた");
    const seeding = await startApis(as("kaname_app"), as("kaname_auth"));
    open.push(...seeding);
    useApis(seeding.map((a) => a.ready));
    await seedTickets(people, 5);
    if (limits.wide) {
      const paths = READS.filter((e) => e.auth === "member" && /^\/api\/v1\/(tickets\/:id(\/|$)|[^:]*$)/.test(e.path)).map((e) => e.path);
      say(`${label} 広く読む口`, { tried: paths.length, used: await addWide(people[0]!, paths) });
    }
    seeding.forEach((a) => a.stop());
    const admin = new pg.Client({ connectionString: BOX_URL });
    admin.on("error", () => undefined); // 下で箱を立ち上げ直す
    await admin.connect();
    await admin.query("vacuum analyze");
    await admin.query("create extension if not exists pg_stat_statements");
    const size = await admin.query("select pg_database_size(current_database()) / 1048576 as mb, (select count(*)::int from tickets) as tickets, version()");
    await admin.end();
    lap("種が入った");
    const box = await squeeze(limits);
    say(`${label} 条件`, { ...box.about, db: size.rows[0], companies: COMPANIES, instances: INSTANCES, think: THINK });
    const pooler = await startChild<{ app: string; auth: string }>(join(HERE, "_capacity-pooler.ts"), { CAP_DB: BOX_URL, CAP_SIZE: String(POOLER_SIZE) });
    open.push(pooler);
    const apis = await startApis(pooler.ready.app, pooler.ready.auth);
    open.push(...apis);
    useApis(apis.map((a) => a.ready));
    const watcher = new pg.Client({ connectionString: BOX_URL });
    watcher.on("error", (e) => say(`${label} 見張りの接続が切れた`, e.message));
    await watcher.connect();
    const counters = async () => (await watcher.query<Record<string, number>>(COUNTERS)).rows[0]!;
    say(`${label} CPU`, box.squeezeCpu());
    const stage: Stage = { box, apis, pooler, people, counters };
    await climb(`${label} ふつう`, stage, USUAL);
    await climb(`${label} 押し続ける`, stage, PUSH);
    lap("流し終えた");
    const end = new pg.Client({ connectionString: BOX_URL });
    await end.connect();
    const heavy = await end.query(
      "select left(regexp_replace(query, '\\s+', ' ', 'g'), 110) as q, calls::int, round(total_exec_time)::int as ms, round(mean_exec_time::numeric, 1)::float8 as mean from pg_stat_statements order by total_exec_time desc limit 12",
    );
    say(`${label} 重い文`, heavy.rows);
    await end.end();
    await watcher.end();
  } finally {
    open.forEach((c) => c.stop());
    process.env["DATABASE_URL"] = kept;
    stopBox();
  }
}
