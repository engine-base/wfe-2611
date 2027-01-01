// K-2072「DB の側の接続 1 本の上限」の試験（本物の Postgres の前に、束ね役の代わり _pooler.ts を置いて通す）。
//   行 ID（K2072-LIM-001〜011・015・020〜025・028）は 11_tickets/K-2072.md の表と 1 対 1。
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { createAuth } from "@kaname/auth";
import { migrateAuth } from "@kaname/auth/migrate";
import { connectionLimitFrom } from "@kaname/config";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { migrate } from "@kaname/db/migrate";
import { createPool, poolsAsking, poolsSettled, withDbCount, type DbCount, type PoolOptions } from "@kaname/db/pool";
import type { bootApi } from "../src/server.js";
import { openRequests, vercelFetch } from "../src/vercel.js";
import { startPooler, type Pooler } from "./_pooler.js";

const ADMIN = process.env["DATABASE_URL"]!;
const HOUR = 3_600_000;
/** 1 回使っただけで必ず超える線（待たずに閉じる 1.5 倍も超える）と、試験の間は届かない線 */
const OVER = 0.1;
const MANY = 1e9;
/** 返すたびに必ず聞く */
const always = { every: 1, random: () => 0 };
const CTX: TenantContext = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  role: "member",
};

let admin: pg.Pool;
let pooler: Pooler;
const ends: (() => Promise<unknown>)[] = [];

beforeAll(async () => {
  await migrate(ADMIN, new URL("../../../packages/db", import.meta.url).pathname);
  await migrateAuth(ADMIN);
  admin = new pg.Pool({ connectionString: ADMIN, max: 2 });
  await drop();
  await admin.query("create table app.k2072_limit (n int primary key, pid int not null)");
  await admin.query("grant select, insert on app.k2072_limit to kaname_app");
  await admin.query("create role k2072_blind login password 'k2072_blind'");
  await admin.query("create role k2072_watcher in role pg_monitor");
}, 120_000);
async function drop() {
  await admin.query("drop table if exists app.k2072_limit");
  await admin.query("drop role if exists k2072_blind");
  await admin.query("drop role if exists k2072_watcher");
}
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await drop();
  await admin.end();
});

const quiet = () => {
  const lines: string[] = [];
  for (const how of ["warn", "error"] as const)
    vi.spyOn(console, how).mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
  return lines;
};
async function poolOf(limit: PoolOptions["limit"], o: { user?: string; max?: number; size?: number } = {}) {
  pooler = await startPooler(ADMIN, o.size ?? 1);
  ends.push(pooler.close);
  const pool = createPool({
    databaseUrl: pooler.url(o.user ?? "kaname_app"),
    max: o.max ?? 1,
    ...(limit ? { limit } : {}),
  });
  ends.push(() => pool.end());
  return pool;
}
async function startAuthPooler() {
  pooler = await startPooler(ADMIN, 1);
  ends.push(pooler.close);
}
/** 同じ役の接続ができて 1 秒は閉じない決まりを、前の試験の接続に当てない */
const apart = () => new Promise((ok) => setTimeout(ok, 1_100));
const pidOf = async (p: pg.Pool) => (await p.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;

describe("K-2072 DB の側の接続 1 本の上限", () => {
  it("K2072-LIM-001 大きさを読む関数（人が確かめる時だけ使う）は、業務と認証の役が自分の接続の分だけを読める。許していない役は読めない", async () => {
    for (const [user, sql] of [
      ["kaname_app", "select app.connection_bytes() as b"],
      ["kaname_auth", "select kaname_auth.connection_bytes() as b"],
    ] as const) {
      const pool = await poolOf(undefined, { user });
      const r = await pool.query<{ b: string }>(sql);
      expect(Number(r.rows[0]!.b), user).toBeGreaterThan(500_000);
      expect(Number(r.rows[0]!.b), user).toBeLessThan(20_000_000);
      await expect(pool.query("select * from pg_backend_memory_contexts"), user).rejects.toThrow(/permission denied/);
    }
    const blind = await poolOf(undefined, { user: "k2072_blind" });
    await expect(blind.query("select app.connection_bytes()")).rejects.toThrow(/permission denied/);
    const f = await admin.query<{ sec: boolean; conf: string[]; args: number }>(
      "select prosecdef as sec, proconfig as conf, pronargs as args from pg_proc where proname = 'connection_bytes'",
    );
    const one = { sec: true, conf: ["search_path=pg_catalog, pg_temp"], args: 0 };
    expect(f.rows).toEqual([one, one]);
  });

  it("K2072-LIM-002 持ち主が superuser でなくても、監視の役（pg_monitor）に入っていれば読める（Supabase の持ち主の形）", async () => {
    const c = await admin.connect();
    try {
      await c.query("begin");
      await c.query("grant create on schema app to k2072_watcher");
      await c.query("alter function app.connection_bytes() owner to k2072_watcher");
      await c.query("set local role kaname_app");
      const r = await c.query<{ b: string }>("select app.connection_bytes() as b");
      expect(Number(r.rows[0]!.b)).toBeGreaterThan(500_000);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("K2072-LIM-003 線を超えたら返した後に閉じ、次は新しい接続で答える。答えと書いた物は残り、使い手に失敗は見えない", async () => {
    const lines = quiet();
    const pool = await poolOf({ maxUses: OVER, maxAgeMs: HOUR, ...always });
    const first = await withTenant(pool, CTX, async (c) => {
      const r = await c.query<{ pid: number }>(
        "insert into app.k2072_limit values (-1, pg_backend_pid()) returning pid",
      );
      return r.rows[0]!.pid;
    });
    const second = await pidOf(pool);
    expect(second).not.toBe(first);
    expect((await admin.query("select pid from app.k2072_limit where n = -1")).rows).toEqual([{ pid: first }]);
    expect(lines.join("\n")).toContain("[db-limit] 線を超えた接続を閉じた");
  });

  it("K2072-LIM-011 認証のプール（createAuth）も、同じ上限で閉じる", async () => {
    const lines = quiet();
    const app = await poolOf(undefined);
    await startAuthPooler();
    const { pool } = createAuth({
      authDatabaseUrl: pooler.url("kaname_auth"),
      appPool: app,
      secret: "test-secret-0123456789-abcdefghijklmnop",
      baseURL: "http://localhost:3000",
      poolMax: 1,
      connectionLimit: { maxUses: OVER, maxAgeMs: HOUR, ...always },
    });
    ends.push(() => pool.end());
    expect(await pidOf(pool)).not.toBe(await pidOf(pool));
    expect(lines.join("\n")).toContain("線を超えた接続を閉じた");
    expect(lines.join("\n")).toContain("pool=auth");
  });

  it("K2072-LIM-004 使った数が線より少なく新しい接続は、閉じずに使い回す。古い接続は少なくても閉じる", async () => {
    quiet();
    const small = await poolOf({ maxUses: MANY, maxAgeMs: HOUR, ...always });
    expect(await pidOf(small)).toBe(await pidOf(small));
    await apart();
    const old = await poolOf({ maxUses: MANY, maxAgeMs: 1, ...always });
    expect(await pidOf(old)).not.toBe(await pidOf(old));
  });

  it("K2072-LIM-005 6 本の裏の接続を 12 本で同時に使い、閉じ続けても、600 の書き込みが 1 つも失敗せず、二重にもならない", async () => {
    quiet();
    let n = 0;
    const pool = await poolOf({ maxUses: OVER, maxAgeMs: HOUR, every: 3 }, { max: 12, size: 6 });
    await admin.query("truncate app.k2072_limit");
    const worker = async () => {
      while (n < 600) {
        const mine = (n += 1);
        const back = await withTenant(pool, CTX, async (c) => {
          await c.query("insert into app.k2072_limit values ($1, pg_backend_pid())", [mine]);
          return (await c.query<{ n: number }>("select n from app.k2072_limit where n = $1", [mine])).rows[0]!.n;
        });
        expect(back).toBe(mine);
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    const r = await admin.query<{ n: number; pids: number }>(
      "select count(*)::int as n, count(distinct pid)::int as pids from app.k2072_limit",
    );
    expect(r.rows[0]!.n).toBe(n);
    expect(pooler.opened.length).toBeGreaterThan(20);
    expect(pooler.pids().length).toBeLessThanOrEqual(6);
  }, 60_000);

  it("K2072-LIM-006 6 本が同時に線を超えても、一度に全部は閉じない", async () => {
    quiet();
    // 長さの線で超えさせる（使った数の線だと、続けて使う間に「待たずに閉じる」1.5 倍に届く）
    const pool = await poolOf({ maxUses: MANY, maxAgeMs: 1, ...always }, { max: 6, size: 6 });
    const t0 = Date.now();
    // 6 本を同時に借りて、同時に返す。作った直後なので 1 秒は閉じない
    const held = await Promise.all(Array.from({ length: 6 }, () => pool.connect()));
    // 取引を開いて、裏の接続を 6 本とも使わせる（文だけだと、束ね役が少ない本数で使い回す）
    await Promise.all(held.map((c) => c.query("begin")));
    await Promise.all(held.map((c) => c.query("commit")));
    expect(pooler.opened.length).toBe(6);
    for (const c of held) c.release();
    await Promise.all(Array.from({ length: 6 }, () => pool.query("select 1")));
    if (Date.now() - t0 < 900) expect(pooler.opened.length).toBe(6);
    // 続けて使う間、作り直しは 1 秒に 1 本ほど（多くても 2 本）
    await new Promise((ok) => setTimeout(ok, 1_200));
    const from = Date.now();
    while (Date.now() - from < 4_000) {
      await Promise.all(Array.from({ length: 6 }, () => pool.query("select 1")));
      await new Promise((ok) => setTimeout(ok, 25));
    }
    const made = pooler.opened.filter((o) => o.at >= from).length;
    expect(made).toBeGreaterThan(0);
    expect(made).toBeLessThanOrEqual(8);
  }, 30_000);

  it("K2072-LIM-007 何の権限も足していない役でも、使った数と、作ってからの長さで閉じる", async () => {
    const lines = quiet();
    const user = { user: "k2072_blind" };
    const young = await poolOf({ maxUses: MANY, maxAgeMs: HOUR, ...always }, user);
    expect(await pidOf(young)).toBe(await pidOf(young));
    const used = await poolOf({ maxUses: OVER, maxAgeMs: HOUR, ...always }, user);
    expect(await pidOf(used)).not.toBe(await pidOf(used));
    await apart();
    const old = await poolOf({ maxUses: MANY, maxAgeMs: 1, ...always }, user);
    expect(await pidOf(old)).not.toBe(await pidOf(old));
    expect(lines.join("\n")).not.toContain("聞けなかった");
  });

  it("K2072-LIM-008 取引が開いたまま返された接続には聞かない。返す時に誤りを渡された接続にも聞かない", async () => {
    const lines = quiet();
    const pool = await poolOf({ maxUses: OVER, maxAgeMs: 1, ...always });
    const c = await pool.connect();
    await c.query("begin");
    const pid = (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
    c.release();
    const d = await pool.connect();
    expect((await d.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid).toBe(pid);
    await d.query("commit");
    d.release(new Error("試験"));
    expect(await pidOf(pool)).toBeGreaterThan(0);
    expect(lines.filter((l) => l.includes("[db-limit]")).length).toBeLessThanOrEqual(1); // 最後の pidOf の分だけ
  });

  it("K2072-LIM-009 聞く文は、要求の文の数に足さない。平均で 10 回に 1 回だけ聞く", async () => {
    quiet();
    const draws: number[] = [];
    let i = 0;
    const random = () => {
      const v = (i++ % 100) / 100;
      draws.push(v);
      return v;
    };
    const pool = await poolOf({ maxUses: OVER, maxAgeMs: HOUR, random });
    const count: DbCount = { statements: 0, ms: 0 };
    await withDbCount(count, async () => {
      for (let n = 0; n < 100; n += 1) await pool.query("select 1");
    });
    expect(count.statements).toBe(100);
    expect(draws).toHaveLength(100);
    expect(pooler.opened.length).toBeLessThanOrEqual(11);
    expect(pooler.opened.length).toBeGreaterThan(1);
  });

  it("K2072-LIM-015 waitUntil が無い置き場では、Vercel の入口は、聞き終えてから答えを返す（返した後は関数が止まり、答えを受け取れない）", async () => {
    const lines = quiet();
    const pool = await poolOf({ maxUses: OVER, maxAgeMs: HOUR, ...always });
    const app = {
      fetch: async () => {
        await pool.query("select 1");
        return new Response("ok");
      },
    };
    const handle = vercelFetch(async () => ({ app }) as unknown as Awaited<ReturnType<typeof bootApi>>);
    const res = await handle(new Request("http://api.test/api/v1/me"));
    expect(lines.join("\n")).toContain("線を超えた接続を閉じた"); // 答えを受け取った時には、もう終わっている
    expect(res.status).toBe(200);
  });

  it("K2072-LIM-020 聞いた直後にこちらの処理が 1.5 秒止まっても、本物の接続は答えを受け取り、次の仕事に使い回す", async () => {
    const lines = quiet();
    const pool = await poolOf({ maxUses: MANY, maxAgeMs: HOUR, ...always });
    const c = await pool.connect();
    const pid = (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
    c.release();
    expect(poolsAsking()).toBe(true);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_500);
    await poolsSettled();
    expect(lines.join("\n")).not.toContain("聞けなかった");
    expect(await pidOf(pool)).toBe(pid);
  });

  it("K2072-LIM-021 Vercel の入口は、答えを返した後に続く仕事と、OPTIONS で始めた組み立てでは聞かない（止まる間に聞いている分を残さない）", async () => {
    const lines = quiet();
    const requests = openRequests();
    const pool = await poolOf({ maxUses: OVER, maxAgeMs: HOUR, ...always, requests: requests.working });
    const late: Promise<unknown>[] = [];
    const app = {
      fetch: async () => {
        late.push(new Promise((ok) => setTimeout(ok, 50)).then(() => pool.query("select 1")));
        return new Response("ok");
      },
    };
    const boot = async () => {
      late.push(pool.query("select 1"));
      return { app } as unknown as Awaited<ReturnType<typeof bootApi>>;
    };
    const handle = vercelFetch(boot, undefined, ["https://web.test"], requests);
    const ask = { origin: "https://web.test", "access-control-request-method": "GET" };
    expect((await handle(new Request("http://api.test/api/v1/me", { method: "OPTIONS", headers: ask }))).status).toBe(
      204,
    );
    await Promise.all(late.splice(0));
    expect(poolsAsking()).toBe(false);
    expect(lines).toEqual([]);
    const inside = vercelFetch(
      async () => ({ app }) as unknown as Awaited<ReturnType<typeof bootApi>>,
      undefined,
      [],
      requests,
    );
    await inside(new Request("http://api.test/api/v1/me"));
    await Promise.all(late.splice(0));
    expect(poolsAsking()).toBe(false);
    expect(lines).toEqual([]);
    // 本物の入口も、同じ数え器を組み立てと受け口の両方に渡す
    const entry = readFileSync(new URL("../src/vercel.ts", import.meta.url), "utf8");
    expect(entry).toMatch(/bootApi\(loadConfig\(\), \{[^}]*requests: requests\.working/);
    const server = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
    expect(server).toMatch(/o\.requests \? \{ requests: o\.requests \}/);
  });

  it("K2072-LIM-022 waitUntil が無い置き場で要求が重なっている間は、先に終わった要求は待たず、最後に残った要求が聞き終わりを待つ", async () => {
    quiet();
    const requests = openRequests();
    const pool = await poolOf({ maxUses: MANY, maxAgeMs: HOUR, ...always, requests: requests.working }, { max: 2 });
    const holder = await pool.connect();
    const asker = await pool.connect();
    await asker.query("select 1");
    await holder.query("begin"); // 裏の 1 本を塞ぐ。聞く文は、これが終わるまで答えが来ない
    let finish = () => undefined as void;
    let ended = false;
    const last = requests.run(() => new Promise<void>((ok) => (finish = ok))).then(() => (ended = true));
    await requests.run(async () => asker.release());
    expect(poolsAsking()).toBe(true);
    finish();
    await new Promise((ok) => setTimeout(ok, 50));
    expect(ended).toBe(false);
    await holder.query("commit");
    await last;
    expect(poolsAsking()).toBe(false);
    holder.release();
    expect(poolsAsking()).toBe(false); // 要求が無いので聞かない
    await expect(requests.run(() => Promise.reject(new Error("試験")))).rejects.toThrow("試験");
    expect(requests.working()).toBe(0);
  });

  it("K2072-LIM-023 線を超えていても、ほかの接続ができた直後なら閉じずに次の回へ回す。間があけば閉じる", async () => {
    const lines = quiet();
    let draw = 1; // 1 なら聞かない、0 なら聞く
    const pool = await poolOf({ maxUses: MANY, maxAgeMs: 1_000, every: 1, random: () => draw });
    const askOnce = async () => {
      draw = 0;
      const pid = await pidOf(pool);
      draw = 1;
      await poolsSettled();
      return pid;
    };
    const first = await pidOf(pool);
    await apart();
    const url = new URL(ADMIN);
    url.username = "kaname_app";
    url.password = "kaname_app";
    const other = new pg.Client({ connectionString: url.toString() });
    await other.connect();
    try {
      expect(await askOnce()).toBe(first);
      expect(await pidOf(pool)).toBe(first);
      expect(lines.join("\n")).not.toMatch(/閉じた|聞けなかった/);
      await apart();
    } finally {
      await other.end();
    }
    expect(await askOnce()).toBe(first);
    expect(await pidOf(pool)).not.toBe(first);
    expect(lines.join("\n")).toContain("線を超えた接続を閉じた");
    expect(lines.join("\n")).not.toContain("聞けなかった");
  });

  it("K2072-LIM-024 使った数は裏の接続に残り、別のプールから使った分も足し合わさる。線に届いたら閉じ、新しい接続は 0 から数える", async () => {
    const lines = quiet();
    pooler = await startPooler(ADMIN, 1);
    ends.push(pooler.close);
    const limit = { maxUses: 6, maxAgeMs: HOUR, ...always };
    // 関数の実体 2 つの代わり。裏の接続は 1 本を分け合う
    const pools = [1, 2].map(() => createPool({ databaseUrl: pooler.url("kaname_app"), max: 1, limit }));
    for (const p of pools) ends.push(() => p.end());
    const pids: number[] = [];
    for (let i = 0; i < 16; i += 1) {
      pids.push(await pidOf(pools[i % 2]!));
      await poolsSettled();
    }
    // 1 つのプールだけで数えると、6 に届くのは 11 回目の後。足し合わせれば 6 回目の後（間をあける時でも 1.5 倍の 9 回目の後）に閉じる
    const changed = pids.findIndex((pid) => pid !== pids[0]);
    expect(changed).toBeGreaterThanOrEqual(6);
    expect(changed).toBeLessThanOrEqual(9);
    expect(new Set(pids.slice(changed, changed + 6)).size).toBe(1);
    expect(lines.join("\n")).toContain("線を超えた接続を閉じた");
    expect(lines.join("\n")).not.toContain("聞けなかった");
  });

  it("K2072-LIM-025 Vercel の関数では、聞き終えるのを待たずに答えを返し、聞いている分は waitUntil に渡す", async () => {
    quiet();
    const key = Symbol.for("@vercel/request-context");
    const kept: Promise<unknown>[] = [];
    const holder = globalThis as unknown as Record<symbol, unknown>;
    const before = holder[key];
    ends.push(async () => void (holder[key] = before));
    holder[key] = { get: () => ({ waitUntil: (p: Promise<unknown>) => void kept.push(p) }) };
    const pool = await poolOf({ maxUses: MANY, maxAgeMs: HOUR, ...always }, { max: 2 });
    const blocker = await pool.connect();
    const app = {
      fetch: async () => {
        const c = await pool.connect();
        await c.query("select 1");
        await blocker.query("begin"); // 裏の 1 本を塞ぐ。聞く文は、これが終わるまで答えが来ない
        c.release();
        return new Response("ok");
      },
    };
    const requests = openRequests();
    const boot = async () => ({ app }) as unknown as Awaited<ReturnType<typeof bootApi>>;
    const handle = vercelFetch(boot, undefined, [], requests);
    expect((await handle(new Request("http://api.test/api/v1/me"))).status).toBe(200);
    expect(poolsAsking()).toBe(true); // まだ聞いている間に、答えは返っている
    expect(kept).toHaveLength(1);
    await blocker.query("commit");
    await Promise.all(kept);
    expect(poolsAsking()).toBe(false);
    blocker.release();
    await poolsSettled();
    expect(requests.working()).toBe(0);
  });

  it("K2072-LIM-028 waitUntil が投げても、要求の答えは変わらず、聞き終えてから返す。要求の数も戻る", async () => {
    const lines = quiet();
    const key = Symbol.for("@vercel/request-context");
    const holder = globalThis as unknown as Record<symbol, unknown>;
    const before = holder[key];
    ends.push(async () => void (holder[key] = before));
    const requests = openRequests();
    const pool = await poolOf({ maxUses: MANY, maxAgeMs: HOUR, ...always, requests: requests.working });
    const broken = [
      {
        get: () => ({
          waitUntil: () => {
            throw new Error("渡せない");
          },
        }),
      },
      {
        get: () => {
          throw new Error("文脈が無い");
        },
      },
    ];
    for (const context of broken) {
      holder[key] = context;
      const answer = await requests.run(async () => (await pool.query<{ n: number }>("select 7 as n")).rows[0]!.n);
      expect(answer).toBe(7);
      expect(poolsAsking()).toBe(false);
      expect(requests.working()).toBe(0);
    }
    expect(lines.filter((x) => x.includes("waitUntil に渡せない"))).toHaveLength(2);
  });

  it("K2072-LIM-010 線は環境変数で変えられ、形の違う値は起動で止まる。業務と認証の両方のプールに渡る", () => {
    expect(connectionLimitFrom({ DB_CONNECTION_MAX_USES: "40", DB_CONNECTION_MAX_MINUTES: "5" })).toEqual({
      maxUses: 40,
      maxAgeMs: 300_000,
    });
    const d = connectionLimitFrom({ DB_CONNECTION_MAX_USES: "", DB_CONNECTION_MAX_MINUTES: " " });
    expect(d).toEqual({ maxUses: 100, maxAgeMs: 1_800_000 });
    for (const v of ["0", "19", "10001", "100回", "-1", "20.5"])
      expect(() => connectionLimitFrom({ DB_CONNECTION_MAX_USES: v }), v).toThrow("DB_CONNECTION_MAX_USES");
    expect(() => connectionLimitFrom({ DB_CONNECTION_MAX_MINUTES: "0" })).toThrow("DB_CONNECTION_MAX_MINUTES");
    const server = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
    const pools = [...server.matchAll(/(?:createPool|createAuth)\(\{[\s\S]*?\}\)/g)].map((m) => m[0]);
    expect(pools).toHaveLength(2);
    for (const p of pools) expect(p).toMatch(/\bconnectionLimit\b/);
  });
});
