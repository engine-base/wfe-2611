// K-1965「詰まっています」の口の試験（本物の DB・本物の行の守り・口の入口は createApp と契約の op）。
//   行 ID（K1965-API-…）は 11_tickets/K-1965.md の表と 1 対 1。土台は期限の組（K-483）と同じ due.harness.ts。
//   updateTicket PATCH /tickets/:id ← { stuck_reason: "字" | null }／getTicket・listTickets の答えの stuck { by, reason, days } か null・一覧の due_soon
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { beforeEach, describe, expect, it } from "vitest";
import {
  T,
  asMember,
  boss,
  detail,
  doneTicket,
  f,
  fields,
  json,
  jst,
  num,
  one,
  outsider,
  patch,
  setupDue,
  ticket,
  viewer,
  writer,
  type J,
  type Ticket,
} from "./due.harness.js";

setupDue();

const days = (soon = 2, hold = 7, reply = 3) =>
  f.admin.query("update tenants set due_soon_days = $2, stuck_hold_days = $3, stuck_reply_days = $4 where id = $1", [
    T.tenantId,
    soon,
    hold,
    reply,
  ]);
beforeEach(async () => void (await days()));

const stuckNow = async (t: Ticket) => (await json(await detail(boss, t.id))).data?.["stuck"];
type Item = { id: string; due_soon: number | null; stuck: unknown };
const inList = async (t: Ticket): Promise<Item> => {
  const r = await f.req("GET", "/tickets?view=all&limit=100", { headers: boss.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await r.json()) as { data: Item[] }).data.find((x) => x.id === t.id)!;
};
const lines = (t: Ticket) =>
  num(
    "select count(*) as n from ticket_messages where ticket_id = $1 and kind = 'change' and changes @> '[{\"field\":\"stuck_reason\"}]'",
    [t.id],
  );
const audits = (t: Ticket) =>
  num("select count(*) as n from audit_events where target_id = $1 and action = 'ticket.stuck'", [t.id]);
/** n 日前に保留にした形（状態の変更の 1 行つき） */
const heldFor = async (n: number) => {
  const t = await ticket({ stage: "hold" });
  await f.admin.query(
    `insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, changes, created_by, created_at)
     values ($1, $2, $3, 'change', '保留にした', '[{"field":"stage","from":"作業中","to":"保留"}]', $3, now() - make_interval(days => $4))`,
    [T.tenantId, t.id, boss.id, n],
  );
  return t;
};
const handed = async (n: number, state = "waiting") => {
  const t = await ticket();
  await f.admin.query(
    `insert into ticket_handovers (tenant_id, ticket_id, kind, from_member_id, to_member_id, reason, state, created_by, created_at, decided_at)
     values ($1, $2, 'pass', $3, $4, 'お願いします', $5, $3, now() - make_interval(days => $6), $7)`,
    [T.tenantId, t.id, boss.id, writer.id, state, n, state === "waiting" ? null : new Date()],
  );
  return t;
};

describe("K-1965 詰まっています", () => {
  it("K1965-API-001 正常 × 手で上げる → 200・詳細と一覧に { by: hand, reason, days: 0 }・更新の 1 行と証跡 1 行。null で外すと null に戻り、1 行ずつ増える", async () => {
    const t = await ticket();
    expect(await stuckNow(t)).toBeNull();
    const r = await patch(writer, t.id, { stuck_reason: " 先方の返事が来ない " });
    expect(r.status, await r.clone().text()).toBe(200);
    const want = { by: "hand", reason: "先方の返事が来ない", days: 0 };
    expect(await stuckNow(t)).toEqual(want);
    expect((await inList(t)).stuck).toEqual(want);
    expect([await lines(t), await audits(t)]).toEqual([1, 1]);
    const off = await patch(boss, t.id, { stuck_reason: null });
    expect(off.status).toBe(200);
    expect(await stuckNow(t)).toBeNull();
    expect([await lines(t), await audits(t)]).toEqual([2, 2]);
  });

  it("K1965-API-002 状態 × 同じ理由をもう一度・詰まっていない物を外す → 200・changed false・行も証跡も増えない", async () => {
    const t = await ticket();
    const none = await json(await patch(boss, t.id, { stuck_reason: null }));
    expect(none.data?.["changed"]).toBe(false);
    await patch(boss, t.id, { stuck_reason: "確認待ち" });
    const again = await json(await patch(boss, t.id, { stuck_reason: "確認待ち" }));
    expect(again.data?.["changed"]).toBe(false);
    expect([await lines(t), await audits(t)]).toEqual([1, 1]);
  });

  it("K1965-API-003 入力 × 空・空白だけ（全角も）・201 字・数・真偽 → 422・欄 stuck_reason で書かない。200 字ちょうどは通る", async () => {
    const t = await ticket();
    for (const v of ["", " 　 ", "あ".repeat(201), 3, true]) {
      const r = await patch(boss, t.id, { stuck_reason: v });
      expect(r.status, String(v).slice(0, 10)).toBe(422);
      expect(fields((await r.json()) as J), String(v).slice(0, 10)).toContain("stuck_reason");
    }
    expect(await stuckNow(t)).toBeNull();
    expect((await patch(boss, t.id, { stuck_reason: "あ".repeat(200) })).status).toBe(200);
  });

  it("K1965-API-004 利用者の状態 × 見るだけの人 → 403・別の会社の人 → 404・どちらも書かない", async () => {
    const t = await ticket();
    expect((await patch(viewer, t.id, { stuck_reason: "x" })).status).toBe(403);
    expect((await patch(outsider, t.id, { stuck_reason: "x" })).status).toBe(404);
    expect(await stuckNow(t)).toBeNull();
    const seen = await asMember<{ v: unknown }>(outsider, "select app.ticket_stuck($1) as v", [t.id]);
    expect(seen[0]!.v).toBeNull();
  });

  it("K1965-API-005 状態 × 完了したチケットは 409 E-CONF-018。上げたまま完了にすると消え、開き直しても戻らない", async () => {
    const done = await doneTicket();
    const r = await patch(boss, done.id, { stuck_reason: "x" });
    expect(r.status).toBe(409);
    expect((await json(r))["code"]).toBe("E-CONF-018");
    const t = await ticket();
    await patch(boss, t.id, { stuck_reason: "確認待ち" });
    await f.admin.query("update tickets set completed_at = now(), completed_by = $2 where id = $1", [t.id, boss.id]);
    await f.admin.query("update tickets set completed_at = null, completed_by = null where id = $1", [t.id]);
    const row = await one<{ stuck_reason: string | null; stuck_at: Date | null }>(
      "select stuck_reason, stuck_at from tickets where id = $1",
      [t.id],
    );
    expect(row).toEqual({ stuck_reason: null, stuck_at: null });
  });

  it("K1965-API-006 自動・境目 × 保留が会社の日数（7）ちょうど → by hold・1 日足りない → null。日数を 10 に変えるとすぐ従う", async () => {
    const at = await heldFor(7);
    const before = await heldFor(6);
    expect(await stuckNow(at)).toEqual({ by: "hold", reason: null, days: 7 });
    expect((await inList(at)).stuck).toEqual({ by: "hold", reason: null, days: 7 });
    expect(await stuckNow(before)).toBeNull();
    await days(2, 10);
    expect(await stuckNow(at)).toBeNull();
  });

  it("K1965-API-007 自動・境目 × 渡しの返事が 3 日無い → by handover・2 日 → null・返事の済んだ渡しは数えない。手で上げた理由が先に出る", async () => {
    const late = await handed(3);
    expect(await stuckNow(late)).toEqual({ by: "handover", reason: null, days: 3 });
    expect(await stuckNow(await handed(2))).toBeNull();
    expect(await stuckNow(await handed(9, "accepted"))).toBeNull();
    await patch(boss, late.id, { stuck_reason: "相手が休み" });
    expect(await stuckNow(late)).toEqual({ by: "hand", reason: "相手が休み", days: 0 });
  });

  it("K1965-API-008 期限間近 × 一覧の due_soon：今日 0・2 日後 2・3 日後 null・昨日 null・期限なし null・完了 null。会社の日数を 5 にすると 3 日後が 3", async () => {
    const at = async (due: string | null) => ticket({ due });
    const [today, two, three, past, none] = [
      await at(jst(0)),
      await at(jst(2)),
      await at(jst(3)),
      await at(jst(-1)),
      await at(null),
    ];
    const done = await doneTicket({ due: jst(1) });
    const got = [];
    for (const t of [today, two, three, past, none, done]) got.push((await inList(t)).due_soon);
    expect(got).toEqual([0, 2, null, null, null, null]);
    await days(5);
    expect((await inList(three)).due_soon).toBe(3);
  });
});
