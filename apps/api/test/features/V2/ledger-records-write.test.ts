// K-2019「台帳の 1 件を足す・直す・消す」の単体の試験（口・本物の DB）。名前の頭の行 ID（K2019-API-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
// 口：POST /api/v1/records（createLedgerRecord）／PATCH /api/v1/records/:id（updateLedgerRecord）／DELETE /api/v1/records/:id（deleteLedgerRecord）。
//   足す体 { ledger_id, title, stage_id?, owner_id?, amount?, occurred_on?, body?, data? }（strict）→ 201 { data: 1 件の中身 }。
//   直す体 { version, title?, owner_id?, amount?, occurred_on?, body?, data? }（strict・version のほかに 1 つは要る）→ 200 { data: 1 件の中身 }。
//     data は渡した鍵だけ替える（値 null はその鍵を消す）。段階はこの口では変えない（moveLedgerRecordStage）。
//   消す → 200 { data: { id } }（論理削除・番号は使い回さない）。
//   足す・消すは台帳のグループを扱える人だけ。直すは扱える人と、その件の担当のメンバー。
// 土台 ledger-records.harness.ts。口の振る舞いは apps/api/src/hooks/ledger-records.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BARE,
  DETAIL_KEYS,
  REC_CONTROL,
  REC_DATA_KEY,
  REC_DATA_VALUE,
  REC_NO_STAGES,
  REC_NO_TITLE,
  REC_OWNER,
  REC_STAGE,
  REC_VERSION,
  TEXT,
  W,
  audits,
  breakAudit,
  codeOf,
  createRecord,
  dbRow,
  deleteRecord,
  f,
  fieldsOf,
  freshLedger,
  freshMember,
  getRecord,
  json,
  listOf,
  logsOf,
  num,
  patchRecord,
  rowOf,
  rowsOf,
  seedRecord,
  setupLedgerRecords,
  type FieldKey,
  type J,
  type Ledger,
} from "./ledger-records.harness.js";

setupLedgerRecords();

const countIn = (l: Ledger) =>
  num("select count(*) as n from ledger_records where definition_id = $1 and deleted_at is null", [l.id]);
/** 断りの答え：状態・番号・文・欄 */
async function expectRefusal(r: Response, status: number, code: string, field?: string): Promise<void> {
  expect(r.status).toBe(status);
  const j = await json(r);
  expect(j["code"]).toBe(code);
  if (TEXT[code]) expect(j["message"]).toBe(TEXT[code]);
  if (field) expect(fieldsOf(j)).toContain(field);
}

describe("K-2019 台帳の 1 件を足す（createLedgerRecord・本物の DB）", () => {
  it("K2019-API-008 足す：201・鍵 19・既定は最初の段階・担当なし・版 1・番号は次の連番・グループは台帳のグループ・証跡 1 つ（中身は台帳の id だけ）", async () => {
    const l = await freshLedger("足す");
    await seedRecord(l, { title: "前からの件" });
    const r = await createRecord(W.manager, { ledger_id: l.id, title: "　ひかり亭 テーブル注文　" });
    expect(r.status).toBe(201);
    const d = rowOf(await json(r));
    expect(Object.keys(d).sort()).toEqual(DETAIL_KEYS);
    expect(d).toMatchObject({
      ledger_id: l.id,
      title: "ひかり亭 テーブル注文",
      stage_id: l.stage.lead,
      owner: null,
      amount: null,
      occurred_on: null,
      data: {},
      body: "",
      version: 1,
      stuck_days: null,
      mine: false,
      can_edit: true,
      can_delete: true,
    });
    expect(String(d["number"]).endsWith("-002")).toBe(true);
    const id = String(d["id"]);
    const row = await dbRow(id);
    expect(row).toMatchObject({ seq_no: 2, scope_id: l.scope, version: 1, deleted: false });
    const a = await audits("ledger_records.create", id);
    expect(a).toHaveLength(1);
    expect(a[0]).toEqual({ payload: { ledger_id: l.id }, actor: W.manager.id });
    // 全部の欄を渡した形
    const full = await createRecord(W.editor, {
      ledger_id: l.id,
      title: "みなと食品",
      stage_id: l.stage.offer,
      owner_id: W.mate.id,
      amount: 3_300_000,
      occurred_on: "2026-09-03",
      body: "経緯",
      data: {
        [l.field.customer]: "みなと食品 山田様",
        [l.field.chance]: 70,
        [l.field.source]: "紹介",
        [l.field.proposed]: "2026-09-03",
        [l.field.partner]: W.mate2.id,
        [l.field.site]: "https://example.com/minato",
      },
    });
    expect(full.status).toBe(201);
    expect(rowOf(await json(full))).toMatchObject({
      stage_id: l.stage.offer,
      owner: { id: W.mate.id, name: "田中 美咲" },
      amount: 3_300_000,
      occurred_on: "2026-09-03",
      body: "経緯",
      data: {
        [l.field.customer]: "みなと食品 山田様",
        [l.field.chance]: 70,
        [l.field.source]: "紹介",
        [l.field.proposed]: "2026-09-03",
        [l.field.partner]: W.mate2.id,
        [l.field.site]: "https://example.com/minato",
      },
    });
  });

  it("K2019-API-009 足す入力：名前が無い・201 字・金額が負／小数／上限超え・日付の形・本文 20001 字・知らない欄は 422（欄つき）。空白だけは E-REC-001・制御文字は E-REC-002。何も入らない", async () => {
    const l = await freshLedger("入力");
    const base = { ledger_id: l.id, title: "件" };
    const shape: [J, string][] = [
      [{ ledger_id: l.id }, "title"],
      [{ title: "件" }, "ledger_id"],
      [{ ...base, title: "あ".repeat(201) }, "title"],
      [{ ...base, amount: -1 }, "amount"],
      [{ ...base, amount: 1.5 }, "amount"],
      [{ ...base, amount: 1_000_000_000_000 }, "amount"],
      [{ ...base, occurred_on: "2026/09/03" }, "occurred_on"],
      [{ ...base, occurred_on: "2026-02-30" }, "occurred_on"],
      [{ ...base, body: "あ".repeat(20_001) }, "body"],
      [{ ...base, owner_id: "abc" }, "owner_id"],
      [{ ...base, stage_id: "abc" }, "stage_id"],
      [{ ...base, scope_id: W.g2 }, "scope_id"],
      [{ ...base, version: 1 }, "version"],
    ];
    for (const [body, field] of shape) {
      const r = await createRecord(W.admin, body);
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(422);
      expect(fieldsOf(await json(r))).toContain(field);
    }
    await expectRefusal(await createRecord(W.admin, { ...base, title: " 　 " }), 422, REC_NO_TITLE, "title");
    await expectRefusal(await createRecord(W.admin, { ...base, title: "1 行目\n2 行目" }), 422, REC_CONTROL, "title");
    // 境の値は通る：200 字・金額 0 と上限ちょうど・本文 20000 字
    const ok = await createRecord(W.admin, {
      ...base,
      title: "あ".repeat(200),
      amount: 999_999_999_999,
      body: "あ".repeat(20_000),
    });
    expect(ok.status).toBe(201);
    expect((await createRecord(W.admin, { ...base, amount: 0 })).status).toBe(201);
    expect(await countIn(l)).toBe(2);
  });

  it("K2019-API-010 足す・追加項目の値（data）：鍵は項目の id。台帳の形に無い鍵は E-REC-003・種類に合わない値は E-REC-004・列に結ぶ項目（台帳の形で金額の列・担当の列の印が付いた項目）と、id でなく表の鍵の名前は data では受けない・16 KB を超えたら 422", async () => {
    const l = await freshLedger("追加項目");
    const body = (data: unknown) => ({ ledger_id: l.id, title: "件", data });
    await expectRefusal(await createRecord(W.admin, body({ nickname: "x" })), 422, REC_DATA_KEY, "data.nickname");
    // 列に結ぶ項目（金額・担当）・表の鍵の名前・別の台帳の項目の id
    for (const key of [l.field.amount, l.field.owner, "customer", "occurred_on", W.bills.field.customer])
      await expectRefusal(await createRecord(W.admin, body({ [key]: "1" })), 422, REC_DATA_KEY, `data.${key}`);
    const wrong: [FieldKey, unknown][] = [
      ["customer", 5],
      ["customer", "あ".repeat(2_001)],
      ["chance", 101],
      ["chance", -1],
      ["chance", "70"],
      ["proposed", "9/3"],
      ["proposed", "2026-13-01"],
      ["source", 3],
      ["partner", "abc"],
      ["partner", randomUUID()],
      ["partner", W.outsider.id],
      ["site", "example.com"],
      ["site", `https://example.com/${"a".repeat(2_000)}`],
    ];
    for (const [key, value] of wrong)
      await expectRefusal(
        await createRecord(W.admin, body({ [l.field[key]]: value })),
        422,
        REC_DATA_VALUE,
        `data.${l.field[key]}`,
      );
    const big = await createRecord(W.admin, body({ [l.field.customer]: "あ".repeat(2_000), [l.field.source]: "い".repeat(200), x: 1 }));
    expect(big.status).toBe(422);
    const huge = await createRecord(W.admin, body({ [l.field.customer]: "a".repeat(17_000) }));
    expect(huge.status).toBe(422);
    expect((await createRecord(W.admin, body([]))).status).toBe(422);
    expect(await countIn(l)).toBe(0);
    // 必須の印（顧客）は口では断らない：空のまま足せる（取り込みが担当・金額なしで入れる下絵のため・必須の扱いは問いに出した）
    expect((await createRecord(W.admin, body({}))).status).toBe(201);
  });

  it("K2019-API-011 足す断り：メンバー・閲覧のみは 403／グループが見えない人・別の会社・無い台帳は 404／別の台帳の段階・消した段階は E-REC-006／別の会社の人・消えた人・AI を担当にすると E-REC-005／段階の無い台帳は 409 E-REC-022", async () => {
    const l = await freshLedger("足す断り");
    const body = { ledger_id: l.id, title: "件" };
    for (const who of [W.mate, W.viewer, W.guest]) expect((await createRecord(who, body)).status).toBe(403);
    for (const who of [W.other, W.outsider]) {
      const r = await createRecord(who, body);
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await createRecord(W.admin, { ...body, ledger_id: randomUUID() })).status).toBe(404);
    expect((await createRecord(null, body)).status).toBe(401);
    await expectRefusal(await createRecord(W.admin, { ...body, stage_id: W.bills.stage.lead }), 422, REC_STAGE, "stage_id");
    const dead = await freshLedger("消した段階");
    await f.admin.query("update ledger_stages set deleted_at = now() where id = $1", [dead.stage.talk]);
    await expectRefusal(
      await createRecord(W.admin, { ledger_id: dead.id, title: "件", stage_id: dead.stage.talk }),
      422,
      REC_STAGE,
      "stage_id",
    );
    const left = await freshMember("やめた人");
    await f.admin.query("update members set deleted_at = now() where id = $1", [left.id]);
    const ai = (
      await f.admin.query<{ id: string }>(
        "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'ai_employee', '営業のAI社員') returning id",
        [W.tenantId, W.g1],
      )
    ).rows[0]!.id;
    for (const owner of [W.outsider.id, left.id, ai, randomUUID()])
      await expectRefusal(await createRecord(W.admin, { ...body, owner_id: owner }), 422, REC_OWNER, "owner_id");
    const empty = await freshLedger("段階なし", false);
    const r = await createRecord(W.admin, { ledger_id: empty.id, title: "件" });
    await expectRefusal(r, 409, REC_NO_STAGES);
    expect(await countIn(l)).toBe(0);
  });

  it("K2019-API-012 番号：同時に 2 本足しても番号は重ならない（002 と 003）。消した件の番号は使い回さない", async () => {
    const l = await freshLedger("番号");
    const first = await seedRecord(l, { title: "001 の件" });
    const [a, b] = await Promise.all([
      createRecord(W.admin, { ledger_id: l.id, title: "同時 A" }),
      createRecord(W.manager, { ledger_id: l.id, title: "同時 B" }),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const seqs = (
      await f.admin.query<{ s: number }>("select seq_no as s from ledger_records where definition_id = $1 order by seq_no", [
        l.id,
      ])
    ).rows.map((x) => x.s);
    expect(seqs).toEqual([1, 2, 3]);
    const last = (await dbRow(String(rowOf(await json(b))["id"]))).seq_no;
    const lastId = last === 3 ? String(rowOf(await json(b))["id"]) : String(rowOf(await json(a))["id"]);
    expect((await deleteRecord(W.admin, lastId)).status).toBe(200);
    expect((await deleteRecord(W.admin, first)).status).toBe(200);
    const next = await createRecord(W.admin, { ledger_id: l.id, title: "消した後" });
    expect(String(rowOf(await json(next))["number"]).endsWith("-004")).toBe(true);
  });

  it("K2019-API-024 証跡を書く所で落ちる：足すは 503・E-PAGE-003・行は 1 つも増えない（1 つの取引）。番号も進まない", async () => {
    const l = await freshLedger("落ちる");
    const undo = await breakAudit(W.tenantId, "ledger_records.create");
    try {
      const r = await createRecord(W.admin, { ledger_id: l.id, title: "落ちる件" });
      expect(r.status).toBe(503);
      expect(await codeOf(r)).toBe("E-PAGE-003");
    } finally {
      await undo();
    }
    expect(await num("select count(*) as n from ledger_records where definition_id = $1", [l.id])).toBe(0);
    const again = await createRecord(W.admin, { ledger_id: l.id, title: "直った後" });
    expect(String(rowOf(await json(again))["number"]).endsWith("-001")).toBe(true);
  });

  it("K2019-API-025 上限：1 分あたりの上限を超えた 3 回目は 429・retry_after_sec が付き、行は 2 つのまま", async () => {
    const l = await freshLedger("上限");
    const me = await freshMember("数える人");
    await f.admin.query(
      `insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id)
       values ($1, $2, 'ledger_records', $3, 'edit')`,
      [W.tenantId, me.id, W.g1],
    );
    f.limits["createLedgerRecord"] = 2;
    try {
      expect((await createRecord(me, { ledger_id: l.id, title: "1" })).status).toBe(201);
      expect((await createRecord(me, { ledger_id: l.id, title: "2" })).status).toBe(201);
      const r = await createRecord(me, { ledger_id: l.id, title: "3" });
      expect(r.status).toBe(429);
      expect(typeof (await json(r))["retry_after_sec"]).toBe("number");
    } finally {
      f.limits["createLedgerRecord"] = 100_000;
    }
    expect(await countIn(l)).toBe(2);
  });
});

describe("K-2019 台帳の 1 件を直す（updateLedgerRecord・本物の DB）", () => {
  it("K2019-API-013 直す：渡した欄だけ変わる・版が 1 上がる・data は渡した鍵だけ替わり null の鍵は消える・担当と金額は null で外せる・証跡は変えた欄の名前だけ（値は残さない）", async () => {
    const l = await freshLedger("直す");
    const id = await seedRecord(l, {
      title: "元の名前",
      owner: W.mate,
      amount: 100,
      body: "元の本文",
      data: { customer: "元の顧客", chance: 50 },
    });
    const r = await patchRecord(W.manager, id, {
      version: 1,
      title: "新しい名前",
      data: { [l.field.chance]: null, [l.field.source]: "紹介" },
    });
    expect(r.status).toBe(200);
    expect(rowOf(await json(r))).toMatchObject({
      title: "新しい名前",
      version: 2,
      amount: 100,
      body: "元の本文",
      owner: { id: W.mate.id },
      stage_id: l.stage.lead,
    });
    expect(rowOf(await json(r))["data"]).toEqual({ [l.field.customer]: "元の顧客", [l.field.source]: "紹介" });
    expect((await dbRow(id)).data).toEqual({ customer: "元の顧客", source: "紹介" });
    const a = await audits("ledger_records.update", id);
    expect(a).toHaveLength(1);
    expect(a[0]!.payload).toEqual({ fields: ["data", "title"] });
    expect(JSON.stringify(a[0]!.payload)).not.toContain("新しい名前");
    const off = await patchRecord(W.manager, id, { version: 2, owner_id: null, amount: null, occurred_on: "2026-10-01" });
    expect(off.status).toBe(200);
    expect(rowOf(await json(off))).toMatchObject({ owner: null, amount: null, occurred_on: "2026-10-01", version: 3 });
    expect(await dbRow(id)).toMatchObject({ assignee_id: null, amount: null, version: 3, title: "新しい名前" });
    const logs = await logsOf(async () => void (await patchRecord(W.manager, id, { version: 3, title: "ログに出ない名前" })));
    expect(logs).not.toContain("ログに出ない名前");
  });

  it("K2019-API-014 直す・版と入力：古い版は 409 E-REC-020 で何も変わらない。version が無い・変える欄が無い・stage_id を渡す・足すと同じ入力の誤りは 422", async () => {
    const l = await freshLedger("版");
    const id = await seedRecord(l, { title: "件" });
    expect((await patchRecord(W.admin, id, { version: 1, title: "先の人" })).status).toBe(200);
    const stale = await patchRecord(W.manager, id, { version: 1, title: "後の人" });
    await expectRefusal(stale, 409, REC_VERSION);
    expect(Object.keys(await json(stale)).sort()).toEqual(["code", "error", "message"]);
    expect(await dbRow(id)).toMatchObject({ title: "先の人", version: 2 });
    expect(await audits("ledger_records.update", id)).toHaveLength(1);
    const bad: [J, string][] = [
      [{ title: "x" }, "version"],
      [{ version: 0, title: "x" }, "version"],
      [{ version: 2 }, "version"],
      [{ version: 2, stage_id: l.stage.won }, "stage_id"],
      [{ version: 2, ledger_id: l.id }, "ledger_id"],
      [{ version: 2, amount: -5 }, "amount"],
      [{ version: 2, title: "あ".repeat(201) }, "title"],
    ];
    for (const [body, field] of bad) {
      const r = await patchRecord(W.admin, id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await json(r))).toContain(field);
    }
    await expectRefusal(await patchRecord(W.admin, id, { version: 2, title: "　" }), 422, REC_NO_TITLE, "title");
    await expectRefusal(await patchRecord(W.admin, id, { version: 2, data: { nope: 1 } }), 422, REC_DATA_KEY, "data.nope");
    await expectRefusal(await patchRecord(W.admin, id, { version: 2, data: { [l.field.chance]: 200 } }), 422, REC_DATA_VALUE, `data.${l.field.chance}`);
    await expectRefusal(await patchRecord(W.admin, id, { version: 2, owner_id: W.outsider.id }), 422, REC_OWNER, "owner_id");
    expect(await dbRow(id)).toMatchObject({ title: "先の人", version: 2 });
  });

  it("K2019-API-015 直す・誰が：担当のメンバーは自分の件を直せる。担当を自分から外したら次は 404。担当でないメンバー・閲覧のみ・依頼する人・グループが見えない人・別の会社・消した件は 404", async () => {
    const l = await freshLedger("誰が");
    const id = await seedRecord(l, { title: "田中の件", owner: W.mate });
    const own = await patchRecord(W.mate, id, { version: 1, body: "担当が書いた" });
    expect(own.status).toBe(200);
    for (const who of [W.mate2, W.viewer, W.guest, W.other, W.outsider]) {
      const r = await patchRecord(who, id, { version: 2, body: "書けない" });
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await patchRecord(null, id, { version: 2, body: "x" })).status).toBe(401);
    // 担当のメンバーが担当をほかの人に替える → 通る。替えた後は自分には見えない
    expect((await patchRecord(W.mate, id, { version: 2, owner_id: W.mate2.id })).status).toBe(200);
    expect((await patchRecord(W.mate, id, { version: 3, body: "もう書けない" })).status).toBe(404);
    expect((await getRecord(W.mate2, id)).status).toBe(200);
    expect(await dbRow(id)).toMatchObject({ body: "担当が書いた", version: 3 });
    const gone = await seedRecord(l, { title: "消した件", deleted: true });
    expect((await patchRecord(W.admin, gone, { version: 1, body: "x" })).status).toBe(404);
  });
});

describe("K-2019 台帳の 1 件を消す（deleteLedgerRecord・本物の DB）", () => {
  it("K2019-API-019 消す：200 { id }・一覧から消える・1 件は 404・行は残る（論理削除）・証跡 1 つ", async () => {
    const l = await freshLedger("消す");
    const id = await seedRecord(l, { title: "消す件", amount: 500 });
    const keep = await seedRecord(l, { title: "残す件", amount: 300 });
    const r = await deleteRecord(W.editor, id);
    expect(r.status).toBe(200);
    expect(await json(r)).toEqual({ data: { id } });
    const j = await json(await listOf(W.admin, l));
    expect(rowsOf(j).map((x) => x["id"])).toEqual([keep]);
    expect((j["meta"] as J)["amount_total"]).toBe(300);
    expect((await getRecord(W.admin, id)).status).toBe(404);
    expect(await dbRow(id)).toMatchObject({ deleted: true, title: "消す件" });
    const a = await audits("ledger_records.delete", id);
    expect(a).toHaveLength(1);
    expect(a[0]!.actor).toBe(W.editor.id);
  });

  it("K2019-API-020 消す断り：担当のメンバーは 403（消せるのは台帳のグループを扱える人だけ）。担当でないメンバー・閲覧のみ・グループが見えない人・別の会社・無い件は 404。2 回目も 404 で証跡は増えない", async () => {
    const l = await freshLedger("消す断り");
    const id = await seedRecord(l, { title: "田中の件", owner: W.mate });
    expect((await deleteRecord(W.mate, id)).status).toBe(403);
    for (const who of [W.mate2, W.viewer, W.other, W.outsider]) expect((await deleteRecord(who, id)).status).toBe(404);
    expect((await deleteRecord(null, id)).status).toBe(401);
    expect((await deleteRecord(W.admin, randomUUID())).status).toBe(404);
    expect((await dbRow(id)).deleted).toBe(false);
    const [a, b] = await Promise.all([deleteRecord(W.admin, id), deleteRecord(W.manager, id)]);
    expect([a.status, b.status].sort()).toEqual([200, 404]);
    expect((await deleteRecord(W.admin, id)).status).toBe(404);
    expect(await audits("ledger_records.delete", id)).toHaveLength(1);
  });
});
