// K-2044「渡されたチケットを、一覧の自分に関わるものに出す」の口の試験（本物の DB）。行 ID（K2044-API-…）は 11_tickets/K-2044.md の表と 1 対 1。
//   GET /api/v1/tickets：view=mine に、自分が受ける番の渡し（待っている・期限が過ぎていない・引き継いでもらうか配る）のチケットが入る（D-203.1）。
//     行の handed ＝ { id: 渡しの id, from: { id, display_name } }（無ければ null）・欄 handed=true／false で絞る・meta.counts.handed は絞った件数と同じ。
//   条件は app.my_handed_tickets（DB）と query.ts の MINE_SQL の 1 か所。平らな一覧・木・ガント・日ごとの読みが同じ集まりになる。
import { beforeAll, describe, expect, it } from "vitest";
import { setupHandover, type P, type World } from "./handover.harness.js";

const h = setupHandover("K2044");

interface Row {
  id: string;
  title: string;
  assignee: { id: string } | null;
  handed: { id: string; from: { id: string; display_name: string } } | null;
}
interface Page {
  data: Row[];
  meta: { next_cursor: string | null; counts?: Record<string, number> };
}

beforeAll(async () => {
  await h.use(["tickets"]);
  h.limits["listTickets"] = 10_000;
}, 120_000);

const get = (who: P, q = "") => h.req("GET", `/tickets${q ? `?${q}` : ""}`, { headers: who.auth });
const page = async (who: P, q = ""): Promise<Page> => {
  const r = await get(who, q);
  expect(r.status, `${q} ${await r.clone().text()}`).toBe(200);
  return (await r.json()) as Page;
};
const ids = (p: Page) => p.data.map((x) => x.id);
const sorted = (xs: string[]) => [...xs].sort();
/** 自分に関わるものに出る id と、渡されたものの数 */
const mine = async (who: P) => {
  const p = await page(who, "view=mine&limit=100");
  return { ids: ids(p), handed: p.meta.counts!["handed"] };
};
/** 担当は boss のチケットを sato に渡した形（待っている）を 1 つ置く */
const handTo = async (w: World, o: Partial<Parameters<typeof h.waiting>[1]> = {}, t: { due?: string | null } = {}) => {
  const ticket = await h.ticket(w, t);
  return { ticket: ticket.id, handover: await h.waiting(w, { ticketId: ticket.id, ...o }) };
};
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const MIN = 60_000;

describe("K-2044 自分に関わるものに出る渡し", () => {
  it("K2044-API-001 待っている渡しは相手の「自分に関わるもの」に 1 行で出て、行に渡しの id と渡した人が載り、数は 1。渡した人・関係ない人の行と数は変わらない", async () => {
    const w = await h.world();
    const x = await handTo(w);
    const p = await page(w.sato, "view=mine");
    expect(ids(p)).toEqual([x.ticket]);
    expect(p.data[0]!.handed).toEqual({ id: x.handover, from: { id: w.boss.id, display_name: w.boss.name } });
    expect(p.data[0]!.assignee?.id).toBe(w.boss.id);
    expect(p.meta.counts).toMatchObject({ handed: 1, assigned: 0, approve: 0 });
    const from = await page(w.boss, "view=mine");
    expect(ids(from)).toEqual([x.ticket]); // 担当者のまま
    expect(from.data[0]!.handed).toBeNull();
    expect(from.meta.counts!["handed"]).toBe(0);
    expect(await mine(w.suzuki)).toEqual({ ids: [], handed: 0 });
  });

  it("K2044-API-002 受けた後は担当者として 1 行のまま：handed は null・数は渡されたもの 0・担当 1。渡した人の「自分に関わるもの」からは消える", async () => {
    const w = await h.world();
    const x = await handTo(w);
    const r = await h.answer(w.sato, x.handover, { decision: "accept" });
    expect(r.status, await r.clone().text()).toBe(200);
    const p = await page(w.sato, "view=mine");
    expect(ids(p)).toEqual([x.ticket]);
    expect(p.data[0]!.handed).toBeNull();
    expect(p.meta.counts).toMatchObject({ handed: 0, assigned: 1 });
    expect((await mine(w.boss)).ids).toEqual([]);
  });

  it("K2044-API-003 断った・取り下げた・受けた記録だけ・消した渡しは出ない", async () => {
    const w = await h.world();
    const declined = await handTo(w);
    const r = await h.answer(w.sato, declined.handover, {
      decision: "decline",
      decline_reason: "今週は手が空きません",
    });
    expect(r.status, await r.clone().text()).toBe(200);
    await handTo(w, { state: "withdrawn" });
    await handTo(w, { state: "accepted" });
    const gone = await handTo(w);
    await h.f.admin.query("update ticket_handovers set deleted_at = now() where id = $1", [gone.handover]);
    expect(await mine(w.sato)).toEqual({ ids: [], handed: 0 });
  });

  it("K2044-API-004 返事の期限：過ぎた物は出ない・まだの物と期限の無い物は出る", async () => {
    const w = await h.world();
    await handTo(w, { replyDue: at(-1000) });
    const ahead = await handTo(w, { replyDue: at(10 * MIN) });
    const none = await handTo(w, { replyDue: null });
    const got = await mine(w.sato);
    expect(sorted(got.ids)).toEqual(sorted([ahead.ticket, none.ticket]));
    expect(got.handed).toBe(2);
  });

  it("K2044-API-005 種類：配る（distribute）は出る。担当者への申し出（offer）と上へ上げる（escalate）は、渡されたものに入らない", async () => {
    const w = await h.world();
    const dist = await handTo(w, { kind: "distribute", from: w.mgr });
    const offer = await handTo(w, { kind: "offer", from: w.sato, to: w.boss });
    await handTo(w, { kind: "escalate", to: w.mgr });
    expect(await mine(w.sato)).toEqual({ ids: [dist.ticket], handed: 1 });
    const boss = await page(w.boss, "view=mine&limit=100");
    expect(boss.data.find((x) => x.id === offer.ticket)?.handed).toBeNull();
    expect(boss.meta.counts!["handed"]).toBe(0);
    expect(await mine(w.mgr)).toEqual({ ids: [], handed: 0 });
  });

  it("K2044-API-006 グループ宛て：そのグループを管理する人（上のグループを管理する人も）にだけ出る。同じグループの普通の人と、そのグループを管理していない人には出ない", async () => {
    const w = await h.world();
    const x = await handTo(w, { kind: "distribute", toScope: w.co.jd });
    expect(await mine(w.jdMgr)).toEqual({ ids: [x.ticket], handed: 1 });
    expect(await mine(w.jdMember)).toEqual({ ids: [], handed: 0 });
    expect(await mine(w.mgr)).toEqual({ ids: [x.ticket], handed: 1 }); // 上のグループ（営業）を管理する人
    const eg = await handTo(w, { kind: "distribute", toScope: w.co.eg });
    const mgr = await mine(w.mgr);
    expect(sorted(mgr.ids)).toEqual(sorted([x.ticket, eg.ticket]));
    expect(mgr.handed).toBe(2);
    expect(await mine(w.jdMgr)).toEqual({ ids: [x.ticket], handed: 1 });
  });

  it("K2044-API-007 重なり：担当・承認・渡しが同じチケットに重なっても 1 行だけ・続けて読んでも重ならない", async () => {
    const w = await h.world();
    const x = await handTo(w);
    await h.f.admin.query(
      "insert into approvals (tenant_id, scope_id, ticket_id, approver_member_id, requested_by) values ($1, $2, $3, $4, $5)",
      [w.co.tenantId, w.co.eg, x.ticket, w.sato.id, w.boss.id],
    );
    const own = await h.ticket(w, { assignee: w.sato });
    await h.waiting(w, { ticketId: own.id, from: w.mgr });
    const p = await page(w.sato, "view=mine&limit=100");
    expect(sorted(ids(p))).toEqual(sorted([x.ticket, own.id]));
    expect(p.meta.counts).toMatchObject({ handed: 2, assigned: 1, approve: 1 });
    const first = await page(w.sato, "view=mine&limit=1");
    const second = await page(w.sato, `view=mine&limit=1&cursor=${encodeURIComponent(first.meta.next_cursor!)}`);
    expect([...ids(first), ...ids(second)]).toEqual(ids(p));
  });
});

describe("K-2044 絞り・数・ほかの見え方", () => {
  it("K2044-API-008 欄 handed：true は渡されたものだけ・false はそれ以外・空は指定なし・ほかの値は 422", async () => {
    const w = await h.world();
    const x = await handTo(w);
    const own = await h.ticket(w, { assignee: w.sato });
    expect(ids(await page(w.sato, "view=mine&handed=true"))).toEqual([x.ticket]);
    expect(ids(await page(w.sato, "view=mine&handed=false"))).toEqual([own.id]);
    expect(sorted(ids(await page(w.sato, "view=mine&handed=")))).toEqual(sorted([x.ticket, own.id]));
    expect(ids(await page(w.sato, "view=all&handed=true"))).toEqual([x.ticket]);
    for (const v of ["yes", "TRUE", "1"]) expect((await get(w.sato, `handed=${v}`)).status, v).toBe(422);
  });

  it("K2044-API-009 数は札を押した後の一覧（handed=true・done=false）の件数と同じ：完了したチケットは数えない・絞っても数は変わらない", async () => {
    const w = await h.world();
    await handTo(w);
    await handTo(w, {}, { due: null });
    const done = await h.ticket(w, { stage: "done", completed: true });
    await h.waiting(w, { ticketId: done.id });
    const p = await page(w.sato, "view=mine&handed=true&done=false&limit=100");
    expect(p.data).toHaveLength(2);
    expect(p.meta.counts!["handed"]).toBe(2);
    expect((await page(w.sato, "view=mine&overdue=true")).meta.counts!["handed"]).toBe(2);
  });

  it("K2044-API-010 見える範囲：消したチケット・ほかの人の下書きは出ず、数にも入らない。別の会社の人・止まった人には何も出ない", async () => {
    const w = await h.world();
    const deleted = await h.ticket(w, { deleted: true });
    const draft = await h.ticket(w, { draft: w.boss });
    for (const t of [deleted, draft]) await h.waiting(w, { ticketId: t.id });
    expect(await mine(w.sato)).toEqual({ ids: [], handed: 0 });
    await handTo(w);
    expect(await mine(w.outsider)).toEqual({ ids: [], handed: 0 });
    await handTo(w, { to: w.stopped });
    expect(await h.asMember(w.stopped, "select * from app.my_handed_tickets()")).toEqual([]);
  });

  it("K2044-API-012 グループの外の人に渡した：答えるまでは出る。断った後は「自分に関わるもの」にも「すべて」にも出ない（見える範囲は前のまま）", async () => {
    const w = await h.world();
    const x = await handTo(w, { to: w.jdMember });
    expect(await mine(w.jdMember)).toEqual({ ids: [x.ticket], handed: 1 });
    const r = await h.answer(w.jdMember, x.handover, { decision: "decline", decline_reason: "担当の範囲の外です" });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await mine(w.jdMember)).toEqual({ ids: [], handed: 0 });
    expect(ids(await page(w.jdMember, "view=all"))).toEqual([]);
  });

  it("K2044-API-011 木・ガント・日ごとの読みも同じ集まり：渡されたチケットが出て、行に渡した人が載る", async () => {
    const w = await h.world();
    const x = await handTo(w, {}, { due: h.jstDay(3) });
    const other = await h.ticket(w, { due: h.jstDay(3) });
    for (const q of ["tree=true", "gantt=true", `days_from=${h.jstDay(0)}`]) {
      const p = await page(w.sato, `view=mine&${q}`);
      expect(ids(p), q).toEqual([x.ticket]);
      expect(p.data[0]!.handed?.from.id, q).toBe(w.boss.id);
      expect(ids(p), q).not.toContain(other.id);
    }
  });
});
