// K-2072「使い続けた DB の接続 1 本のメモリ」。同じ仕事のくり返しで増え続ける物・線を超える接続が入ったら赤にする。数は CI の記録（[k2072-mem] の行）に残す。
//   関数や表が増えても当たる：毎日の仕事のほかに、契約の読む口の全部と、種のある表の全部へ流す（名前の一覧はここに持たない）。
//   行 ID（K2072-MEM-001〜006・009）は 11_tickets/K-2072.md の表と 1 対 1。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { CONNECTION_LIMIT_DEFAULT } from "@kaname/config";
import { ADMIN, kb, memoryKit, say, statusKB, wait, type Memory, type MemoryKit } from "./_memory-kit.js";
import { mixedLoad, widestLoad } from "./_memory-load.js";

/** くり返しで増えてよい量（KB）。測った増えは最大 16 KB（表が 1 回倍になる分） */
const GROWTH_KB = 256;
/** 上限を付けた時の実メモリの境（MB）：業務 1 本・認証 1 本・業務 6 本＋認証 6 本の合計。heavy は 1 取引でいちばん太る仕事。
 *  境は、大きさを読んで 24 MB で閉じていた時の物のまま（使った数で閉じる形にしても緩めない）。
 *  その時の測り（CI 53013042221・53016025451、kB を 1000 で割った値の最大）：上限ありは 34.6・6.6・201／45.8・6.6・280、なしは 43.5・6.4・254／53.9・6.4・334。
 *  heavy の合計は閉じる時の重なりで動く（213〜280）ので、6 本が全部 1 本の最大になっても超えない値にする */
const MAX_MB = { usual: { one: 39, auth: 12, all: 225 }, heavy: { one: 50, auth: 12, all: 315 } };
/** 種類の違う仕事だけを続けた 1 本の境（MB）。上限が無い時に全部を混ぜた 1 本は 65.0（CI 52998768091）。
 *  使った数の線は種類の多さを見ないので、この並びでは近くまで行きうる。数を記録に残し、それより太る物が入ったら赤にする */
const WIDEST_MB = 70;
let k: MemoryKit;

const short = ({ by, ...m }: Memory) => ({
  ...m,
  by: Object.fromEntries([...by].slice(0, 9).map(([k, v]) => [k, kb(v)])),
});

/** DB の全部の process の実メモリ（裏方も含む・kB） */
async function processes(label: string): Promise<number> {
  const r = await k.admin.query<{ pid: number; kind: string; who: string | null; s: string | null }>(
    `select pid, backend_type as kind, usename::text as who, pg_read_file('/proc/' || pid || '/status', 0, 8192, true) as s
       from pg_stat_activity order by backend_type, pid`,
  );
  const rows = r.rows.map((x) => [
    x.pid,
    x.kind,
    x.who,
    ...["RssAnon", "RssShmem", "VmHWM", "VmSwap"].map((k) => statusKB(x.s ?? "", k)),
  ]);
  say(`${label} process（pid・種類・役・RssAnon・RssShmem・VmHWM・VmSwap）`, rows);
  return rows.length;
}

/** 業務の接続を全部閉じ、次の仕事を新しい接続から始める */
async function fresh(): Promise<void> {
  await k.admin.query(
    "select pg_terminate_backend(pid) from pg_stat_activity where usename = 'kaname_app' and datname = current_database()",
  );
  for (let i = 0; i < 100 && k.h.pool.totalCount > 0; i += 1) await wait(50);
  expect(k.h.pool.totalCount).toBe(0);
}
/** 1 本の接続に同じ仕事を settle 回・until 回まで流し、その間の増えを見る。
 *  比べる元は、settle 回までの後ろ半分でいちばん大きい所：覚えた計画は途中で捨てられて次の回に作り直されるので、捨てた直後の
 *  1 点と比べると、増えていないのに増えたと見える（CI 53153792824：10 回目だけ 3,151 KB・20 回目 3,643 KB・いつもは両方 3,771 KB）。
 *  本当に増え続ける物では settle 回目がいちばん大きいので、見つける力は同じ */
async function steady(label: string, once: () => Promise<void>, settle: number, until: number): Promise<void> {
  await fresh();
  const now = () => k.onPool(k.memory);
  const zero = await now();
  const t0 = Date.now();
  let at = zero;
  for (let i = 1; i <= until; i += 1) {
    await once();
    if (i === 1) say(`${label} 1 回`, short(await now()));
    if (i > settle / 2 && i <= settle) {
      const m = await now();
      if (m.totalKB > at.totalKB) at = m;
    }
  }
  const end = await now();
  say(`${label} ${settle} 回まで`, short(at));
  say(`${label} ${until} 回`, { ms: Date.now() - t0, ...short(end) });
  say(`${label} 答え`, Object.fromEntries(k.seen));
  k.seen.clear();
  // 途中で接続が入れ替わると、増えが隠れる
  expect([zero.pid, at.pid]).toEqual([end.pid, end.pid]);
  const grew = [...end.by]
    .map(([name, bytes]) => [name, bytes - (at.by.get(name) ?? 0)] as const)
    .filter(([, d]) => d > 0)
    .sort((a, b) => b[1] - a[1]);
  say(`${label} ${settle}→${until} 回で増えた物（バイト）`, grew);
  expect(
    end.totalKB - at.totalKB,
    `${label}：同じ仕事のくり返しで増えた ${JSON.stringify(grew.slice(0, 5))}`,
  ).toBeLessThan(GROWTH_KB);
}

beforeAll(async () => {
  k = await memoryKit();
}, 180_000);
afterAll(async () => {
  await k?.close();
});

describe("K-2072 使い続けた接続 1 本のメモリ", () => {
  it("K2072-MEM-001 毎日の仕事（書く・読む）を 1 本の接続で繰り返しても増え続けない", async () => {
    await steady("毎日", k.daily, 10, 60);
  }, 120_000);

  it("K2072-MEM-002 読む口の全部を 1 本の接続で繰り返しても増え続けない", async () => {
    await steady("読む", k.readAll, 10, 25);
  }, 120_000);

  it("K2072-MEM-003 書ける表の全部を 1 本の接続で繰り返しても増え続けない。全部を混ぜた 1 本の量を記録に残す", async () => {
    await steady("書く", k.writeAll, 10, 20);
    await k.daily();
    await k.readAll();
    say("混ぜた後", short(await k.onPool(k.memory)));
    k.seen.clear();
  }, 120_000);

  it("K2072-MEM-004 自分たちの関数を全部 1 回ずつ呼んだ接続 1 本（関数の控えの上の目安）", async () => {
    const c = new pg.Client({ connectionString: ADMIN });
    await c.connect();
    try {
      say("関数 前", short(await k.memory(c)));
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
      say("関数 後", { fns: fns.rows.length, ok, ...short(await k.memory(c)) });
      expect(fns.rows.length).toBeGreaterThan(100);
    } finally {
      await c.end();
    }
  }, 300_000);

  it("K2072-MEM-005 DB 全体が持つメモリの内訳（共有の場所・裏方・設定）を記録に残す", async () => {
    const set = await k.admin.query<{ name: string; setting: string; unit: string | null }>(
      `select name, setting, unit from pg_settings where name in ('server_version', 'shared_buffers', 'work_mem', 'hash_mem_multiplier',
         'maintenance_work_mem', 'autovacuum_work_mem', 'autovacuum_max_workers', 'max_connections', 'max_parallel_workers_per_gather',
         'temp_buffers', 'jit', 'huge_pages', 'wal_buffers', 'shared_preload_libraries') order by name`,
    );
    say(
      "全体 設定",
      set.rows.map((r) => [r.name, r.setting, r.unit]),
    );
    const shm = await k.admin.query<{ name: string; size: number }>(
      `select coalesce(name, '(空き・名前なし)') as name, sum(allocated_size)::float8 as size from pg_shmem_allocations group by 1 order by 2 desc limit 15`,
    );
    say(
      "全体 共有の場所",
      shm.rows.map((r) => [r.name, kb(r.size)]),
    );
    expect(await processes("全体")).toBeGreaterThan(1);
  });

  it("K2072-MEM-006 業務 6 本＋認証 6 本へ混ざった仕事を流しても、1 本も 12 本の合計も線を超えない。失敗は 0", async () => {
    const r = await mixedLoad("上限あり", CONNECTION_LIMIT_DEFAULT.uses);
    expect(r.errors).toEqual([]);
    for (const [what, max] of Object.entries(MAX_MB) as ["usual" | "heavy", (typeof MAX_MB)["usual"]][]) {
      expect(r[what].app, `${what} 業務 1 本`).toBeLessThan(max.one * 1024);
      expect(r[what].auth, `${what} 認証 1 本`).toBeLessThan(max.auth * 1024);
      expect(r[what].sum, `${what} 12 本の合計`).toBeLessThan(max.all * 1024);
    }
    expect(r.opened).toBeGreaterThan(6); // 線を超えた物を本当に閉じている
  }, 180_000);

  it("K2072-MEM-009 種類の違う仕事だけを続けて流した接続 1 本の最大（使った数の線が見ない所）を記録に残し、境を超えない", async () => {
    const r = await widestLoad(CONNECTION_LIMIT_DEFAULT.uses);
    expect(r.errors).toEqual([]);
    expect(r.peakKB).toBeGreaterThan(0);
    expect(r.peakKB).toBeLessThan(WIDEST_MB * 1024);
  }, 180_000);
});
