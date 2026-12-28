// K-2019「台帳の 1 件の段階を動かす・リストを取り込む」の単体の試験（口・本物の DB）。名前の頭の行 ID（K2019-API-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
// 口：POST /api/v1/records/:id/stage（moveLedgerRecordStage）／POST /api/v1/records/import（importLedgerRecords）。
//   動かす体 { version, stage_id, occurred_on?, amount? }（strict）→ 200 { data: 1 件の中身 }。同じ台帳の段階ならどこへでも動かせる。
//     段階に入った時刻が今になり（止まっている日数は null に戻る）、版が 1 上がる。配るもの（dispatch_ids）を渡した時の行は ledger-records-links.test.ts（K2019-API-060・061）。
//   取り込む体 { ledger_id, rows: [{ title, data? }]（1〜500 行） }（strict）→ 201 { data: { ledger_id, stage_id, count, ids } }。
//     全部の行を最初の段階・担当なしで足す。1 行でも誤りがあれば 1 行も入らない（1 つの取引）。証跡は 1 つ（中身は行の数だけ）。
// 土台 ledger-records.harness.ts。口の振る舞いは apps/api/src/hooks/ledger-records.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BARE,
  IMPORT_MAX,
  REC_DATA_KEY,
  REC_NO_STAGES,
  REC_NO_TITLE,
  REC_SAME_STAGE,
  REC_STAGE,
  REC_VERSION,
  TEXT,
  W,
  audits,
  breakAudit,
  codeOf,
  dbRow,
  deleteRecord,
  f,
  fieldsOf,
  freshLedger,
  getRecord,
  importRecords,
  json,
  listOf,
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

setupLedgerRecords();

const countIn = (l: Ledger) => num("select count(*) as n from ledger_records where definition_id = $1", [l.id]);
const tickets = () => num("select count(*) as n from tickets where tenant_id = $1", [W.tenantId]);

describe("K-2019 段階を動かす（moveLedgerRecordStage・本物の DB）", () => {
  it("K2019-API-016 動かす：200・段階が替わる・段階に入った時刻が今になり止まっている日数が null に戻る・版 +1・日付と金額も一緒に入る・証跡は前と後の段階の id・この件の動きに出る", async () => {
    const l = await freshLedger("動かす");
    const id = await seedRecord(l, { title: "みなと食品", stage: "offer", daysInStage: 9, amount: 3_000_000, owner: W.mate });
    expect(rowOf(await json(await getRecord(W.admin, id)))["stuck_days"]).toBe(9);
    const r = await moveRecord(W.manager, id, {
      version: 1,
      stage_id: l.stage.won,
      occurred_on: "2026-09-10",
      amount: 3_300_000,
    });
    expect(r.status).toBe(200);
    const d = rowOf(await json(r));
    expect(d).toMatchObject({
      stage_id: l.stage.won,
      version: 2,
      stuck_days: null,
      occurred_on: "2026-09-10",
      amount: 3_300_000,
      title: "みなと食品",
      owner: { id: W.mate.id },
    });
    expect(Date.now() - Date.parse(String(d["stage_entered_at"]))).toBeLessThan(60_000);
    const a = await audits("ledger_records.stage", id);
    expect(a).toHaveLength(1);
    expect(a[0]).toEqual({ payload: { from: l.stage.offer, to: l.stage.won, dispatched: [] }, actor: W.manager.id });
    const log = rowOf(await json(await getRecord(W.admin, id)))["log"] as J[];
    expect(log.at(-1)).toMatchObject({ kind: "stage", from_stage_id: l.stage.offer, to_stage_id: l.stage.won });
    // 終わりの段からも、前の段へも動かせる（日付と金額を渡さなければ前の値のまま）
    const back = await moveRecord(W.admin, id, { version: 2, stage_id: l.stage.talk });
    expect(back.status).toBe(200);
    expect(rowOf(await json(back))).toMatchObject({ stage_id: l.stage.talk, version: 3, amount: 3_300_000 });
    // 担当のメンバーも自分の件を動かせる
    expect((await moveRecord(W.mate, id, { version: 3, stage_id: l.stage.offer })).status).toBe(200);
  });

  it("K2019-API-017 動かす断り：今と同じ段階は 409 E-REC-021／別の台帳の段階・消した段階は 422 E-REC-006／古い版・同じ体の 2 回目は 409 E-REC-020／入力の誤りは 422／見えない人・無い件・消した件は 404。どれも何も変わらない", async () => {
    const l = await freshLedger("動かす断り");
    const id = await seedRecord(l, { title: "件", stage: "talk", owner: W.mate });
    const same = await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.talk });
    expect(same.status).toBe(409);
    expect(await json(same)).toMatchObject({ code: REC_SAME_STAGE, message: TEXT[REC_SAME_STAGE] });
    for (const stage of [W.bills.stage.lead, randomUUID()]) {
      const r = await moveRecord(W.admin, id, { version: 1, stage_id: stage });
      expect(r.status).toBe(422);
      expect(await codeOf(r)).toBe(REC_STAGE);
      expect(fieldsOf(await json(r))).toContain("stage_id");
    }
    await f.admin.query("update ledger_stages set deleted_at = now() where id = $1", [l.stage.lost]);
    expect(await codeOf(await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.lost }))).toBe(REC_STAGE);
    const bad: [J, string][] = [
      [{ stage_id: l.stage.won }, "version"],
      [{ version: 1 }, "stage_id"],
      [{ version: 1, stage_id: "abc" }, "stage_id"],
      [{ version: 1, stage_id: l.stage.won, amount: -1 }, "amount"],
      [{ version: 1, stage_id: l.stage.won, occurred_on: "9/10" }, "occurred_on"],
      [{ version: 1, stage_id: l.stage.won, title: "x" }, "title"],
      [{ version: 1, stage_id: l.stage.won, dispatch: ["invoice"] }, "dispatch"],
    ];
    for (const [body, field] of bad) {
      const r = await moveRecord(W.admin, id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await json(r))).toContain(field);
    }
    for (const who of [W.mate2, W.viewer, W.guest, W.other, W.outsider]) {
      const r = await moveRecord(who, id, { version: 1, stage_id: l.stage.won });
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await moveRecord(null, id, { version: 1, stage_id: l.stage.won })).status).toBe(401);
    expect((await moveRecord(W.admin, randomUUID(), { version: 1, stage_id: l.stage.won })).status).toBe(404);
    expect(await dbRow(id)).toMatchObject({ stage_id: l.stage.talk, version: 1 });
    expect(await audits("ledger_records.stage", id)).toHaveLength(0);
    // 二度押し：同じ体の 2 回目は版が古いので 409 E-REC-020（段階は 1 回だけ動く）
    const body = { version: 1, stage_id: l.stage.won };
    expect((await moveRecord(W.admin, id, body)).status).toBe(200);
    const twice = await moveRecord(W.admin, id, body);
    expect(twice.status).toBe(409);
    expect(await json(twice)).toMatchObject({ code: REC_VERSION, message: TEXT[REC_VERSION] });
    expect(await audits("ledger_records.stage", id)).toHaveLength(1);
  });

  it("K2019-API-018 同時：2 人が同じ版から別の段階へ同時に動かすと、片方が 200・もう片方が 409 E-REC-020。版は 1 つだけ上がり、段階は通った方", async () => {
    const l = await freshLedger("同時");
    const id = await seedRecord(l, { title: "件", stage: "lead" });
    const [a, b] = await Promise.all([
      moveRecord(W.admin, id, { version: 1, stage_id: l.stage.talk }),
      moveRecord(W.manager, id, { version: 1, stage_id: l.stage.offer }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const lost = a.status === 409 ? a : b;
    expect(await codeOf(lost)).toBe(REC_VERSION);
    const row = await dbRow(id);
    expect(row.version).toBe(2);
    expect(row.stage_id).toBe(a.status === 200 ? l.stage.talk : l.stage.offer);
    expect(await audits("ledger_records.stage", id)).toHaveLength(1);
  });

  it("K2019-API-029 証跡を書く所で落ちる：動かすは 503・E-PAGE-003・段階も版も前のまま", async () => {
    const l = await freshLedger("動かして落ちる");
    const id = await seedRecord(l, { title: "件", stage: "lead" });
    const undo = await breakAudit(W.tenantId, "ledger_records.stage");
    try {
      const r = await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.talk });
      expect(r.status).toBe(503);
      expect(await codeOf(r)).toBe("E-PAGE-003");
    } finally {
      await undo();
    }
    expect(await dbRow(id)).toMatchObject({ stage_id: l.stage.lead, version: 1 });
  });

  it("K2019-API-030 段階が消えた 1 件（K-2018 の形の保存で stage_id が null になった件）：一覧と 1 件に stage_id null・stuck_days null で出る。どの段階へも動かせて、証跡の from は null。直す・消すも通る", async () => {
    const l = await freshLedger("段階なしの件");
    const id = await seedRecord(l, { title: "段階が消えた件", noStage: true, daysInStage: 30, owner: W.mate });
    const row = rowsOf(await json(await listOf(W.admin, l)))[0]!;
    expect(row).toMatchObject({ id, stage_id: null, stuck_days: null });
    expect(rowOf(await json(await getRecord(W.mate, id)))).toMatchObject({ stage_id: null, stuck_days: null, version: 1 });
    expect((await patchRecord(W.mate, id, { version: 1, amount: 10 })).status).toBe(200);
    const moved = await moveRecord(W.mate, id, { version: 2, stage_id: l.stage.talk });
    expect(moved.status).toBe(200);
    expect(rowOf(await json(moved))).toMatchObject({ stage_id: l.stage.talk, version: 3, stuck_days: null });
    expect((await audits("ledger_records.stage", id))[0]!.payload).toEqual({ from: null, to: l.stage.talk, dispatched: [] });
    const gone = await seedRecord(l, { title: "段階が消えた件 2", noStage: true });
    expect((await deleteRecord(W.manager, gone)).status).toBe(200);
  });

  it("K2019-API-028 配るものを選ばずに動かす：配るものの在る段階（受注）へ、dispatch_ids を渡さずに・空の並びで動かすと、段階は動くがチケットは 1 つも増えず、1 件の tickets も meta.dispatched も空", async () => {
    const l = await freshLedger("配らない");
    await f.admin.query(
      `update ledger_stages set rules = jsonb_build_object('dispatch', jsonb_build_array(
         jsonb_build_object('id', gen_random_uuid(), 'title', 'キックオフの日程を決める', 'note', '', 'assignee_id', $2::uuid)))
        where id = $1`,
      [l.stage.won, W.mate.id],
    );
    for (const extra of [{}, { dispatch_ids: [] }]) {
      const id = await seedRecord(l, { title: "件", stage: "offer", amount: 3_300_000 });
      const before = await tickets();
      const r = await moveRecord(W.admin, id, { version: 1, stage_id: l.stage.won, ...extra });
      expect(r.status).toBe(200);
      const j = await json(r);
      expect(rowOf(j)).toMatchObject({ stage_id: l.stage.won, tickets: [] });
      expect((j["meta"] as J)["dispatched"]).toEqual([]);
      expect(await tickets()).toBe(before);
      expect(await num("select count(*) as n from audit_events where tenant_id = $1 and target_id = $2", [W.tenantId, id])).toBe(1);
    }
  });
});

describe("K-2019 リストを取り込む（importLedgerRecords・本物の DB）", () => {
  it("K2019-API-021 取り込む：201 { ledger_id, stage_id, count, ids }・全部が最初の段階・担当なし・番号は続き・証跡は 1 つ（行の数だけ）・一覧の先頭に渡した順で並ぶ", async () => {
    const l = await freshLedger("取り込む");
    await seedRecord(l, { title: "前からの件", minutesAgo: 60 });
    const r = await importRecords(W.manager, {
      ledger_id: l.id,
      rows: [{ title: "あおば製作所", data: { [l.field.customer]: "青木様" } }, { title: "　北浜ロジスティクス　" }, { title: "さくら設計事務所" }],
    });
    expect(r.status).toBe(201);
    const d = rowOf(await json(r));
    expect(Object.keys(d).sort()).toEqual(["count", "ids", "ledger_id", "stage_id"]);
    expect(d).toMatchObject({ ledger_id: l.id, stage_id: l.stage.lead, count: 3 });
    const ids = d["ids"] as string[];
    expect(ids).toHaveLength(3);
    const rows = rowsOf(await json(await listOf(W.admin, l)));
    expect(rows.map((x) => x["title"])).toEqual(["あおば製作所", "北浜ロジスティクス", "さくら設計事務所", "前からの件"]);
    expect(rows.slice(0, 3).map((x) => x["id"])).toEqual(ids);
    for (const row of rows.slice(0, 3)) expect(row).toMatchObject({ stage_id: l.stage.lead, owner: null, amount: null, version: 1 });
    expect(rows.slice(0, 3).map((x) => String(x["number"]).slice(-4))).toEqual(["-002", "-003", "-004"]);
    expect(rows[0]!["data"]).toEqual({ [l.field.customer]: "青木様" });
    expect((await dbRow(ids[0]!)).data).toEqual({ customer: "青木様" });
    const a = await audits("ledger_records.import", l.id);
    expect(a).toHaveLength(1);
    expect(a[0]).toEqual({ payload: { count: 3 }, actor: W.manager.id });
    expect(await num("select count(*) as n from audit_events where tenant_id = $1 and action = 'ledger_records.create' and target_id = any($2::text[])", [W.tenantId, ids])).toBe(0);
    // 上限ちょうど（500 行）は通る
    const many = await importRecords(W.admin, {
      ledger_id: l.id,
      rows: Array.from({ length: IMPORT_MAX }, (_, i) => ({ title: `行 ${i + 1}` })),
    });
    expect(many.status).toBe(201);
    expect(rowOf(await json(many))["count"]).toBe(IMPORT_MAX);
  });

  it("K2019-API-022 取り込む入力：rows が無い・空・501 行・並びでない・知らない欄は 422。途中の 1 行の名前が空白だけなら 422 E-REC-001（欄 rows.1.title）・台帳に無い項目は E-REC-003（欄 rows.2.data.nope）で、1 行も入らない", async () => {
    const l = await freshLedger("取り込む入力");
    const bad: [unknown, string][] = [
      [{ ledger_id: l.id }, "rows"],
      [{ ledger_id: l.id, rows: [] }, "rows"],
      [{ ledger_id: l.id, rows: "a,b" }, "rows"],
      [{ ledger_id: l.id, rows: Array.from({ length: IMPORT_MAX + 1 }, () => ({ title: "x" })) }, "rows"],
      [{ rows: [{ title: "x" }] }, "ledger_id"],
      [{ ledger_id: l.id, rows: [{ title: "x", stage_id: l.stage.won }] }, "rows.0.stage_id"],
      [{ ledger_id: l.id, rows: [{ title: "x" }, {}] }, "rows.1.title"],
      [{ ledger_id: l.id, rows: [{ title: "x" }], owner_id: W.mate.id }, "owner_id"],
    ];
    for (const [body, field] of bad) {
      const r = await importRecords(W.admin, body);
      expect(r.status, field).toBe(422);
      expect(fieldsOf(await json(r))).toContain(field);
    }
    const blank = await importRecords(W.admin, { ledger_id: l.id, rows: [{ title: "通る行" }, { title: "　" }, { title: "後ろの行" }] });
    expect(blank.status).toBe(422);
    expect(await codeOf(blank)).toBe(REC_NO_TITLE);
    expect(fieldsOf(await json(blank))).toEqual(["rows.1.title"]);
    const key = await importRecords(W.admin, {
      ledger_id: l.id,
      rows: [{ title: "a" }, { title: "b" }, { title: "c", data: { nope: 1 } }],
    });
    expect(key.status).toBe(422);
    expect(await codeOf(key)).toBe(REC_DATA_KEY);
    expect(fieldsOf(await json(key))).toEqual(["rows.2.data.nope"]);
    expect(await countIn(l)).toBe(0);
    expect(await audits("ledger_records.import", l.id)).toHaveLength(0);
  });

  it("K2019-API-023 取り込む断り：メンバー・閲覧のみは 403／グループが見えない人・別の会社・無い台帳は 404／段階の無い台帳は 409 E-REC-022／証跡で落ちたら 503 で 1 行も入らない", async () => {
    const l = await freshLedger("取り込む断り");
    const body = { ledger_id: l.id, rows: [{ title: "a" }, { title: "b" }] };
    for (const who of [W.mate, W.viewer, W.guest]) expect((await importRecords(who, body)).status).toBe(403);
    for (const who of [W.other, W.outsider]) expect((await importRecords(who, body)).status).toBe(404);
    expect((await importRecords(W.admin, { ...body, ledger_id: randomUUID() })).status).toBe(404);
    expect((await importRecords(null, body)).status).toBe(401);
    const empty = await freshLedger("取り込む段階なし", false);
    const none = await importRecords(W.admin, { ledger_id: empty.id, rows: [{ title: "a" }] });
    expect(none.status).toBe(409);
    expect(await json(none)).toMatchObject({ code: REC_NO_STAGES, message: TEXT[REC_NO_STAGES] });
    const undo = await breakAudit(W.tenantId, "ledger_records.import");
    try {
      const r = await importRecords(W.admin, body);
      expect(r.status).toBe(503);
      expect(await codeOf(r)).toBe("E-PAGE-003");
    } finally {
      await undo();
    }
    expect(await countIn(l)).toBe(0);
  });
});
