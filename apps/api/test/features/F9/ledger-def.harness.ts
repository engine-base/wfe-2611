// K-2018「台帳の形」の口の試験 2 本（ledger-def.test.ts・ledger-def-more.test.ts）が分け合う土台（型・口の呼び方・DB に直に置く物）。
// テストはチケットを作る人が書き、実装する人は変えない。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2018.py で作る。振る舞いは apps/api/src/features/F9/ledger-def/・hooks は apps/api/src/hooks/ledger-def.ts）:
//   listLedgerDefs       GET   /api/v1/ledger-defs            200 { data: LedgerDef[], meta: { can_manage, ai, field_types, limits } }
//   createLedgerDef      POST  /api/v1/ledger-defs            { name, scope_id?, stages?, fields?, layouts?, list_columns?, summary? }   201 { data: LedgerDef }
//   updateLedgerDef      PATCH /api/v1/ledger-defs/:id        { version, name?, stages, fields, layouts?, list_columns?, summary? }      200 { data: LedgerDef }
//   askLedgerDefManager  POST  /api/v1/ledger-defs/ask        {}                                                                         200 { data: { asked } }
//   listLedgerFills      GET   /api/v1/ledger-defs/fills                                                                                 200 { data: LedgerFillTask[] }
//   reportLedgerFill     POST  /api/v1/ledger-defs/fills/:id  { values: [{ record_id, value }], done? }                                  200 { data: LedgerFill }
//   LedgerDef = { id, name, version, group, count, can_edit, stages, fields, layouts, list_columns, summary, fills }（鍵ちょうど 12）
//   段階 = { id, name, color_key, done, position }（鍵ちょうど 5）／項目 = { id, key, name, type, required, options, role, position }（鍵ちょうど 8）
//   断る：形の誤り 422／無い・見えない 404／書けない 403／ログインなし 401／同じ名前 409 E-LDG-001／版が違う 409 E-LDG-002／
//         上限 409 E-LDG-003（details { limit, max }）／頼める人が居ない 409 E-LDG-004／済んだ頼み 409 E-LDG-005／DB の失敗 503 E-PAGE-003
// DB（migration packages/db/migrations/20261228100000_ledger_def_shape.sql）は 11_tickets/K-2018.md の「DB」
import { startSettings, type Json, type Settings, type World } from "./settings.harness.js";

export type Person = World["admin"];
export interface StageOut {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}
export interface FieldOut {
  id: string;
  key: string;
  name: string;
  type: string;
  required: boolean;
  options: string[] | null;
  role: string | null;
  position: number;
}
export interface SummaryPart {
  label: string;
  calc: "count" | "sum";
  field_id: string | null;
  stage_ids: string[];
  month_field_id: string | null;
}
export interface FillOut {
  id: string;
  ledger_id: string;
  field_id: string;
  status: string;
  total: number;
  filled: number;
}
export interface Def {
  id: string;
  name: string;
  version: number;
  group: { id: string; name: string; color: string } | null;
  count: number;
  can_edit: boolean;
  stages: StageOut[];
  fields: FieldOut[];
  layouts: string[];
  list_columns: string[];
  summary: SummaryPart[];
  fills: FillOut[];
}
export const DEF_KEYS = [
  "can_edit",
  "count",
  "fields",
  "fills",
  "group",
  "id",
  "layouts",
  "list_columns",
  "name",
  "stages",
  "summary",
  "version",
];
export const STAGE_KEYS = ["color_key", "done", "id", "name", "position"];
export const FIELD_KEYS = ["id", "key", "name", "options", "position", "required", "role", "type"];
export const FILL_KEYS = ["field_id", "filled", "id", "ledger_id", "status", "total"];
export const LIMIT_KEYS = ["fields", "ledgers", "name_chars", "option_chars", "options", "stages", "summary_parts"];
export const BASE = "/ledger-defs";
export const NOWHERE = "0193c5a0-0000-7000-8000-00000000dead";

export interface Kit {
  s: Settings;
  /** 台帳の形を書ける権限（ledger_definitions の edit・会社の全部）を付ける */
  allow: (w: World, who: Person) => Promise<unknown>;
  /** グループ（会社の直下の scope）を DB に直に足す。色は null でもよい */
  group: (w: World, name: string, color: string | null, position?: number) => Promise<string>;
  /** 管理者が台帳の形を書ける会社を作る */
  world: (label: string) => Promise<World>;
  read: (who: Person | null) => Promise<Response>;
  add: (w: World, body: unknown, who?: Person | null) => Promise<Response>;
  save: (w: World, id: string, body: unknown, who?: Person | null) => Promise<Response>;
  ask: (who: Person | null) => Promise<Response>;
  fills: (who: Person | null) => Promise<Response>;
  report: (who: Person | null, id: string, body: unknown) => Promise<Response>;
  defOf: (r: Response) => Promise<Def>;
  codeOf: (r: Response) => Promise<unknown>;
  board: (who: Person) => Promise<{ defs: Def[]; meta: Json }>;
  find: (who: Person, id: string) => Promise<Def | undefined>;
  audits: (w: World, action: string, id: string) => Promise<number>;
  /** 営業の案件（段階 3・項目 3）を足して返す */
  deals: (w: World, scope: string | null, name?: string) => Promise<Def>;
  /** 台帳の 1 件を DB に直に足す（1 件の口は別の葉 K-2019。ここでは段階と値の変わりを見るためだけ） */
  record: (w: World, d: Def, stageId: string | null, data: Record<string, unknown>) => Promise<string>;
  dataOf: (recordId: string) => Promise<Record<string, unknown>>;
  /** 会社ごとの上限の行を置く（全体の既定は変えない） */
  limit: (w: World, key: string, value: number) => Promise<unknown>;
}

/** 今の形を、そのまま渡す形（id つき）に直す */
export const asInput = (d: Def) => ({
  version: d.version,
  stages: d.stages.map((x) => ({ id: x.id, name: x.name, color_key: x.color_key, done: x.done })),
  fields: d.fields.map((x) => ({
    id: x.id,
    name: x.name,
    type: x.type,
    required: x.required,
    ...(x.options ? { options: x.options } : {}),
    ...(x.role ? { role: x.role } : {}),
  })),
});

export async function startKit(): Promise<Kit> {
  const s = await startSettings(["ledger-def"]);
  const allow: Kit["allow"] = (w, who) =>
    s.f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id, scope_id) values ($1, $2, 'ledger_definitions', 'edit', null)",
      [w.tenantId, who.id],
    );
  const group: Kit["group"] = (w, name, color, position = 0) =>
    s.one(
      "insert into scopes (tenant_id, parent_id, layer_id, name, color, position) select tenant_id, id, layer_id, $2, $3, $4 from scopes where id = $1 returning id",
      [w.rootScope, name, color, position],
    );
  const world: Kit["world"] = async (label) => {
    const w = await s.world(label);
    await allow(w, w.admin);
    return w;
  };
  const read: Kit["read"] = (who) => s.call(who, "GET", BASE);
  const add: Kit["add"] = (w, body, who = w.admin) => s.call(who, "POST", BASE, body);
  const save: Kit["save"] = (w, id, body, who = w.admin) => s.call(who, "PATCH", `${BASE}/${id}`, body);
  const ask: Kit["ask"] = (who) => s.call(who, "POST", `${BASE}/ask`, {});
  const fills: Kit["fills"] = (who) => s.call(who, "GET", `${BASE}/fills`);
  const report: Kit["report"] = (who, id, body) => s.call(who, "POST", `${BASE}/fills/${id}`, body);
  const defOf: Kit["defOf"] = async (r) => ((await s.json(r)).data ?? {}) as Def;
  const codeOf: Kit["codeOf"] = async (r) => (await s.json(r))["code"];
  const board: Kit["board"] = async (who) => {
    const b = await s.json(await read(who));
    return { defs: (b.data ?? []) as Def[], meta: (b["meta"] ?? {}) as Json };
  };
  const find: Kit["find"] = async (who, id) => (await board(who)).defs.find((d) => d.id === id);
  const audits: Kit["audits"] = (w, action, id) =>
    s.n("select count(*) as n from audit_events where tenant_id = $1 and action = $2 and target_id = $3", [
      w.tenantId,
      action,
      id,
    ]);
  const deals: Kit["deals"] = async (w, scope, name = "案件") =>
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
  const record: Kit["record"] = (_w, d, stageId, data) =>
    s.one(
      `insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, data, seq_no)
       select tenant_id, scope_id, id, $2, $3::jsonb,
              (select coalesce(max(seq_no), 0) + 1 from ledger_records where definition_id = $1)
         from ledger_definitions where id = $1 returning id`,
      [d.id, stageId, JSON.stringify(data)],
    );
  const dataOf: Kit["dataOf"] = async (recordId) =>
    (await s.f.admin.query<{ data: Record<string, unknown> }>("select data from ledger_records where id = $1", [recordId]))
      .rows[0]!.data;
  const limit: Kit["limit"] = (w, key, value) =>
    s.f.admin.query("insert into ledger_limits (tenant_id, key, value) values ($1, $2, $3)", [w.tenantId, key, value]);
  return { s, allow, group, world, read, add, save, ask, fills, report, defOf, codeOf, board, find, audits, deals, record, dataOf, limit };
}
