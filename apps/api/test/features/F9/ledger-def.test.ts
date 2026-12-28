// K-2018「台帳の形（段階・項目）を読む・台帳を足す・形を保存する」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K2018-API-… / K2018-DB-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2018.py で作る。振る舞いは apps/api/src/features/F9/ledger-def/・hooks は apps/api/src/hooks/ledger-def.ts）:
//   listLedgerDefs   GET   /api/v1/ledger-defs       200 { data: LedgerDef[], meta: { can_manage } }
//   createLedgerDef  POST  /api/v1/ledger-defs       { name, scope_id?, stages?, fields? }          201 { data: LedgerDef }
//   updateLedgerDef  PATCH /api/v1/ledger-defs/:id   { version, name?, stages, fields }             200 { data: LedgerDef }
//   LedgerDef = { id, name, version, group, count, can_edit, stages, fields }（鍵ちょうど 8）。group は { id, name, color } か null（会社の全部で使う台帳）
//   段階 = { id, name, color_key, done, position }（鍵ちょうど 5）／項目 = { id, name, type, required, options, position }（鍵ちょうど 6）
//   渡す段階 = { id?, name, color_key, done? }／渡す項目 = { id?, name, type, required?, options? }。id の在る行は今の行を直す・無い行は足す・渡さなかった今の行は消す
//   type は text・money・percent・select・member・date・link の 7 つ。options は select の時だけ（1〜30 個）
//   断る：形の誤り 422／無い・見えない 404／書けない 403／ログインなし 401／同じグループに同じ名前 409 E-LDG-001／版が今と違う 409 E-LDG-002／
//         会社の台帳が 50 個 409 E-LDG-003／DB の失敗 503 E-PAGE-003
// DB（migration packages/db/migrations/20261227100000_ledger_def_shape.sql）:
//   ledger_stages.color_key・is_done／ledger_fields.options／一意の索引 ledger_definitions (tenant_id, scope_id, name) where deleted_at is null／
//   app.ledger_def_board()・app.ledger_def_create(…)・app.ledger_def_save(…)（security definer・答えは jsonb。断りは { error: <言葉> }）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isFlat, startSettings, type Json, type Settings, type World } from "./settings.harness.js";

type Person = World["admin"];
interface StageOut {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}
interface FieldOut {
  id: string;
  name: string;
  type: string;
  required: boolean;
  options: string[] | null;
  position: number;
}
interface Def {
  id: string;
  name: string;
  version: number;
  group: { id: string; name: string; color: string } | null;
  count: number;
  can_edit: boolean;
  stages: StageOut[];
  fields: FieldOut[];
}
const DEF_KEYS = ["can_edit", "count", "fields", "group", "id", "name", "stages", "version"];
const STAGE_KEYS = ["color_key", "done", "id", "name", "position"];
const FIELD_KEYS = ["id", "name", "options", "position", "required", "type"];
const BASE = "/ledger-defs";
const NOWHERE = "0193c5a0-0000-7000-8000-00000000dead";

let s: Settings;
let A: World;
let B: World;
/** 会社 A のグループ（営業・経理）と、営業にだけ居る人 */
let sales: string;
let acct: string;
let salesOnly: Person;

/** 台帳の形を書ける権限（ledger_definitions の edit・会社の全部）を付ける */
const allow = (w: World, who: Person): Promise<unknown> =>
  s.f.admin.query(
    "insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id, scope_id) values ($1, $2, 'ledger_definitions', 'edit', null)",
    [w.tenantId, who.id],
  );
/** グループ（会社の直下の scope）を DB に直に足す */
const group = (w: World, name: string, color: string): Promise<string> =>
  s.one(
    "insert into scopes (tenant_id, parent_id, layer_id, name, color) select tenant_id, id, layer_id, $2, $3 from scopes where id = $1 returning id",
    [w.rootScope, name, color],
  );
const world = async (label: string): Promise<World> => {
  const w = await s.world(label);
  await allow(w, w.admin);
  return w;
};
const read = (who: Person | null) => s.call(who, "GET", BASE);
const add = (w: World, body: unknown, who: Person | null = w.admin) => s.call(who, "POST", BASE, body);
const save = (w: World, id: string, body: unknown, who: Person | null = w.admin) =>
  s.call(who, "PATCH", `${BASE}/${id}`, body);
const defOf = async (r: Response): Promise<Def> => ((await s.json(r)).data ?? {}) as Def;
const codeOf = async (r: Response): Promise<unknown> => (await s.json(r))["code"];
const board = async (who: Person): Promise<{ defs: Def[]; meta: Json }> => {
  const b = await s.json(await read(who));
  return { defs: (b.data ?? []) as Def[], meta: (b["meta"] ?? {}) as Json };
};
const find = async (who: Person, id: string): Promise<Def | undefined> => (await board(who)).defs.find((d) => d.id === id);
const audits = (w: World, action: string, id: string): Promise<number> =>
  s.n("select count(*) as n from audit_events where tenant_id = $1 and action = $2 and target_id = $3", [
    w.tenantId,
    action,
    id,
  ]);
/** 営業の案件（段階 3・項目 3）を足して返す */
const deals = async (w: World, scope: string | null, name = "案件"): Promise<Def> =>
  defOf(
    await add(w, {
      name,
      scope_id: scope,
      stages: [
        { name: "問い合わせ", color_key: "gray" },
        { name: "提案", color_key: "blue" },
        { name: "受注", color_key: "green", done: true },
      ],
      fields: [
        { name: "案件名", type: "text", required: true },
        { name: "金額", type: "money", required: true },
        { name: "出どころ", type: "select", options: ["紹介", "問い合わせ", "既存のお客様"] },
      ],
    }),
  );
/** 今の形を、そのまま渡す形（id つき）に直す */
const asInput = (d: Def) => ({
  version: d.version,
  stages: d.stages.map((x) => ({ id: x.id, name: x.name, color_key: x.color_key, done: x.done })),
  fields: d.fields.map((x) => ({
    id: x.id,
    name: x.name,
    type: x.type,
    required: x.required,
    ...(x.options ? { options: x.options } : {}),
  })),
});
/** 台帳の 1 件を DB に直に足す（1 件の口は別の葉 K-2019。ここでは段階と値の変わりを見るためだけ） */
const record = (w: World, d: Def, stageId: string | null, data: Record<string, unknown>): Promise<string> =>
  s.one(
    `insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, data)
     select tenant_id, scope_id, id, $2, $3::jsonb from ledger_definitions where id = $1 returning id`,
    [d.id, stageId, JSON.stringify(data)],
  );
const keyOfField = (id: string): Promise<string> =>
  s.f.admin.query<{ key: string }>("select key from ledger_fields where id = $1", [id]).then((r) => r.rows[0]!.key);

beforeAll(async () => {
  s = await startSettings(["ledger-def"]);
  A = await world("台帳の形 A");
  B = await world("台帳の形 B");
  sales = await group(A, "営業", "blue");
  acct = await group(A, "経理", "amber");
  salesOnly = await s.f.person(A.tenantId, sales, { name: "営業だけの人", ticketAbility: "edit" });
}, 60_000);
afterAll(async () => {
  await s.close();
});

describe("台帳の形を読む", () => {
  it("K2018-API-001 読む：鍵ちょうど 8（段階 5・項目 6）・group は { id, name, color }・会社の全部の台帳は group null・count は消していない 1 件の数・段階と項目は position の順（1 から）・select だけ options・別の会社と消した台帳は出ない", async () => {
    const d = await deals(A, sales);
    const wide = await defOf(await add(A, { name: "問い合わせ", scope_id: null }));
    const other = await deals(B, null);
    const gone = await defOf(await add(A, { name: "消す台帳", scope_id: sales }));
    await s.f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [gone.id]);
    await record(A, d, d.stages[0]!.id, {});
    await record(A, d, d.stages[1]!.id, {});
    await s.f.admin.query(
      "update ledger_records set deleted_at = now() where id = $1",
      [await record(A, d, null, {})],
    );
    const { defs, meta } = await board(A.admin);
    expect(meta["can_manage"]).toBe(true);
    const got = defs.find((x) => x.id === d.id)!;
    expect(Object.keys(got).sort()).toEqual(DEF_KEYS);
    expect(got.stages.every((x) => Object.keys(x).sort().join() === STAGE_KEYS.join())).toBe(true);
    expect(got.fields.every((x) => Object.keys(x).sort().join() === FIELD_KEYS.join())).toBe(true);
    expect(got).toMatchObject({ name: "案件", version: 1, count: 2, can_edit: true });
    expect(got.group).toEqual({ id: sales, name: "営業", color: "blue" });
    expect(got.stages.map((x) => [x.name, x.color_key, x.done, x.position])).toEqual([
      ["問い合わせ", "gray", false, 1],
      ["提案", "blue", false, 2],
      ["受注", "green", true, 3],
    ]);
    expect(got.fields.map((x) => [x.name, x.type, x.required, x.options, x.position])).toEqual([
      ["案件名", "text", true, null, 1],
      ["金額", "money", true, null, 2],
      ["出どころ", "select", false, ["紹介", "問い合わせ", "既存のお客様"], 3],
    ]);
    expect(defs.find((x) => x.id === wide.id)!.group).toBeNull();
    expect(defs.some((x) => x.id === other.id || x.id === gone.id)).toBe(false);
  });

  it("K2018-API-002 0 個の会社：200・data は空の並び・書ける人は meta.can_manage true・権限の無い人は false", async () => {
    const w = await world("台帳の形 0 個");
    const r = await read(w.admin);
    expect(r.status).toBe(200);
    const b = await s.json(r);
    expect(b.data).toEqual([]);
    expect((b["meta"] as Json)["can_manage"]).toBe(true);
    expect((await board(w.member)).meta["can_manage"]).toBe(false);
  });

  it("K2018-API-003 見える範囲：営業だけの人には、経理の台帳は出ない・営業の台帳と会社の全部の台帳は出る・書けない台帳は can_edit false。ログインなしは 401", async () => {
    const w = await world("台帳の形 範囲");
    const g1 = await group(w, "営業", "blue");
    const g2 = await group(w, "経理", "amber");
    const p = await s.f.person(w.tenantId, g1, { name: "営業の人", ticketAbility: "edit" });
    const mine = await deals(w, g1);
    const theirs = await deals(w, g2, "請求");
    const wide = await deals(w, null, "問い合わせ");
    const { defs, meta } = await board(p);
    expect(defs.map((x) => x.id).sort()).toEqual([mine.id, wide.id].sort());
    expect(defs.some((x) => x.id === theirs.id)).toBe(false);
    expect(defs.every((x) => x.can_edit === false)).toBe(true);
    expect(meta["can_manage"]).toBe(false);
    expect((await read(null)).status).toBe(401);
  });

  it("K2018-API-016 自分のAI の道具が足した台帳（段階と項目が json_schema にだけ在る）：名前と件数は出る・stages と fields は空の並び（表に行が無い間）", async () => {
    const id = await s.one(
      `insert into ledger_definitions (tenant_id, scope_id, name, json_schema)
       values ($1, $2, 'AI が足した台帳', '{"stages":["問い合わせ","受注"],"fields":["案件名"]}'::jsonb) returning id`,
      [A.tenantId, acct],
    );
    const got = await find(A.admin, id);
    expect(got).toMatchObject({ name: "AI が足した台帳", count: 0, stages: [], fields: [] });
  });
});

describe("台帳を足す", () => {
  it("K2018-API-004 足す：201・鍵ちょうど 8・stages と fields を渡さなければ空の並び・version 1・count 0・証跡 ledger_def.create が 1 つ・読み直すと出る", async () => {
    const r = await add(A, { name: "制作の進み", scope_id: acct });
    expect(r.status).toBe(201);
    const d = await defOf(r);
    expect(Object.keys(d).sort()).toEqual(DEF_KEYS);
    expect(d).toMatchObject({ name: "制作の進み", version: 1, count: 0, can_edit: true, stages: [], fields: [] });
    expect(await audits(A, "ledger_def.create", d.id)).toBe(1);
    expect((await find(A.admin, d.id))?.name).toBe("制作の進み");
  });

  it("K2018-API-005 グループ：scope_id が null か無ければ会社の全部（DB の scope_id は会社の根・group は null）・グループの id なら group にその名前と色。無い scope・別の会社の scope は 404 で台帳は増えない", async () => {
    const w = await world("台帳の形 グループ");
    const g = await group(w, "受託開発", "teal");
    const wide = await defOf(await add(w, { name: "問い合わせ" }));
    expect(wide.group).toBeNull();
    expect(await s.one("select scope_id as id from ledger_definitions where id = $1", [wide.id])).toBe(w.rootScope);
    expect((await defOf(await add(w, { name: "制作の進み", scope_id: g }))).group).toEqual({
      id: g,
      name: "受託開発",
      color: "teal",
    });
    for (const scope of [NOWHERE, sales]) {
      const r = await add(w, { name: "置けない台帳", scope_id: scope });
      expect(r.status, scope).toBe(404);
      expect(isFlat(await s.json(r))).toBe(true);
    }
    expect((await board(w.admin)).defs.length).toBe(2);
  });

  it("K2018-API-006 名前の形：前後の空白（全角・タブ）は落とす・40 字は通る・空・空白だけ・41 字・NUL は 422（欄 name）で台帳は増えない", async () => {
    const w = await world("台帳の形 名前");
    expect((await defOf(await add(w, { name: "　\t案件　" }))).name).toBe("案件");
    expect((await add(w, { name: "字".repeat(40) })).status).toBe(201);
    for (const name of ["", "　 \t", "字".repeat(41), "あ\u0000い"]) {
      const r = await add(w, { name });
      expect(r.status, JSON.stringify(name)).toBe(422);
      expect(JSON.stringify((await s.json(r)).details)).toContain("name");
    }
    expect((await board(w.admin)).defs.length).toBe(2);
  });

  it("K2018-API-007 同じ名前：同じグループに同じ名前（前後の空白を落とした後）は 409 E-LDG-001 で増えない・別のグループなら 201・消した台帳と同じ名前は 201", async () => {
    const w = await world("台帳の形 同名");
    const g1 = await group(w, "営業", "blue");
    const g2 = await group(w, "経理", "amber");
    const first = await defOf(await add(w, { name: "案件", scope_id: g1 }));
    const dup = await add(w, { name: " 案件 ", scope_id: g1 });
    expect([dup.status, await codeOf(dup)]).toEqual([409, "E-LDG-001"]);
    expect((await add(w, { name: "案件", scope_id: g2 })).status).toBe(201);
    await s.f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [first.id]);
    expect((await add(w, { name: "案件", scope_id: g1 })).status).toBe(201);
    expect((await board(w.admin)).defs.length).toBe(2);
  });

  it("K2018-API-008 上限：会社の消していない台帳が 50 個の時、51 個目は 409 E-LDG-003 で増えない。1 つ消すと足せる", async () => {
    const w = await world("台帳の形 上限");
    await s.f.admin.query(
      `insert into ledger_definitions (tenant_id, scope_id, name)
       select $1, $2, '台帳 ' || i from generate_series(1, 50) as i`,
      [w.tenantId, w.rootScope],
    );
    const over = await add(w, { name: "51 個目" });
    expect([over.status, await codeOf(over)]).toEqual([409, "E-LDG-003"]);
    await s.f.admin.query(
      "update ledger_definitions set deleted_at = now() where tenant_id = $1 and name = '台帳 1'",
      [w.tenantId],
    );
    expect((await add(w, { name: "51 個目" })).status).toBe(201);
  });
});

describe("形を保存する", () => {
  it("K2018-API-009 段階：1 回の保存で、名前と色を直す・並べ替える・足す・消す。答えは渡した順（position 1 から）・直した行の id は同じ・version は 2・消した段階に在った 1 件は stage_id が null（未設定）で残る・count は同じ・証跡 ledger_def.update が 1 つ・読み直しても同じ", async () => {
    const w = await world("台帳の形 段階");
    const d = await deals(w, null);
    const [ask, offer, won] = d.stages as [StageOut, StageOut, StageOut];
    const inOffer = await record(w, d, offer.id, {});
    const inWon = await record(w, d, won.id, {});
    const r = await save(w, d.id, {
      ...asInput(d),
      stages: [
        { id: won.id, name: "受注", color_key: "green", done: true },
        { name: "失注", color_key: "red", done: true },
        { id: ask.id, name: "相談", color_key: "amber" },
      ],
    });
    expect(r.status).toBe(200);
    const after = await defOf(r);
    expect(after.version).toBe(2);
    expect(after.count).toBe(2);
    expect(after.stages.map((x) => [x.name, x.color_key, x.done, x.position])).toEqual([
      ["受注", "green", true, 1],
      ["失注", "red", true, 2],
      ["相談", "amber", false, 3],
    ]);
    expect([after.stages[0]!.id, after.stages[2]!.id]).toEqual([won.id, ask.id]);
    expect(after.stages[1]!.id).not.toBe(offer.id);
    expect(await s.n("select count(*) as n from ledger_records where id = $1 and stage_id is null", [inOffer])).toBe(1);
    expect(await s.one("select stage_id as id from ledger_records where id = $1", [inWon])).toBe(won.id);
    expect(await audits(w, "ledger_def.update", d.id)).toBe(1);
    expect((await find(w.admin, d.id))?.stages.map((x) => x.id)).toEqual(after.stages.map((x) => x.id));
  });

  it("K2018-API-010 項目：消した項目の値は 1 件の data から消える・残した項目の値は残る・足した項目は最後に入る・名前と必須と選び肢を直せる・name を渡すと台帳の名前が変わる", async () => {
    const w = await world("台帳の形 項目");
    const d = await deals(w, null);
    const [title, amount, source] = d.fields as [FieldOut, FieldOut, FieldOut];
    const kTitle = await keyOfField(title.id);
    const kAmount = await keyOfField(amount.id);
    const rec = await record(w, d, null, { [kTitle]: "A 社 保守", [kAmount]: 120000 });
    const r = await save(w, d.id, {
      ...asInput(d),
      name: "商談",
      fields: [
        { id: title.id, name: "件名", type: "text", required: false },
        { id: source.id, name: "出どころ", type: "select", options: ["紹介", "広告"] },
        { name: "確度", type: "percent" },
      ],
    });
    expect(r.status).toBe(200);
    const after = await defOf(r);
    expect(after.name).toBe("商談");
    expect(after.fields.map((x) => [x.name, x.type, x.required, x.options, x.position])).toEqual([
      ["件名", "text", false, null, 1],
      ["出どころ", "select", false, ["紹介", "広告"], 2],
      ["確度", "percent", false, null, 3],
    ]);
    const data = (
      await s.f.admin.query<{ data: Record<string, unknown> }>("select data from ledger_records where id = $1", [rec])
    ).rows[0]!.data;
    expect(data).toEqual({ [kTitle]: "A 社 保守" });
    expect(await s.n("select count(*) as n from ledger_fields where id = $1 and deleted_at is not null", [amount.id])).toBe(1);
  });

  it("K2018-API-011 版：前の version で保存すると 409 E-LDG-002 で形も version も変わらない。同じ version から 2 本同時に保存すると、片方が 200・もう片方が 409 E-LDG-002・version は 1 つだけ上がる", async () => {
    const w = await world("台帳の形 版");
    const d = await deals(w, null);
    const body = asInput(d);
    expect((await save(w, d.id, { ...body, stages: body.stages.slice(0, 2) })).status).toBe(200);
    const stale = await save(w, d.id, { ...body, stages: body.stages.slice(0, 1) });
    expect([stale.status, await codeOf(stale)]).toEqual([409, "E-LDG-002"]);
    const now = (await find(w.admin, d.id))!;
    expect([now.version, now.stages.length]).toEqual([2, 2]);
    const next = asInput(now);
    const both = await Promise.all([
      save(w, d.id, { ...next, name: "先の人" }),
      save(w, d.id, { ...next, name: "後の人" }),
    ]);
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await codeOf(both.find((x) => x.status === 409)!)).toBe("E-LDG-002");
    expect((await find(w.admin, d.id))!.version).toBe(3);
  });

  it("K2018-API-012 入力：version が無い・整数でない／stages か fields が無い・並びでない／段階 21 個・項目 51 個／段階の名前が空・41 字・同じ名前が 2 つ／知らない色／知らない種類／select に options が無い・0 個・31 個／select でないのに options／この台帳に無い行の id／知らない欄／:id が uuid でない は 422 で、形も version も変わらない。段階 20 個・項目 50 個は 200", async () => {
    const w = await world("台帳の形 入力");
    const d = await deals(w, null);
    const ok = asInput(d);
    const st = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `段 ${i + 1}`, color_key: "gray" }));
    const fl = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `項目 ${i + 1}`, type: "text" }));
    const opts = (n: number) => Array.from({ length: n }, (_, i) => `選び肢 ${i + 1}`);
    const bad: [string, unknown, string][] = [
      ["version が無い", { stages: ok.stages, fields: ok.fields }, "version"],
      ["version が整数でない", { ...ok, version: "1" }, "version"],
      ["stages が無い", { version: ok.version, fields: ok.fields }, "stages"],
      ["fields が並びでない", { ...ok, fields: {} }, "fields"],
      ["段階 21 個", { ...ok, stages: st(21) }, "stages"],
      ["項目 51 個", { ...ok, fields: fl(51) }, "fields"],
      ["段階の名前が空", { ...ok, stages: [{ name: "　", color_key: "gray" }] }, "stages"],
      ["段階の名前が 41 字", { ...ok, stages: [{ name: "字".repeat(41), color_key: "gray" }] }, "stages"],
      ["同じ名前の段階", { ...ok, stages: [...st(1), { name: " 段 1", color_key: "blue" }] }, "stages"],
      ["知らない色", { ...ok, stages: [{ name: "段", color_key: "rainbow" }] }, "stages"],
      ["知らない種類", { ...ok, fields: [{ name: "項目", type: "formula" }] }, "fields"],
      ["同じ名前の項目", { ...ok, fields: [...fl(1), { name: "項目 1", type: "date" }] }, "fields"],
      ["select に options が無い", { ...ok, fields: [{ name: "出どころ", type: "select" }] }, "fields"],
      ["options が 0 個", { ...ok, fields: [{ name: "出どころ", type: "select", options: [] }] }, "fields"],
      ["options が 31 個", { ...ok, fields: [{ name: "出どころ", type: "select", options: opts(31) }] }, "fields"],
      ["select でないのに options", { ...ok, fields: [{ name: "金額", type: "money", options: ["a"] }] }, "fields"],
      ["この台帳に無い段階の id", { ...ok, stages: [{ id: NOWHERE, name: "段", color_key: "gray" }] }, "stages"],
      ["知らない欄", { ...ok, color: "blue" }, "color"],
    ];
    for (const [label, body, field] of bad) {
      const r = await save(w, d.id, body);
      expect(r.status, label).toBe(422);
      expect(JSON.stringify((await s.json(r)).details), label).toContain(field);
    }
    expect((await save(w, "not-a-uuid", ok)).status).toBe(422);
    const same = (await find(w.admin, d.id))!;
    expect([same.version, same.stages.length, same.fields.length]).toEqual([1, 3, 3]);
    const big = await save(w, d.id, { version: 1, stages: st(20), fields: fl(50) });
    expect(big.status).toBe(200);
    const after = await defOf(big);
    expect([after.stages.length, after.fields.length]).toEqual([20, 50]);
  });

  it("K2018-API-013 権限と対象：権限の無い人は足す・保存とも 403／ログインなしは 401／見えないグループの台帳・別の会社の台帳・消した台帳・無い id の保存は 404（欄も details も付けない）。どれも形・version・証跡は変わらない", async () => {
    const d = await deals(A, acct, "権限の台帳");
    const body = { ...asInput(d), name: "変えた名前" };
    const gone = await defOf(await add(A, { name: "消した台帳", scope_id: acct }));
    await s.f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [gone.id]);
    expect((await add(A, { name: "権限なしで足す" }, A.member)).status).toBe(403);
    expect((await save(A, d.id, body, A.member)).status).toBe(403);
    expect((await add(A, { name: "ログインなしで足す" }, null)).status).toBe(401);
    expect((await save(A, d.id, body, null)).status).toBe(401);
    const hidden: [string, Response][] = [
      ["見えないグループ", await save(A, d.id, body, salesOnly)],
      ["別の会社", await save(B, d.id, body)],
      ["消した台帳", await save(A, gone.id, { version: 1, stages: [], fields: [] })],
      ["無い id", await save(A, NOWHERE, body)],
    ];
    for (const [label, r] of hidden) {
      expect(r.status, label).toBe(404);
      expect(isFlat(await s.json(r)), label).toBe(true);
    }
    expect(await find(A.admin, d.id)).toMatchObject({ name: "権限の台帳", version: 1 });
    expect(await audits(A, "ledger_def.update", d.id)).toBe(0);
  });

  it("K2018-API-014 失敗：段階の表に書けない時、保存は 503 E-PAGE-003 で、名前・段階・項目・version・証跡は前のまま（1 つの取引）。直ると同じ体で 200", async () => {
    const w = await world("台帳の形 失敗");
    const d = await deals(w, null);
    const body = { ...asInput(d), name: "途中で落ちる", stages: [{ name: "新しい段", color_key: "teal" }], fields: [] };
    const mend = await s.breakWrites("ledger_stages");
    try {
      const r = await save(w, d.id, body);
      expect([r.status, await codeOf(r)]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await mend();
    }
    const same = (await find(w.admin, d.id))!;
    expect([same.name, same.version, same.stages.length, same.fields.length]).toEqual(["案件", 1, 3, 3]);
    expect(await audits(w, "ledger_def.update", d.id)).toBe(0);
    expect((await save(w, d.id, body)).status).toBe(200);
  });
});

describe("DB の決まり", () => {
  it("K2018-DB-001 列と制約：ledger_stages.color_key は 16 色の外を弾く・ledger_fields.data_type_id は 7 つの外を弾く・同じ会社の同じ scope に同じ名前の消していない台帳は 2 つ置けない（消した物とは重なってよい）", async () => {
    const d = await deals(A, acct, "DB の台帳");
    const raw = (sql: string, p: unknown[]) => s.f.admin.query(sql, p);
    await expect(
      raw(
        "insert into ledger_stages (tenant_id, definition_id, key, label, color_key) values ($1, $2, 'x1', '虹', 'rainbow')",
        [A.tenantId, d.id],
      ),
    ).rejects.toThrow();
    await expect(
      raw(
        "insert into ledger_fields (tenant_id, definition_id, key, label, data_type_id) values ($1, $2, 'x2', '式', 'formula')",
        [A.tenantId, d.id],
      ),
    ).rejects.toThrow();
    await expect(
      raw("insert into ledger_definitions (tenant_id, scope_id, name) values ($1, $2, 'DB の台帳')", [A.tenantId, acct]),
    ).rejects.toThrow();
    await raw("update ledger_definitions set deleted_at = now() where id = $1", [d.id]);
    await expect(
      raw("insert into ledger_definitions (tenant_id, scope_id, name) values ($1, $2, 'DB の台帳')", [A.tenantId, acct]),
    ).resolves.toBeDefined();
  });

  it("K2018-DB-002 会社の境：アプリの役（RLS が効く接続）で別の会社として呼ぶと、app.ledger_def_board() は会社 A の台帳を 1 つも返さず、app.ledger_def_save は not_found を返して行を変えない", async () => {
    const d = await deals(A, acct, "境の台帳");
    const { withTenant } = await import("@kaname/db/context");
    const ctx = { tenantId: B.tenantId, userId: B.admin.id, role: "member" as const, stepUpAt: null };
    const got = await withTenant(s.f.pool, ctx, async (cl) => {
      const b = (await cl.query<{ v: { ledgers: { id: string }[] } }>("select app.ledger_def_board() as v")).rows[0]!.v;
      const sv = (
        await cl.query<{ v: { error?: string } }>(
          "select app.ledger_def_save($1, 1, '乗っ取り', '[]'::jsonb, '[]'::jsonb) as v",
          [d.id],
        )
      ).rows[0]!.v;
      return { ids: b.ledgers.map((x) => x.id), error: sv.error };
    });
    expect(got.ids).not.toContain(d.id);
    expect(got.error).toBe("not_found");
    expect(await find(A.admin, d.id)).toMatchObject({ name: "境の台帳", version: 1 });
  });
});
