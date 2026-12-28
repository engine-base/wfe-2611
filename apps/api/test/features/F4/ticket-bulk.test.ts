// K-2055「一覧のまとめて変える」の口の試験（bulkUpdateTickets・POST /api/v1/tickets/bulk・本物の DB）。行 ID（K2055-API-…）は 11_tickets/K-2055.md の表と 1 対 1。
//   体：ticket_ids（1〜50）と、変える欄をちょうど 1 つ（assignee_member_id・due_on・parent_ticket_id）と reason（担当者と期限では必須）。
//   答え：updated ＝ { id, number, title, state（changed・same・asked） }・skipped ＝ { id, number, title, code, message }。
//   1 件ごとに別の取引。守りは 1 件ずつの口（updateTicket・createTicketHandover）と同じ物を通る。
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { setupHandover, type P, type TicketRef } from "../F8/handover.harness.js";

const h = setupHandover("K2055");

interface Done {
  updated: { id: string; number: string; title: string; state: string }[];
  skipped: { id: string; number: string | null; title: string | null; code: string; message: string }[];
}

beforeAll(async () => {
  await h.use(["ticket-bulk"]);
  h.limits["bulkUpdateTickets"] = 10_000;
}, 120_000);

const REASON = "月末の締めに合わせて組み直した";
const send = (who: P, body: unknown, key?: string) =>
  h.req("POST", "/tickets/bulk", { headers: { ...who.auth, ...(key ? { "idempotency-key": key } : {}) }, body });
const ids = (ts: readonly TicketRef[]) => ts.map((t) => t.id);
const bulk = async (who: P, ts: readonly TicketRef[], change: Record<string, unknown>): Promise<Done> => {
  const r = await send(who, { ticket_ids: ids(ts), ...change });
  expect(r.status, await r.clone().text()).toBe(201);
  return ((await r.json()) as { data: Done }).data;
};
const states = (d: Done) => d.updated.map((x) => [x.id, x.state]);
const codes = (d: Done) => d.skipped.map((x) => [x.id, x.code]);
const dueOf = async (id: string) =>
  (await h.one<{ d: string | null }>("select to_char(due_on, 'YYYY-MM-DD') as d from tickets where id = $1", [id])).d;
const parentOf = async (id: string) =>
  (await h.one<{ p: string | null }>("select parent_ticket_id as p from tickets where id = $1", [id])).p;

describe("K-2055 まとめて変える", () => {
  it("K2055-API-001 担当者：グループを管理する人が 2 件を佐藤に変えると、2 件とも担当者が替わる（changed）。答えの形はちょうど updated と skipped", async () => {
    const w = await h.world();
    const a = await h.ticket(w, { title: "一次返信" });
    const b = await h.ticket(w, { title: "見積の送付", assignee: w.suzuki });
    const d = await bulk(w.mgr, [a, b], { assignee_member_id: w.sato.id, reason: REASON });
    expect(Object.keys(d).sort()).toEqual(["skipped", "updated"]);
    expect(d.updated).toEqual([
      { id: a.id, number: a.number, title: "一次返信", state: "changed" },
      { id: b.id, number: b.number, title: "見積の送付", state: "changed" },
    ]);
    expect(d.skipped).toEqual([]);
    expect(await Promise.all([a, b].map((t) => h.assigneeOf(t.id)))).toEqual([w.sato.id, w.sato.id]);
  });

  it("K2055-API-002 期限：2 件を同じ日に変え、もうその日の 1 件は same。null で期限をなくせる。理由は 1 件ずつの直す口と同じ証跡に残る", async () => {
    const w = await h.world();
    const day = h.jstDay(10);
    const a = await h.ticket(w);
    const b = await h.ticket(w, { due: null });
    const c = await h.ticket(w, { due: day });
    const d = await bulk(w.boss, [a, b, c], { due_on: day, reason: REASON });
    expect(states(d)).toEqual([
      [a.id, "changed"],
      [b.id, "changed"],
      [c.id, "same"],
    ]);
    expect(await Promise.all([a, b, c].map((t) => dueOf(t.id)))).toEqual([day, day, day]);
    expect(states(await bulk(w.boss, [a], { due_on: null, reason: REASON }))).toEqual([[a.id, "changed"]]);
    expect(await dueOf(a.id)).toBeNull();
  });

  it("K2055-API-003 一部だけ通る：完了・親の期限を超える子・見えない物は訳つきで外れ、通る物は変わったまま残る。よその会社・消した・無い id は同じ「見つかりません」で番号も題名も返さない", async () => {
    const w = await h.world();
    const good = await h.ticket(w);
    const done = await h.ticket(w, { stage: "done", completed: true });
    const top = await h.ticket(w);
    const child = await h.ticket(w, { parent: top.id });
    const gone = await h.ticket(w, { deleted: true });
    const foreign = await h.ticket({ ...w, co: w.other }, { assignee: w.outsider, title: "よその会社の秘密" });
    const none: TicketRef = { id: randomUUID(), number: "" };
    const day = h.jstDay(20);
    const r = await send(w.boss, {
      ticket_ids: ids([done, child, gone, foreign, none, good]),
      due_on: day,
      reason: REASON,
    });
    expect(r.status).toBe(201);
    const text = await r.clone().text();
    expect(text).not.toContain("よその会社の秘密");
    const d = ((await r.json()) as { data: Done }).data;
    expect(states(d)).toEqual([[good.id, "changed"]]);
    expect(codes(d)).toEqual([
      [done.id, "E-DUE-007"],
      [child.id, "E-DUE-005"],
      [gone.id, "E-PAGE-001"],
      [foreign.id, "E-PAGE-001"],
      [none.id, "E-PAGE-001"],
    ]);
    expect(d.skipped[0]).toMatchObject({
      number: done.number,
      message: "完了したチケットの期限は変えられません",
    });
    for (const x of d.skipped.slice(2)) expect([x.number, x.title]).toEqual([null, null]);
    expect(await dueOf(good.id)).toBe(day);
    expect(await dueOf(child.id)).toBe(h.jstDay(7));
    expect(await dueOf(foreign.id)).toBe(h.jstDay(7));
  });

  it("K2055-API-004 自分が担当の物の担当者を変えると、引き継ぎの頼みが出る（asked）：相手が受けるまで担当者は自分のまま。もう頼んでいる物は、待っている相手の名前つきの訳で外れる", async () => {
    const w = await h.world();
    const a = await h.ticket(w);
    const waiting = await h.ticket(w);
    await h.waiting(w, { ticketId: waiting.id, to: w.suzuki });
    const d = await bulk(w.boss, [a, waiting], { assignee_member_id: w.sato.id, reason: REASON });
    expect(states(d)).toEqual([[a.id, "asked"]]);
    expect(codes(d)).toEqual([[waiting.id, "E-HND-004"]]);
    expect(d.skipped[0]!.message).toContain(w.suzuki.name);
    expect(d.skipped[0]!.message).not.toContain("{");
    expect(await h.assigneeOf(a.id)).toBe(w.boss.id);
    const rows = await h.handoversOf(a.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "pass", state: "waiting", to_member_id: w.sato.id });
  });

  it("K2055-API-005 親：2 件を同じ親の下に入れ、選んだ中に親自身が在ればそれだけ外れる。null で親を外せる。見えない親・よその会社の親は見つからない扱いで何も変わらない", async () => {
    const w = await h.world();
    const top = await h.ticket(w, { due: h.jstDay(30) });
    const a = await h.ticket(w);
    const b = await h.ticket(w);
    const d = await bulk(w.boss, [a, top, b], { parent_ticket_id: top.id });
    expect(states(d)).toEqual([
      [a.id, "changed"],
      [b.id, "changed"],
    ]);
    expect(codes(d)).toEqual([[top.id, "E-TKT-001"]]);
    expect(await Promise.all([a, b].map((t) => parentOf(t.id)))).toEqual([top.id, top.id]);
    expect(states(await bulk(w.boss, [a], { parent_ticket_id: null }))).toEqual([[a.id, "changed"]]);
    expect(await parentOf(a.id)).toBeNull();
    const foreign = await h.ticket({ ...w, co: w.other }, { assignee: w.outsider });
    expect(codes(await bulk(w.boss, [a], { parent_ticket_id: foreign.id }))).toEqual([[a.id, "E-PAGE-001"]]);
    expect(await parentOf(a.id)).toBeNull();
  });

  it("K2055-API-006 役：見るだけの人は 1 件も変えられない（全部が訳つきで外れる）。書けるだけの人は期限は変えられるが、ほかの人が担当の物の担当者は変えられない", async () => {
    const w = await h.world();
    const a = await h.ticket(w);
    const b = await h.ticket(w);
    for (const change of [
      { due_on: h.jstDay(9), reason: REASON },
      { assignee_member_id: w.sato.id, reason: REASON },
      { parent_ticket_id: b.id },
    ]) {
      const d = await bulk(w.viewer, [a], change);
      expect(d.updated).toEqual([]);
      expect(codes(d)).toEqual([[a.id, "E-HND-002"]]);
    }
    expect(states(await bulk(w.suzuki, [a, b], { due_on: h.jstDay(9), reason: REASON }))).toHaveLength(2);
    const d = await bulk(w.suzuki, [a], { assignee_member_id: w.sato.id, reason: REASON });
    expect(codes(d)).toEqual([[a.id, "E-HND-002"]]);
    expect(await h.assigneeOf(a.id)).toBe(w.boss.id);
    expect(await parentOf(a.id)).toBeNull();
    const out = await bulk(w.outsider, [a], { due_on: h.jstDay(12), reason: REASON });
    expect(codes(out)).toEqual([[a.id, "E-PAGE-001"]]);
    expect(await dueOf(a.id)).toBe(h.jstDay(9));
  });

  it("K2055-API-007 入力：件数の外・uuid でない・変える欄が無い／2 つ・理由なし・長すぎる理由・暦に無い日・親に理由・知らない欄は 422 で 1 件も変わらない", async () => {
    const w = await h.world();
    const t = await h.ticket(w);
    const one = [t.id];
    const day = h.jstDay(9);
    const many = Array.from({ length: 51 }, () => randomUUID());
    const bad: [Record<string, unknown>, string][] = [
      [{ due_on: day, reason: REASON }, "ticket_ids が無い"],
      [{ ticket_ids: [], due_on: day, reason: REASON }, "0 件"],
      [{ ticket_ids: many, due_on: day, reason: REASON }, "51 件"],
      [{ ticket_ids: ["EG-1"], due_on: day, reason: REASON }, "uuid でない"],
      [{ ticket_ids: one }, "変える欄が無い"],
      [{ ticket_ids: one, reason: REASON }, "理由だけ"],
      [{ ticket_ids: one, due_on: day, parent_ticket_id: null, reason: REASON }, "変える欄が 2 つ"],
      [{ ticket_ids: one, due_on: day }, "期限に理由が無い"],
      [{ ticket_ids: one, due_on: day, reason: "　 " }, "理由が空白だけ"],
      [{ ticket_ids: one, due_on: day, reason: "あ".repeat(201) }, "期限の理由が 201 字"],
      [{ ticket_ids: one, due_on: "2027-02-30", reason: REASON }, "暦に無い日"],
      [{ ticket_ids: one, assignee_member_id: w.sato.id }, "担当者に理由が無い"],
      [{ ticket_ids: one, assignee_member_id: null, reason: REASON }, "担当者が null"],
      [{ ticket_ids: one, assignee_member_id: "sato", reason: REASON }, "担当者が uuid でない"],
      [{ ticket_ids: one, parent_ticket_id: null, reason: REASON }, "親に理由"],
      [{ ticket_ids: one, stage_key: "done" }, "知らない欄"],
    ];
    for (const [body, label] of bad) {
      const r = await send(w.boss, body);
      expect(r.status, `${label} ${await r.clone().text()}`).toBe(422);
    }
    expect(await dueOf(t.id)).toBe(h.jstDay(7));
    expect(await h.handoversOf(t.id)).toEqual([]);
  });

  it("K2055-API-008 入口：ログインが無ければ 401・1 分の上限を超えれば 429 で、どちらも何も変わらない", async () => {
    const w = await h.world();
    const t = await h.ticket(w);
    const body = { ticket_ids: [t.id], due_on: h.jstDay(9), reason: REASON };
    expect((await h.req("POST", "/tickets/bulk", { body })).status).toBe(401);
    const before = h.limits["bulkUpdateTickets"]!;
    h.limits["bulkUpdateTickets"] = 0;
    try {
      expect((await send(w.boss, body)).status).toBe(429);
    } finally {
      h.limits["bulkUpdateTickets"] = before;
    }
    expect(await dueOf(t.id)).toBe(h.jstDay(7));
  });

  it("K2055-API-009 同じ冪等の鍵で 2 回送ると、2 回目は最初の答えのまま（頼みは 1 つ）。同じ鍵で中身が違えば 409", async () => {
    const w = await h.world();
    const t = await h.ticket(w);
    const key = randomUUID();
    const body = { ticket_ids: [t.id], assignee_member_id: w.sato.id, reason: REASON };
    const first = await send(w.boss, body, key);
    const second = await send(w.boss, body, key);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(await second.json()).toEqual(await first.json());
    expect(await h.handoversOf(t.id)).toHaveLength(1);
    expect((await send(w.boss, { ...body, reason: "別の理由" }, key)).status).toBe(409);
  });

  it("K2055-API-010 同時：2 人が同じ 3 件の期限を同時に変えても、どちらも 201 で全部がどちらかの日になる。互いを親にする 2 つの要求は、片方だけが通る（輪にならない）", async () => {
    const w = await h.world();
    const ts = [await h.ticket(w), await h.ticket(w), await h.ticket(w)];
    const [x, y] = [h.jstDay(11), h.jstDay(12)];
    const both = await Promise.all([
      bulk(w.boss, ts, { due_on: x, reason: REASON }),
      bulk(w.suzuki, [...ts].reverse(), { due_on: y, reason: REASON }),
    ]);
    for (const d of both) expect(d.updated.length + d.skipped.length).toBe(3);
    for (const t of ts) expect([x, y]).toContain(await dueOf(t.id));
    const [a, b] = [await h.ticket(w), await h.ticket(w)];
    const pair = await Promise.all([
      bulk(w.boss, [a], { parent_ticket_id: b.id }),
      bulk(w.boss, [b], { parent_ticket_id: a.id }),
    ]);
    expect(pair.map((d) => d.updated.length).sort()).toEqual([0, 1]);
    expect((await Promise.all([a, b].map((t) => parentOf(t.id)))).filter((p) => p !== null)).toHaveLength(1);
  });

  it("K2055-API-011 DB が書けない間は、全部が Kaname の側の失敗なので 503・E-PAGE-003 で何も変わらない。ログに題名・番号・理由を出さない", async () => {
    const w = await h.world();
    const t = await h.ticket(w, { title: "社外秘の題名" });
    let status = 0;
    let code: unknown;
    const logs = await h.captureLogs(async () => {
      await h.breakOn("tickets", w.co.tenantId, "update", async () => {
        const r = await send(w.boss, { ticket_ids: [t.id], due_on: h.jstDay(9), reason: REASON });
        status = r.status;
        code = ((await r.json()) as { code?: unknown }).code;
      });
    });
    expect([status, code]).toEqual([503, "E-PAGE-003"]);
    expect(await dueOf(t.id)).toBe(h.jstDay(7));
    for (const word of ["社外秘の題名", t.number, REASON]) expect(logs).not.toContain(word);
  });

  it("K2055-API-012 重なった id と大文字の id は 1 件にまとめる（頼みも証跡も 1 回）", async () => {
    const w = await h.world();
    const t = await h.ticket(w);
    const r = await send(w.boss, {
      ticket_ids: [t.id, t.id.toUpperCase(), t.id],
      assignee_member_id: w.sato.id,
      reason: REASON,
    });
    expect(r.status).toBe(201);
    expect(((await r.json()) as { data: Done }).data.updated).toHaveLength(1);
    expect(await h.handoversOf(t.id)).toHaveLength(1);
  });
});
