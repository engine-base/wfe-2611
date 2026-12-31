// K-2072「staging で口が 60 秒の上限まで止まった」の単体の試験（本物の Postgres の前に、答えを止められる中継ぎを置く）。
//   行 ID（K2072-DB-004〜010）は 11_tickets/K-2072.md の表と 1 対 1。
import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type pg from "pg";
import { createAuth } from "@kaname/auth";
import { createPool, type PoolOptions } from "@kaname/db/pool";

const DB = new URL(process.env["DATABASE_URL"]!);

interface Relay {
  url: string;
  /** つないだ回数 */
  opened: () => number;
  /** 今つながっている物の、DB からの答えを止める */
  mute: () => void;
}
const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
  vi.restoreAllMocks();
});

/** DB への中継ぎ。初めの stall 回は、つないだまま何も答えない（束ね役が受けたまま止まった形） */
async function relay(stall = 0): Promise<Relay> {
  let opened = 0;
  const muted = new WeakSet<Socket>();
  const live = new Set<Socket>();
  const server: Server = createServer((from) => {
    opened += 1;
    live.add(from);
    from.on("error", () => undefined);
    from.on("close", () => live.delete(from));
    if (opened <= stall) return void from.resume();
    const to = connect(Number(DB.port || 5432), DB.hostname);
    to.on("error", () => from.destroy());
    to.on("data", (d) => void (muted.has(from) || from.write(d)));
    to.on("close", () => void (muted.has(from) || from.destroy()));
    from.on("data", (d) => to.write(d));
    from.on("close", () => to.destroy());
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  ends.push(async () => {
    for (const s of live) s.destroy();
    await new Promise((ok) => server.close(ok));
  });
  const url = new URL(DB);
  url.hostname = "127.0.0.1";
  url.port = String((server.address() as AddressInfo).port);
  return {
    url: url.toString(),
    opened: () => opened,
    mute: () => live.forEach((s) => muted.add(s)),
  };
}
function poolOf(r: Relay, o: Partial<PoolOptions> = {}): pg.Pool {
  const pool = createPool({ databaseUrl: r.url, max: 1, connectTimeoutMs: 1_000, ...o });
  ends.push(() => pool.end());
  return pool;
}
const one = async (pool: pg.Pool): Promise<unknown> => (await pool.query<{ n: number }>("select 1 as n")).rows[0]?.n;
const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => undefined);

describe("K-2072 つながらない・答えの来ない DB の接続", () => {
  it("K2072-DB-004 つなぐのが 1 回止まっても、つなぎ直して答える", async () => {
    quiet();
    const r = await relay(1);
    expect(await one(poolOf(r))).toBe(1);
    expect(r.opened()).toBe(2);
  });

  it("K2072-DB-005 2 回とも止まったら断る。3 回目はつながず、断った後も枠は減らない", async () => {
    quiet();
    const r = await relay(2);
    const pool = poolOf(r);
    await expect(one(pool)).rejects.toThrow(/timeout/i);
    expect(r.opened()).toBe(2);
    expect(await one(pool)).toBe(1);
  });

  it("K2072-DB-006 つながらない訳が時間切れでなければ、つなぎ直さない", async () => {
    const r = await relay();
    const url = new URL(r.url);
    url.password = "wrong";
    url.username = "k2072_nobody";
    const pool = poolOf({ ...r, url: url.toString() });
    await expect(one(pool)).rejects.toThrow();
    expect(r.opened()).toBe(1);
  });

  it("K2072-DB-007 答えが来なければ上限で断り、その接続を捨てる。次は新しい接続で答える", async () => {
    const warn = quiet();
    const r = await relay();
    const pool = poolOf(r, { answerTimeoutMs: 500 });
    expect(await one(pool)).toBe(1);
    r.mute();
    await expect(one(pool)).rejects.toThrow("Query read timeout");
    expect(await one(pool)).toBe(1);
    expect(r.opened()).toBe(2);
    expect(warn.mock.calls.flat().join("\n")).toContain("[db-lost]");
    expect(warn.mock.calls.flat().join("\n")).not.toContain("select");
  });

  it("K2072-DB-008 取引の途中で答えが来なくなっても、取り消しの文で 2 度は待たず、その接続を捨てる", async () => {
    quiet();
    const r = await relay();
    const pool = poolOf(r, { answerTimeoutMs: 2_000 });
    const held = await pool.connect();
    await held.query("begin");
    r.mute();
    const t0 = Date.now();
    await expect(held.query("select 1")).rejects.toThrow("Query read timeout");
    await expect(held.query("rollback")).rejects.toThrow("Query read timeout");
    expect(Date.now() - t0).toBeLessThan(3_900);
    held.release();
    expect(await one(pool)).toBe(1);
    expect(r.opened()).toBe(2);
  });

  it("K2072-DB-009 関数が休んでいる間に片付け時を過ぎた空きは使わず、つなぎ直す。過ぎていなければ使い回す", async () => {
    const r = await relay();
    let now = 1_000_000;
    const pool = poolOf(r, { now: () => now });
    expect(await one(pool)).toBe(1);
    now += 29_000;
    expect(await one(pool)).toBe(1);
    expect(r.opened()).toBe(1);
    now += 31_000;
    expect(await one(pool)).toBe(1);
    expect(r.opened()).toBe(2);
  });

  it("K2072-DB-010 認証のプールも、つなぐのが止まったままにならない（前は上限が無く、口が 60 秒止まった）", async () => {
    quiet();
    const r = await relay(1);
    const app = poolOf(r);
    const { pool } = createAuth({
      authDatabaseUrl: r.url,
      appPool: app,
      secret: "test-secret-0123456789-abcdefghijklmnop",
      baseURL: "http://localhost:3000",
      poolMax: 1,
    });
    ends.push(() => pool.end());
    expect(await one(pool)).toBe(1);
    expect(r.opened()).toBe(2);
  }, 15_000);
});
