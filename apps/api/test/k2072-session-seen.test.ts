// K-2072 ログインの見張り（app.session_check）が、直前に進めた「最後に見た時刻」を書き直さないことを見る。
//   画面を開くと同じセッションの要求が何本も並ぶ。毎回書くと、同じ行の錠と書き出しを 1 本ずつ順番に待つ。
//   時間で待たずに確かめるため、行の時刻を動かして「直前」と「2 秒前」を作る。書いたかどうかは行の版（xmin）で見る。
//   行 ID（K2072-SEEN-…）は 11_tickets/K-2072.md の表と 1 対 1。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { makeHarness, type Harness } from "./harness.js";

const ADMIN = process.env["DATABASE_URL"]!;
let h: Harness;
let admin: pg.Pool;
let app: pg.Pool;
beforeAll(async () => {
  h = await makeHarness();
  admin = new pg.Pool({ connectionString: ADMIN, max: 2 });
  app = new pg.Pool({ connectionString: ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@"), max: 6 });
}, 120_000);
afterAll(async () => {
  await app?.end();
  await admin?.end();
  await h?.close();
});

interface Row {
  version: string;
  ago: number;
  last_ip: string | null;
  country: string | null;
  device: string | null;
}
/** 画面のセッションを 1 つ作る。ago 秒前に最後に見た形（負なら先の時刻＝必ず「直前」になる） */
async function session(ago: number, known: { ip?: string; country?: string; device?: string } = {}): Promise<string> {
  const sid = `k2072-${randomUUID()}`;
  const made = await admin.query(
    `insert into sessions (tenant_id, member_id, kind_id, auth_session_id, last_seen_at, last_ip, country, device)
     select m.tenant_id, m.id, 'web', $1, now() - make_interval(secs => $2), $3, $4, $5
       from members m
      where m.deleted_at is null and m.kind_id = 'human' order by m.created_at, m.id limit 1`,
    [sid, ago, known.ip ?? null, known.country ?? null, known.device ?? null],
  );
  expect(made.rowCount, "種の人が居る").toBe(1);
  return sid;
}
const rowOf = async (sid: string): Promise<Row> =>
  (
    await admin.query<Row>(
      `select xmin::text as version, extract(epoch from now() - last_seen_at)::float8 as ago, last_ip, country, device
         from sessions where auth_session_id = $1`,
      [sid],
    )
  ).rows[0]!;
const check = (c: pg.Pool | pg.PoolClient, sid: string, ip = "192.0.2.1") =>
  c.query("select * from app.session_check($1, 'JP', 'mac', $2)", [sid, ip]);
const KNOWN = { ip: "192.0.2.1", country: "JP", device: "mac" };

describe("K-2072 ログインの見張りの書き込み", () => {
  it("K2072-SEEN-001 直前に進めてあり、ほかの欄も替わらなければ、答えは返して行は書かない", async () => {
    const sid = await session(-60, KNOWN);
    const before = await rowOf(sid);
    const answers = await Promise.all(Array.from({ length: 6 }, () => check(app, sid)));
    expect(answers.map((a) => a.rowCount)).toEqual([1, 1, 1, 1, 1, 1]);
    expect((await rowOf(sid)).version).toBe(before.version);
  });

  it("K2072-SEEN-002 1 秒より前なら、最後に見た時刻が今に進む", async () => {
    const sid = await session(2, KNOWN);
    const before = await rowOf(sid);
    expect((await check(app, sid)).rowCount).toBe(1);
    const after = await rowOf(sid);
    expect(after.version).not.toBe(before.version);
    expect(after.ago).toBeLessThan(before.ago);
  });

  it("K2072-SEEN-003 直前に進めてあっても、初めての国・端末・IP は書き、IP が替わった記録も 1 行残る", async () => {
    const sid = await session(-60);
    await check(app, sid);
    expect(await rowOf(sid)).toMatchObject({ last_ip: "192.0.2.1", country: "JP", device: "mac" });
    await check(app, sid, "192.0.2.77");
    expect((await rowOf(sid)).last_ip).toBe("192.0.2.77");
    const logged = await admin.query(
      "select 1 from security_events where kind_id = 'ip_changed' and detail->>'to_ip' = '192.0.2.77' and member_id = (select member_id from sessions where auth_session_id = $1)",
      [sid],
    );
    expect(logged.rowCount).toBe(1);
  });

  it("K2072-SEEN-004 同じセッションの行をほかの取引が押さえていても、直前に進めてあれば待たずに答える", async () => {
    const sid = await session(-60, KNOWN);
    const holder = await admin.connect();
    const asker = await app.connect();
    try {
      await holder.query("begin");
      await holder.query("select 1 from sessions where auth_session_id = $1 for update", [sid]);
      await asker.query("begin");
      await asker.query("set local lock_timeout = '2s'"); // 錠を待つ形なら、ここで誤りになる
      expect((await check(asker, sid)).rowCount).toBe(1);
      await asker.query("commit");
    } finally {
      await holder.query("rollback");
      holder.release();
      await asker.query("rollback");
      asker.release();
    }
  });
});
