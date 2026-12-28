// K-2019「1 件にチケットを付ける・外す／取引先のグループに渡す／段階ごとの配るもの／設定の値」の単体の試験（口・本物の DB）。
//   名前の頭の行 ID（K2019-API-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
// 口：POST /api/v1/records/:id/tickets（linkLedgerRecordTicket）／DELETE /api/v1/records/:id/tickets/:ticket_id（unlinkLedgerRecordTicket）／
//     PUT /api/v1/records/:id/shares（setLedgerRecordShares）／PUT /api/v1/record-stages/:id/dispatch（setLedgerStageDispatch）／
//     POST /api/v1/records/:id/stage の dispatch_ids（配るものをチケットにして子チケットに付ける）。
//   チケットは、この葉の口（配るもの）で作った物を使う（チケットを作る口 K-60 の準備に頼らない）。
// 土台 ledger-records.harness.ts・ledger-records-ai.harness.ts。口の振る舞いは apps/api/src/hooks/ledger-records.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BARE,
  REC_DATA_KEY,
  REC_LINKED,
  REC_NO_DISPATCH,
  REC_NO_GROUP,
  REC_NO_TICKET,
  REC_OWNER,
  W,
  audits,
  codeOf,
  createRecord,
  dbRow,
  deleteRecord,
  f,
  fieldsOf,
  freshLedger,
  getRecord,
  importRecords,
  json,
  listOf,
  metaOf,
  moveRecord,
  num,
  patchRecord,
  rowOf,
  rowsOf,
  seedRecord,
  setupLedgerRecords,
  type J,
  type Ledger,
} from "./ledger-records.harness.js";
import {
  LIST,
  bot,
  guestGroup,
  guestIn,
  jobs,
  linkTicket,
  pc,
  requestDraft,
  rulesOf,
  setDispatch,
  setShares,
  setting,
  ticketCount,
  ticketRow,
  unlinkTicket,
  unplug,
} from "./ledger-records-ai.harness.js";

setupLedgerRecords();

const itemsOf = async (r: Response): Promise<J[]> => rowOf(await json(r))["items"] as J[];
const ticketsOf = async (who: Parameters<typeof getRecord>[0], id: string): Promise<J[]> =>
  rowOf(await json(await getRecord(who, id)))["tickets"] as J[];
/** その台帳の「受注」に配るものを n 個決め、別の 1 件を受注へ動かしてチケットを n 個作る。返すのはチケットの id */
async function madeTickets(l: Ledger, n: number): Promise<string[]> {
  const set = await setDispatch(W.admin, l.stage.won, {
    items: Array.from({ length: n }, (_, i) => ({ title: `配るもの ${i + 1}`, assignee_id: W.mate.id })),
  });
  if (set.status !== 200) throw new Error(`配るものを決められなかった（${set.status}）`);
  const ids = (await itemsOf(set)).map((x) => String(x["id"]));
  const src = await seedRecord(l, { title: "チケットの元の件", stage: "offer" });
  const moved = await moveRecord(W.admin, src, { version: 1, stage_id: l.stage.won, dispatch_ids: ids });
  if (moved.status !== 200) throw new Error(`動かせなかった（${moved.status}）`);
  return ((await json(moved))["meta"] as { dispatched: J[] }).dispatched.map((t) => String(t["id"]));
}

describe("K-2019 1 件にチケットを付ける・外す（linkLedgerRecordTicket・unlinkLedgerRecordTicket・本物の DB）", () => {
  it("K2019-API-050 付ける：child と related で付けると 201・1 件の tickets に 2 行（鍵 9 つ）・log に link の行・証跡 { ticket_id, kind }", async () => {
    const l = await freshLedger("付ける");
    const [t1, t2] = await madeTickets(l, 2);
    const id = await seedRecord(l, { title: "みなと食品" });
    const a = await linkTicket(W.manager, id, { ticket_id: t1, kind: "child" });
    expect(a.status).toBe(201);
    expect((await linkTicket(W.manager, id, { ticket_id: t2, kind: "related" })).status).toBe(201);
    const rows = await ticketsOf(W.manager, id);
    expect(rows.map((x) => [x["ticket_id"], x["kind"]])).toEqual([
      [t1, "child"],
      [t2, "related"],
    ]);
    for (const x of rows)
      expect(Object.keys(x).sort()).toEqual(["assignee_name", "color_key", "done", "kind", "number", "stage", "ticket_id", "title", "waiting"]);
    expect(rows[0]).toMatchObject({ title: "配るもの 1", assignee_name: "田中 美咲", done: false });
    const log = rowOf(await json(await getRecord(W.manager, id)))["log"] as J[];
    expect(log.filter((x) => x["kind"] === "link")).toHaveLength(2);
    expect((await audits("ledger_records.link", id)).map((x) => x.payload)).toEqual(
      expect.arrayContaining([
        { ticket_id: t1, kind: "child" },
        { ticket_id: t2, kind: "related" },
      ]),
    );
  });

  it("K2019-API-051 付ける入力：無いチケット・別の会社のチケット・見ている人に見えないチケットは 422 E-REC-040（欄 ticket_id）／同じチケットをもう一度は 409 E-REC-041／kind が知らない値・ticket_id が uuid でなければ 422。行は増えない", async () => {
    const l = await freshLedger("付ける入力");
    const [t1] = await madeTickets(l, 1);
    const [far] = await madeTickets(W.bills, 1); // 経理（g2）のチケット。g1 のマネージャーには見えない
    const id = await seedRecord(l, { title: "件" });
    for (const ticket of [randomUUID(), far]) {
      const r = await linkTicket(W.manager, id, { ticket_id: ticket, kind: "child" });
      expect(r.status).toBe(422);
      expect(await codeOf(r)).toBe(REC_NO_TICKET);
      expect(fieldsOf(await json(r))).toEqual(["ticket_id"]);
    }
    for (const body of [{ ticket_id: t1, kind: "parent" }, { ticket_id: "x", kind: "child" }, { ticket_id: t1 }, { ticket_id: t1, kind: "child", extra: 1 }])
      expect((await linkTicket(W.manager, id, body)).status).toBe(422);
    expect((await linkTicket(W.manager, id, { ticket_id: t1, kind: "child" })).status).toBe(201);
    const twice = await linkTicket(W.manager, id, { ticket_id: t1, kind: "related" });
    expect(twice.status).toBe(409);
    expect(await codeOf(twice)).toBe(REC_LINKED);
    expect(await num("select count(*) as n from ledger_record_tickets where record_id = $1", [id])).toBe(1);
  });

  it("K2019-API-052 外す：付けたチケットを外すと 200 で tickets から消え証跡 unlink／付いていないチケットは 404／チケットを消した後は tickets に出ない", async () => {
    const l = await freshLedger("外す");
    const [t1, t2] = await madeTickets(l, 2);
    const id = await seedRecord(l, { title: "件" });
    for (const t of [t1, t2]) expect((await linkTicket(W.manager, id, { ticket_id: t, kind: "child" })).status).toBe(201);
    const r = await unlinkTicket(W.manager, id, t1!);
    expect(r.status).toBe(200);
    expect((rowOf(await json(r))["tickets"] as J[]).map((x) => x["ticket_id"])).toEqual([t2]);
    expect((await audits("ledger_records.unlink", id))[0]!.payload).toEqual({ ticket_id: t1, kind: "child" });
    const none = await unlinkTicket(W.manager, id, t1!);
    expect(none.status).toBe(404);
    expect(Object.keys(await json(none)).sort()).toEqual(BARE);
    expect((await unlinkTicket(W.manager, id, "x")).status).toBe(422);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [t2]);
    expect(await ticketsOf(W.manager, id)).toEqual([]);
  });

  it("K2019-API-053 付けられる人：担当のメンバーは付ける・外すができる／担当でないメンバー・閲覧のみ・別の会社は 404／チケットのグループが見えない人の tickets にはそのチケットだけ出ない", async () => {
    const l = await freshLedger("付ける人");
    const [t1, t2] = await madeTickets(l, 2);
    const id = await seedRecord(l, { title: "田中の件", owner: W.mate });
    expect((await linkTicket(W.mate, id, { ticket_id: t1, kind: "child" })).status).toBe(201);
    expect((await unlinkTicket(W.mate, id, t1!)).status).toBe(200);
    for (const who of [W.mate2, W.viewer, W.outsider]) {
      expect((await linkTicket(who, id, { ticket_id: t1, kind: "child" })).status).toBe(404);
      expect((await unlinkTicket(who, id, t1!)).status).toBe(404);
    }
    expect((await linkTicket(null, id, { ticket_id: t1, kind: "child" })).status).toBe(401);
    // 管理者が、経理（g2）へ移したチケットと g1 のチケットを付ける。g1 のマネージャーには g2 のチケットが出ない
    await f.admin.query("update tickets set scope_id = $2 where id = $1", [t2, W.g2]);
    for (const t of [t1, t2]) expect((await linkTicket(W.admin, id, { ticket_id: t, kind: "related" })).status).toBe(201);
    expect((await ticketsOf(W.admin, id)).map((x) => x["ticket_id"]).sort()).toEqual([t1, t2].sort());
    expect((await ticketsOf(W.manager, id)).map((x) => x["ticket_id"])).toEqual([t1]);
  });
});

describe("K-2019 1 件を取引先のグループに渡す（setLedgerRecordShares）と、渡された人が見た形", () => {
  it("K2019-API-054 渡す：項目 2 つつきで渡すと 200・1 件の shares に { guest_group_id, name, field_ids }・証跡 { groups }／空で渡すと shares は [] で、行は deleted_at が入って残る", async () => {
    const l = await freshLedger("渡す");
    const g = await guestGroup("みなと食品");
    const id = await seedRecord(l, { title: "みなと食品", data: { customer: "山田様", proposed: "2026-09-03" } });
    const r = await setShares(W.manager, id, { shares: [{ guest_group_id: g, field_ids: [l.field.customer, l.field.proposed] }] });
    expect(r.status).toBe(200);
    const shares = rowOf(await json(r))["shares"] as J[];
    expect(shares).toHaveLength(1);
    expect(shares[0]).toMatchObject({ guest_group_id: g, field_ids: [l.field.customer, l.field.proposed] });
    expect(String(shares[0]!["name"])).toContain("みなと食品");
    expect((await audits("ledger_records.share", id))[0]!.payload).toEqual({ groups: [g] });
    // 担当のメンバーには shares は null（渡す先は扱える人だけが見る）
    await patchRecord(W.manager, id, { version: 1, owner_id: W.mate.id });
    expect(rowOf(await json(await getRecord(W.mate, id)))["shares"]).toBeNull();
    const off = await setShares(W.manager, id, { shares: [] });
    expect(off.status).toBe(200);
    expect(rowOf(await json(off))["shares"]).toEqual([]);
    expect(await num("select count(*) as n from ledger_record_guest_shares where record_id = $1 and deleted_at is not null", [id])).toBe(1);
  });

  it("K2019-API-055 渡す守り：無い・消した・別の会社のグループは 422 E-REC-050（欄 shares.0.guest_group_id）／別の台帳の項目・列に結ぶ項目は 422 E-REC-003（欄 shares.0.field_ids）／同じグループを 2 回は 422／メンバー（担当）は 403・見えない人は 404。渡す先は変わらない", async () => {
    const l = await freshLedger("渡す守り");
    const g = await guestGroup("取引先");
    const dead = await guestGroup("消したグループ");
    await f.admin.query("update guest_groups set deleted_at = now() where id = $1", [dead]);
    const far = await guestGroup("別の会社のグループ", W.tenantB, W.dealsB.scope);
    const id = await seedRecord(l, { title: "件", owner: W.mate });
    for (const group of [randomUUID(), dead, far]) {
      const r = await setShares(W.manager, id, { shares: [{ guest_group_id: group, field_ids: [] }] });
      expect(r.status).toBe(422);
      expect(await codeOf(r)).toBe(REC_NO_GROUP);
      expect(fieldsOf(await json(r))).toEqual(["shares.0.guest_group_id"]);
    }
    for (const field of [W.bills.field.customer, l.field.amount, l.field.owner, randomUUID()]) {
      const r = await setShares(W.manager, id, { shares: [{ guest_group_id: g, field_ids: [field] }] });
      expect(r.status).toBe(422);
      expect(await codeOf(r)).toBe(REC_DATA_KEY);
      expect(fieldsOf(await json(r))).toEqual(["shares.0.field_ids"]);
    }
    const twice = { guest_group_id: g, field_ids: [] };
    for (const body of [{ shares: [twice, twice] }, { shares: "x" }, {}, { shares: [], extra: 1 }])
      expect((await setShares(W.manager, id, body)).status).toBe(422);
    expect((await setShares(W.mate, id, { shares: [twice] })).status).toBe(403);
    for (const who of [W.mate2, W.other, W.outsider]) expect((await setShares(who, id, { shares: [twice] })).status).toBe(404);
    expect(await num("select count(*) as n from ledger_record_guest_shares where record_id = $1", [id])).toBe(0);
  });

  it("K2019-API-056 渡された人：一覧は渡された件だけ・meta は shared true。金額と担当は null・data は渡された項目だけ・直せない。1 件は read_only true で、本文・動き・チケット・案・渡す先・次の段階は出ない", async () => {
    const l = await freshLedger("渡された人");
    const g = await guestGroup("みなと食品");
    const guest = await guestIn(g, "山田 太郎");
    const id = await seedRecord(l, {
      title: "みなと食品 画像編集サービス",
      stage: "offer",
      owner: W.mate,
      amount: 3_300_000,
      body: "社内の経緯",
      data: { customer: "山田様", chance: 70, proposed: "2026-09-03" },
    });
    await seedRecord(l, { title: "渡していない件", amount: 100 });
    expect((await setShares(W.manager, id, { shares: [{ guest_group_id: g, field_ids: [l.field.proposed] }] })).status).toBe(200);
    const r = await listOf(guest, l);
    expect(r.status).toBe(200);
    const j = await json(r);
    expect(metaOf(j)).toMatchObject({ count: 1, shared: true, wide: false, can_add: false, amount_total: 0, summary: [], advice: null });
    const rows = rowsOf(j);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, title: "みなと食品 画像編集サービス", stage_id: l.stage.offer, amount: null, owner: null, can_edit: false, mine: false });
    expect(rows[0]!["data"]).toEqual({ [l.field.proposed]: "2026-09-03" });
    const d = rowOf(await json(await getRecord(guest, id)));
    expect(d).toMatchObject({ read_only: true, body: "", log: [], tickets: [], advice: null, shares: null, next: null, can_edit: false, can_delete: false, amount: null, owner: null });
    expect(JSON.stringify(d)).not.toContain("社内の経緯");
    expect(JSON.stringify(d)).not.toContain("山田様");
  });

  it("K2019-API-057 渡された人の守り：渡されていない件は 404・書く口はどれも通らず行は変わらない／渡すのを外した後は 404／別のグループの取引先の人は 0 件と 404", async () => {
    const l = await freshLedger("渡された人の守り");
    const g = await guestGroup("みなと食品");
    const g2 = await guestGroup("あおば商店");
    const guest = await guestIn(g, "山田 太郎");
    const stranger = await guestIn(g2, "青木 次郎");
    const id = await seedRecord(l, { title: "渡した件", stage: "offer" });
    const hidden = await seedRecord(l, { title: "渡していない件" });
    expect((await setShares(W.manager, id, { shares: [{ guest_group_id: g, field_ids: [] }] })).status).toBe(200);
    expect((await getRecord(guest, hidden)).status).toBe(404);
    const tries = [
      await createRecord(guest, { ledger_id: l.id, title: "足す" }),
      await patchRecord(guest, id, { version: 1, title: "直す" }),
      await moveRecord(guest, id, { version: 1, stage_id: l.stage.won }),
      await deleteRecord(guest, id),
      await importRecords(guest, { ledger_id: l.id, rows: [{ title: "取り込む" }] }),
      await linkTicket(guest, id, { ticket_id: randomUUID(), kind: "child" }),
      await setShares(guest, id, { shares: [] }),
    ];
    for (const r of tries) expect([403, 404]).toContain(r.status);
    expect(await dbRow(id)).toMatchObject({ title: "渡した件", version: 1, deleted: false, stage_id: l.stage.offer });
    expect(await num("select count(*) as n from ledger_records where definition_id = $1", [l.id])).toBe(2);
    expect(rowsOf(await json(await listOf(stranger, l)))).toHaveLength(0);
    expect((await getRecord(stranger, id)).status).toBe(404);
    expect((await setShares(W.manager, id, { shares: [] })).status).toBe(200);
    expect(rowsOf(await json(await listOf(guest, l)))).toHaveLength(0);
    expect((await getRecord(guest, id)).status).toBe(404);
  });
});

describe("K-2019 段階ごとの配るもの（setLedgerStageDispatch）と、動かす時に配る（moveLedgerRecordStage の dispatch_ids）", () => {
  it("K2019-API-058 配るものを決める：2 つ決めると 200（id が振られる・assignee は { id, name, kind }）・rules のほかの鍵は残る・「提案」の 1 件の next.dispatch に出る／1 つに決め直すと前からの id は変わらない・証跡 { count }", async () => {
    const l = await freshLedger("配るもの");
    const ai = await bot("ai_employee", "経理のAI社員");
    await f.admin.query("update ledger_stages set rules = '{\"keep\": 1}'::jsonb where id = $1", [l.stage.won]);
    const r = await setDispatch(W.manager, l.stage.won, {
      items: [
        { title: "着手金の請求書", note: "確認の後、承認待ちへ", assignee_id: ai },
        { title: "キックオフの日程の候補メール", assignee_id: W.mate.id },
      ],
    });
    expect(r.status).toBe(200);
    const items = await itemsOf(r);
    expect(rowOf(await json(r))["stage_id"]).toBe(l.stage.won);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: "着手金の請求書", note: "確認の後、承認待ちへ", assignee: { id: ai, name: "経理のAI社員", kind: "ai" } });
    expect(items[1]).toMatchObject({ title: "キックオフの日程の候補メール", note: "", assignee: { id: W.mate.id, kind: "human" } });
    for (const x of items) expect(String(x["id"])).toMatch(/^[0-9a-f-]{36}$/);
    expect(await rulesOf(l.stage.won)).toMatchObject({ keep: 1 });
    const id = await seedRecord(l, { title: "件", stage: "offer" });
    const next = rowOf(await json(await getRecord(W.manager, id)))["next"] as J;
    expect(next).toMatchObject({ stage_id: l.stage.won, name: "受注" });
    expect((next["dispatch"] as J[]).map((x) => x["id"])).toEqual(items.map((x) => x["id"]));
    const again = await setDispatch(W.manager, l.stage.won, { items: [{ id: items[1]!["id"], title: "キックオフの日程", assignee_id: W.mate.id }] });
    expect(again.status).toBe(200);
    expect((await itemsOf(again)).map((x) => [x["id"], x["title"]])).toEqual([[items[1]!["id"], "キックオフの日程"]]);
    expect((await audits("ledger_stages.dispatch", l.stage.won)).map((x) => x.payload)).toEqual(expect.arrayContaining([{ count: 2 }, { count: 1 }]));
  });

  it("K2019-API-059 配るものの守り：title が空・201 字は 422／担当が分身・別の会社の人・消えた人は 422 E-REC-005（欄 items.0.assignee_id）／無い段階・消した段階は 404／台帳の形を変えられない人は 403。rules は変わらない", async () => {
    const l = await freshLedger("配るものの守り");
    const clone = await bot("clone", "佐藤のAI");
    const gone = await bot("ai_employee", "消えたAI社員");
    await f.admin.query("update members set deleted_at = now() where id = $1", [gone]);
    const ok = { title: "題", assignee_id: W.mate.id };
    for (const item of [{ ...ok, title: " " }, { ...ok, title: "あ".repeat(201) }, { title: "題" }, { ...ok, extra: 1 }])
      expect((await setDispatch(W.manager, l.stage.won, { items: [item] })).status).toBe(422);
    for (const who of [clone, W.outsider.id, gone]) {
      const r = await setDispatch(W.manager, l.stage.won, { items: [{ ...ok, assignee_id: who }] });
      expect(r.status).toBe(422);
      expect(await codeOf(r)).toBe(REC_OWNER);
      expect(fieldsOf(await json(r))).toEqual(["items.0.assignee_id"]);
    }
    expect((await setDispatch(W.manager, randomUUID(), { items: [ok] })).status).toBe(404);
    await f.admin.query("update ledger_stages set deleted_at = now() where id = $1", [l.stage.lost]);
    expect((await setDispatch(W.manager, l.stage.lost, { items: [ok] })).status).toBe(404);
    for (const who of [W.editor, W.mate]) expect((await setDispatch(who, l.stage.won, { items: [ok] })).status).toBe(403);
    for (const who of [W.other, W.outsider]) expect((await setDispatch(who, l.stage.won, { items: [ok] })).status).toBe(404);
    expect((await rulesOf(l.stage.won))["dispatch"] ?? []).toEqual([]);
  });

  it("K2019-API-060 動かして配る：配るもの 2 つの段階へ 1 つの id だけを渡して動かすと、チケットが 1 つ出来て（題・担当・グループ）1 件の子チケットに付き、meta.dispatched・証跡・log に出る", async () => {
    const l = await freshLedger("動かして配る");
    const set = await setDispatch(W.admin, l.stage.won, {
      items: [
        { title: "着手金の請求書", assignee_id: W.mate.id },
        { title: "キックオフの日程", assignee_id: W.mate2.id },
      ],
    });
    const [keep] = (await itemsOf(set)).map((x) => String(x["id"]));
    const id = await seedRecord(l, { title: "みなと食品", stage: "offer", owner: W.mate });
    const before = await ticketCount();
    const r = await moveRecord(W.mate, id, { version: 1, stage_id: l.stage.won, dispatch_ids: [keep] });
    expect(r.status).toBe(200);
    const j = await json(r);
    const dispatched = (j["meta"] as { dispatched: J[] }).dispatched;
    expect(dispatched).toHaveLength(1);
    expect(Object.keys(dispatched[0]!).sort()).toEqual(["id", "number", "title"]);
    expect(dispatched[0]).toMatchObject({ title: "着手金の請求書" });
    expect(await ticketCount()).toBe(before + 1);
    const ticket = String(dispatched[0]!["id"]);
    expect(await ticketRow(ticket)).toMatchObject({ title: "着手金の請求書", assignee: W.mate.id, scope: l.scope });
    expect(rowOf(j)["tickets"]).toEqual([expect.objectContaining({ ticket_id: ticket, kind: "child" })]);
    expect((await audits("ledger_records.stage", id))[0]!.payload).toEqual({ from: l.stage.offer, to: l.stage.won, dispatched: [ticket] });
    expect((rowOf(j)["log"] as J[]).some((x) => x["kind"] === "dispatch" && x["note"] === "着手金の請求書")).toBe(true);
  });

  it("K2019-API-061 配るものの誤りと失敗：動かす先の段階に無い id は 422 E-REC-051（欄 dispatch_ids）・uuid でない字は 422／チケットを作る所で落ちると 503 E-PAGE-003。段階・version・チケットは前のまま", async () => {
    const l = await freshLedger("配るものの失敗");
    const set = await setDispatch(W.admin, l.stage.won, { items: [{ title: "着手金の請求書", assignee_id: W.mate.id }] });
    const [keep] = (await itemsOf(set)).map((x) => String(x["id"]));
    const id = await seedRecord(l, { title: "件", stage: "offer" });
    const before = await ticketCount();
    const no = await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.won, dispatch_ids: [randomUUID()] });
    expect(no.status).toBe(422);
    expect(await codeOf(no)).toBe(REC_NO_DISPATCH);
    expect(fieldsOf(await json(no))).toEqual(["dispatch_ids"]);
    // 別の段階（商談）へ動かす時に、受注の配るものの id は使えない
    expect(await codeOf(await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.talk, dispatch_ids: [keep] }))).toBe(REC_NO_DISPATCH);
    expect((await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.won, dispatch_ids: ["x"] })).status).toBe(422);
    const name = `k2019_tk_${Math.random().toString(36).slice(2, 9)}`;
    await f.admin.query(
      "create or replace function public.k2019_ticket_break() returns trigger language plpgsql as $$ begin raise exception 'k2019 試験が起こした失敗'; end $$",
    );
    await f.admin.query(
      `create trigger ${name} before insert on tickets for each row when (new.tenant_id = '${W.tenantId}'::uuid) execute function public.k2019_ticket_break()`,
    );
    try {
      const r = await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.won, dispatch_ids: [keep] });
      expect(r.status).toBe(503);
      expect(await codeOf(r)).toBe("E-PAGE-003");
    } finally {
      await f.admin.query(`drop trigger if exists ${name} on tickets`);
    }
    expect(await dbRow(id)).toMatchObject({ stage_id: l.stage.offer, version: 1 });
    expect(await ticketCount()).toBe(before);
  });
});

describe("K-2019 回数の上限と設定の値", () => {
  it("K2019-API-062 回数の上限：requestLedgerImportDraft を 1 分の上限を超えて呼ぶと、次の呼びは 429 と retry_after_sec で、仕事は増えない", async () => {
    const l = await freshLedger("回数");
    await pc(W.admin);
    f.limits["requestLedgerImportDraft"] = 1;
    try {
      expect((await requestDraft(W.admin, { ledger_id: l.id, ...LIST })).status).toBe(201);
      const before = await jobs();
      const r = await requestDraft(W.admin, { ledger_id: l.id, ...LIST });
      expect(r.status).toBe(429);
      expect(Number((await json(r))["retry_after_sec"])).toBeGreaterThan(0);
      expect(await jobs()).toBe(before);
    } finally {
      delete f.limits["requestLedgerImportDraft"];
      await unplug(W.admin);
    }
  });

  it("K2019-API-063 設定の値：止まっていると数える日数・一覧の上限・取り込みの上限をK-2018 の表 ledger_limits の会社の行で 3・2・2 にすると、3 日で stuck_days が出て、一覧は 2 件で切れ、3 行の取り込みは 422 で、meta の 3 つの値も変わる", async () => {
    const l = await freshLedger("設定");
    for (const d of [5, 3, 2]) await seedRecord(l, { title: `${d} 日の件`, daysInStage: d, minutesAgo: d });
    const undo = [await setting("record_stuck_days", 3), await setting("record_list_max", 2), await setting("record_import_max", 2)];
    try {
      const j = await json(await listOf(W.admin, l));
      expect(metaOf(j)).toMatchObject({ stuck_after_days: 3, limit: 2, import_max: 2, count: 2, truncated: true });
      expect(rowsOf(j).map((x) => [x["title"], x["stuck_days"]])).toEqual([
        ["2 日の件", null],
        ["3 日の件", 3],
      ]);
      const over = await importRecords(W.admin, { ledger_id: l.id, rows: [{ title: "a" }, { title: "b" }, { title: "c" }] });
      expect(over.status).toBe(422);
      expect((await importRecords(W.admin, { ledger_id: l.id, rows: [{ title: "a" }, { title: "b" }] })).status).toBe(201);
    } finally {
      for (const u of undo) await u();
    }
    expect(metaOf(await json(await listOf(W.admin, l)))).toMatchObject({ stuck_after_days: 7, limit: 500, import_max: 500 });
  });

  it("K2019-API-064 要約：台帳の形の summary に 3 つ（金額の合計・「提案」の件の数・提案日が今月の件の数）を置くと、meta.summary に同じ順で値が入る（金額の無い件は 0・消した件は数えない）。summary が空の台帳は []", async () => {
    const l = await freshLedger("要約");
    expect(metaOf(await json(await listOf(W.admin, l)))["summary"]).toEqual([]);
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    await seedRecord(l, { title: "提案の件", stage: "offer", amount: 100, data: { proposed: today } });
    await seedRecord(l, { title: "受注の件", stage: "won", amount: 200, data: { proposed: "2020-01-05" } });
    await seedRecord(l, { title: "金額の無い件", stage: "lead" });
    await seedRecord(l, { title: "消した件", stage: "offer", amount: 999, data: { proposed: today }, deleted: true });
    const parts = [
      { label: "見込みの合計", calc: "sum", field_id: l.field.amount, stage_ids: [], month_field_id: null },
      { label: "提案中", calc: "count", field_id: null, stage_ids: [l.stage.offer], month_field_id: null },
      { label: "今月の提案", calc: "count", field_id: null, stage_ids: [], month_field_id: l.field.proposed },
    ];
    await f.admin.query("update ledger_definitions set summary = $2::jsonb where id = $1", [l.id, JSON.stringify(parts)]);
    expect(metaOf(await json(await listOf(W.admin, l)))["summary"]).toEqual([
      { label: "見込みの合計", value: 300, unit: "円" },
      { label: "提案中", value: 1, unit: "件" },
      { label: "今月の提案", value: 1, unit: "件" },
    ]);
  });
});
