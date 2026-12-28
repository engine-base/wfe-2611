// K-2019「台帳の 1 件を読む」の単体の試験（口・本物の DB）。名前の頭の行 ID（K2019-API-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
// 口：GET /api/v1/records?ledger_id=<uuid>（listLedgerRecords）／GET /api/v1/records/:id（getLedgerRecord）。
//   一覧の答え：{ data: 1 件[]（新しい順・鍵 16）, meta（鍵 13：count・limit・truncated・amount_total・can_add・wide・shared・stuck_after_days・import_max・summary・advice・advice_state・ledger_counts） }。
//   1 件の答え：{ data: 一覧の 16 鍵 ＋ body・can_delete・log }。
//   見える範囲：台帳のグループを扱える人（管理者・そのグループのマネージャー・ledger_records の edit の権限）は全部、
//     メンバーは自分が担当の件だけ、閲覧のみ・依頼する人は 0 件（1 件は 404）、台帳のグループが見えない人・別の会社は 404。
// 土台 ledger-records.harness.ts。口の振る舞いは apps/api/src/hooks/ledger-records.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BARE,
  DETAIL_KEYS,
  IMPORT_MAX,
  LIST_MAX,
  META_KEYS,
  STUCK_DAYS,
  LOG_KEYS,
  ROW_KEYS,
  W,
  asMember,
  codeOf,
  f,
  fieldsOf,
  freshLedger,
  freshMember,
  getRecord,
  json,
  listOf,
  listRecords,
  logsOf,
  metaOf,
  moveRecord,
  patchRecord,
  createRecord,
  rowOf,
  rowsOf,
  seedRecord,
  setupLedgerRecords,
} from "./ledger-records.harness.js";

setupLedgerRecords();

const titles = async (r: Response) => rowsOf(await json(r)).map((x) => String(x["title"]));

describe("K-2019 台帳の一覧を読む（listLedgerRecords・本物の DB）", () => {
  it("K2019-API-001 一覧の形と並び：鍵 16 ちょうど・表の列は出ない・新しい順・番号は「台帳の名前-3 桁」・meta は鍵 13 ちょうど（件数・金額の合計・設定の値）", async () => {
    const l = await freshLedger("形");
    const name = (await f.admin.query<{ n: string }>("select name as n from ledger_definitions where id = $1", [l.id]))
      .rows[0]!.n;
    const a = await seedRecord(l, { title: "古い件", amount: 3_300_000, owner: W.mate, minutesAgo: 30 });
    await seedRecord(l, { title: "中の件", amount: 1_826_000, minutesAgo: 20, data: { customer: "あおば商店" } });
    await seedRecord(l, { title: "新しい件", minutesAgo: 10 });
    const r = await listOf(W.admin, l);
    expect(r.status).toBe(200);
    const j = await json(r);
    const rows = rowsOf(j);
    expect(rows.map((x) => x["title"])).toEqual(["新しい件", "中の件", "古い件"]);
    for (const row of rows) expect(Object.keys(row).sort()).toEqual([...ROW_KEYS]);
    const text = JSON.stringify(rows);
    for (const k of ["tenant_id", "scope_id", "created_by", "deleted_at", "seq_no", "assignee_id"])
      expect(text).not.toContain(`"${k}"`);
    const old = rows[2]!;
    expect(old["id"]).toBe(a);
    expect(old["ledger_id"]).toBe(l.id);
    expect(old["number"]).toBe(`${name}-001`);
    expect(rows[0]!["number"]).toBe(`${name}-003`);
    expect(old["amount"]).toBe(3_300_000);
    expect(rows[0]!["amount"]).toBeNull();
    expect(old["owner"]).toEqual({ id: W.mate.id, name: "田中 美咲" });
    expect(rows[0]!["owner"]).toBeNull();
    expect(old["stage_id"]).toBe(l.stage.lead);
    expect(old["version"]).toBe(1);
    expect(old["mine"]).toBe(false);
    expect(old["can_edit"]).toBe(true);
    expect(rows[1]!["data"]).toEqual({ [l.field.customer]: "あおば商店" });
    expect(Object.keys(metaOf(j)).sort()).toEqual(META_KEYS);
    expect(metaOf(j)).toMatchObject({
      count: 3,
      limit: LIST_MAX,
      truncated: false,
      amount_total: 5_126_000,
      can_add: true,
      wide: true,
      shared: false,
      stuck_after_days: STUCK_DAYS,
      import_max: IMPORT_MAX,
      summary: [],
      advice: null,
      advice_state: "none",
    });
    expect((metaOf(j)["ledger_counts"] as Record<string, number>)[l.id]).toBe(3);
  });

  it("K2019-API-002 見える範囲：管理者・マネージャー・権限のある人は全部／メンバーは自分の担当だけ／閲覧のみ・依頼する人は 0 件／グループが見えない人・別の会社は 404", async () => {
    const l = await freshLedger("範囲");
    await seedRecord(l, { title: "田中の件", owner: W.mate, amount: 100, minutesAgo: 3 });
    await seedRecord(l, { title: "山田の件", owner: W.mate2, amount: 200, minutesAgo: 2 });
    await seedRecord(l, { title: "担当なしの件", minutesAgo: 1 });
    const all = ["担当なしの件", "山田の件", "田中の件"];
    for (const who of [W.admin, W.manager, W.editor]) {
      const r = await listOf(who, l);
      expect(await titles(r)).toEqual(all);
      expect(metaOf(await json(r))).toMatchObject({ count: 3, can_add: true, wide: true, amount_total: 300 });
    }
    // メンバー：自分の担当だけ・足せない・金額の合計も自分に見える件だけ
    const mine = await listOf(W.mate, l);
    expect(mine.status).toBe(200);
    expect(await titles(mine)).toEqual(["田中の件"]);
    expect(metaOf(await json(mine))).toMatchObject({ count: 1, can_add: false, wide: false, amount_total: 100 });
    expect(rowsOf(await json(mine))[0]).toMatchObject({ mine: true, can_edit: true });
    // 閲覧のみ・依頼する人：台帳は在るが 0 件（共有の仕組みはまだ無い）
    for (const who of [W.viewer, W.guest]) {
      const r = await listOf(who, l);
      expect(r.status).toBe(200);
      expect(rowsOf(await json(r))).toEqual([]);
      expect(metaOf(await json(r))).toMatchObject({ count: 0, can_add: false, wide: false, amount_total: 0 });
    }
    // 台帳のグループが見えない人（経理の席）・別の会社：在るかを漏らさない 404
    for (const who of [W.other, W.outsider]) {
      const r = await listOf(who, l);
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await listOf(null, l)).status).toBe(401);
  });

  it("K2019-API-003 問い合わせの確かめ：ledger_id が無い・uuid でない・知らない名前は 422（欄つき）。無い台帳・消した台帳は 404", async () => {
    const none = await listRecords(W.admin, "");
    expect(none.status).toBe(422);
    expect(fieldsOf(await json(none))).toContain("ledger_id");
    const bad = await listRecords(W.admin, "?ledger_id=abc");
    expect(bad.status).toBe(422);
    expect(fieldsOf(await json(bad))).toContain("ledger_id");
    const unknown = await listRecords(W.admin, `?ledger_id=${W.deals.id}&stage=won`);
    expect(unknown.status).toBe(422);
    expect(fieldsOf(await json(unknown))).toContain("stage");
    expect((await listRecords(W.admin, `?ledger_id=${randomUUID()}`)).status).toBe(404);
    const gone = await freshLedger("消した台帳");
    await f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [gone.id]);
    expect((await listOf(W.admin, gone)).status).toBe(404);
  });

  it("K2019-API-004 止まっている日数：段階に入って 7 日ちょうどは 7・6 日は null・30 日は 30。終わりの段（受注・失注）は何日でも null", async () => {
    const l = await freshLedger("止まる");
    await seedRecord(l, { title: "6 日", stage: "offer", daysInStage: 6 });
    await seedRecord(l, { title: "7 日", stage: "offer", daysInStage: 7 });
    await seedRecord(l, { title: "30 日", stage: "lead", daysInStage: 30 });
    await seedRecord(l, { title: "受注して 40 日", stage: "won", daysInStage: 40 });
    await seedRecord(l, { title: "失注して 40 日", stage: "lost", daysInStage: 40 });
    const days = Object.fromEntries(rowsOf(await json(await listOf(W.admin, l))).map((x) => [x["title"], x["stuck_days"]]));
    expect(days).toEqual({ "6 日": null, "7 日": 7, "30 日": 30, "受注して 40 日": null, "失注して 40 日": null });
  });

  it("K2019-API-005 上限と消した件：消した件は出ない。501 件あれば新しい 500 件で切り、meta.truncated が true・count は 500", async () => {
    const l = await freshLedger("上限");
    await seedRecord(l, { title: "消した件", deleted: true });
    await seedRecord(l, { title: "一番古い件", minutesAgo: 9_000 });
    await f.admin.query(
      `insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, title, seq_no, created_at)
       select $1, $2, $3, $4, '件 ' || g, g + 2, now() - make_interval(mins => g) from generate_series(1, $5::int) g`,
      [W.tenantId, l.scope, l.id, l.stage.lead, LIST_MAX],
    );
    const j = await json(await listOf(W.admin, l));
    const rows = rowsOf(j);
    expect(rows).toHaveLength(LIST_MAX);
    expect(rows.map((x) => x["title"])).not.toContain("消した件");
    expect(rows.map((x) => x["title"])).not.toContain("一番古い件");
    expect(rows[0]!["title"]).toBe("件 1");
    expect(metaOf(j)).toMatchObject({ count: LIST_MAX, limit: LIST_MAX, truncated: true });
  });
});

describe("K-2019 台帳の 1 件を読む（getLedgerRecord・本物の DB）", () => {
  it("K2019-API-006 1 件の形：鍵 24 ちょうど・本文・消せるか・この件の動き（足した → 直した → 段階を動かした の古い順・人の名前と段階の id）", async () => {
    const l = await freshLedger("中身");
    const made = await createRecord(W.manager, { ledger_id: l.id, title: "みなと食品 画像編集サービス", body: "経緯の文" });
    expect(made.status).toBe(201);
    const id = String(rowOf(await json(made))["id"]);
    expect((await patchRecord(W.manager, id, { version: 1, amount: 3_300_000 })).status).toBe(200);
    expect((await moveRecord(W.admin, id, { version: 2, stage_id: l.stage.offer })).status).toBe(200);
    const r = await getRecord(W.manager, id);
    expect(r.status).toBe(200);
    const d = rowOf(await json(r));
    expect(Object.keys(d).sort()).toEqual(DETAIL_KEYS);
    expect(d).toMatchObject({
      id,
      title: "みなと食品 画像編集サービス",
      body: "経緯の文",
      amount: 3_300_000,
      stage_id: l.stage.offer,
      version: 3,
      can_edit: true,
      can_delete: true,
      stuck_days: null,
    });
    const log = d["log"] as Record<string, unknown>[];
    for (const row of log) expect(Object.keys(row).sort()).toEqual(LOG_KEYS);
    expect(log.map((x) => [x["kind"], x["actor_name"], x["from_stage_id"], x["to_stage_id"]])).toEqual([
      ["create", "佐藤 花子", null, null],
      ["update", "佐藤 花子", null, null],
      ["stage", "高本 聖斗", l.stage.lead, l.stage.offer],
    ]);
    for (const row of log) expect(Number.isNaN(Date.parse(String(row["at"])))).toBe(false);
  });

  it("K2019-API-007 1 件の断り：担当のメンバーは読める（消せない）。担当でないメンバー・閲覧のみ・依頼する人・グループが見えない人・別の会社・無い・消した件は 404（体は error と code だけ）。ログインなしは 401。:id が uuid でなければ 422", async () => {
    const l = await freshLedger("断り");
    const id = await seedRecord(l, { title: "田中の件", owner: W.mate });
    const own = await getRecord(W.mate, id);
    expect(own.status).toBe(200);
    expect(rowOf(await json(own))).toMatchObject({ mine: true, can_edit: true, can_delete: false });
    for (const who of [W.mate2, W.viewer, W.guest, W.other, W.outsider]) {
      const r = await getRecord(who, id);
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await getRecord(W.admin, randomUUID())).status).toBe(404);
    const gone = await seedRecord(l, { title: "消した件", deleted: true });
    expect((await getRecord(W.admin, gone)).status).toBe(404);
    expect((await getRecord(null, id)).status).toBe(401);
    expect((await getRecord(W.admin, "abc")).status).toBe(422);
  });

  it("K2019-API-026 守り：行の守りの中で別の会社の人が表を直に読んでも 0 行。DB の関数を直に呼んでも見えない人には not_found。読む口はログに名前と金額を出さない", async () => {
    const l = await freshLedger("守り");
    const id = await seedRecord(l, { title: "ひみつの案件名", amount: 987_654, owner: W.mate });
    expect(await asMember(W.outsider, "select id from ledger_records where id = $1", [id])).toEqual([]);
    expect(await asMember(W.other, "select id from ledger_records where id = $1", [id])).toEqual([]);
    const stranger = await freshMember("担当でない人");
    for (const who of [W.outsider, W.other, stranger, W.viewer]) {
      const v = await asMember<{ v: Record<string, unknown> }>(who, "select app.ledger_record_get($1) as v", [id]);
      expect(v[0]!.v).toEqual({ error: "not_found" });
    }
    const logs = await logsOf(async () => {
      await getRecord(W.admin, id);
      await listOf(W.admin, l);
      await getRecord(W.other, id);
    });
    expect(logs).not.toContain("ひみつの案件名");
    expect(logs).not.toContain("987654");
    expect(await codeOf(await getRecord(W.other, id))).toBe("NOT_FOUND");
  });
});
