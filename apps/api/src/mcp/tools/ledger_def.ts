// K-2018：台帳の形の道具 6 つ（読む・台帳を足す・形を保存する・マネージャーに頼む・埋める頼みを読む・埋めた値を届ける）。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（判定を別に持たない・D-191.5）。
//   項目の種類・役の印・上限は表の行で決まる（増える）ので、ここに一覧も数も書かない。使える値は list_ledger_defs の meta で読む。
//   色だけは 16 色の決まった一覧（契約の COLOR_KEYS）なので enum で受ける。
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { toResult } from "../gate.js";
import type { ApiCall, JsonProp, McpTool } from "../types.js";

type In = Record<string, unknown>;

const COLOR_DESC = `色（16 色から：${COLOR_KEYS.map((k) => `${k}＝${COLOR_NAMES[k]}`).join("・")}）`;
const META = "使える値と上限は list_ledger_defs の meta（field_types・limits）で読む";

/** 入力から欄を除いた新しい物（道の id を体に入れない） */
const rest = (input: In, drop: string): In => Object.fromEntries(Object.entries(input).filter(([k]) => k !== drop));
/** 道の :id と、残りを体に */
const withId = (input: In): ApiCall => ({ params: { id: String(input["id"]) }, body: rest(input, "id") });

const STAGES: JsonProp = {
  type: "array",
  description: "段階を並べたい順に。id の在る行は今の段階を直し、無い行は足す",
  items: {
    type: "object",
    properties: {
      id: { type: "string", description: "今ある段階の id（uuid）。足す時は書かない" },
      name: { type: "string", description: "段階の名前" },
      color_key: { type: "string", description: COLOR_DESC, enum: [...COLOR_KEYS] },
      done: { type: "boolean", description: "true で終わりの段階" },
    },
    required: ["name", "color_key"],
    additionalProperties: false,
  },
};
const FIELDS: JsonProp = {
  type: "array",
  description: "項目を並べたい順に。id の在る行は今の項目を直し（種類は変えられない）、無い行は足す",
  items: {
    type: "object",
    properties: {
      id: { type: "string", description: "今ある項目の id（uuid）。足す時は書かない" },
      name: { type: "string", description: "項目の名前" },
      type: { type: "string", description: `項目の種類の key。${META}` },
      required: { type: "boolean", description: "true で必須" },
      options: { type: "array", description: "選び肢（選び肢を持つ種類の時だけ）", items: { type: "string" } },
      role: {
        type: "string",
        description: "役の印の key（title・sub・amount・owner など。種類が合う時だけ・台帳に 1 つ）",
      },
    },
    required: ["name", "type"],
    additionalProperties: false,
  },
};
const VIEW: Record<string, JsonProp> = {
  layouts: {
    type: "array",
    description: "出せる見え方（board＝カンバン・list＝リスト）。1〜2 個",
    items: { type: "string", enum: ["board", "list"] },
  },
  list_columns: {
    type: "array",
    description: "リストに出す項目の id（uuid）の並び。空＝全部の項目",
    items: { type: "string" },
  },
  summary: {
    type: "array",
    description: "台帳の上に出す要約（数える・足す）。計算は台帳の画面がする",
    items: {
      type: "object",
      properties: {
        label: { type: "string", description: "要約の名前" },
        calc: { type: "string", description: "count＝数える・sum＝金額の項目を合計する", enum: ["count", "sum"] },
        field_id: { type: "string", description: "sum の時だけ：金額の項目の id（uuid）" },
        stage_ids: { type: "array", description: "数える段階の id（uuid）。空＝全部の段階", items: { type: "string" } },
        month_field_id: { type: "string", description: "日付の項目の id（uuid）。その日付が今月の 1 件だけを数える" },
      },
      required: ["label", "calc"],
      additionalProperties: false,
    },
  },
};

export const tools: readonly McpTool[] = [
  {
    name: "list_ledger_defs",
    title: "台帳の形を読む",
    description:
      "見える台帳の全部（段階・項目・見え方・要約・埋めている頼み）を読む。meta に、形を変えられるか・項目の種類の一覧・上限が入る。",
    operationIds: ["listLedgerDefs"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => toResult(await api("listLedgerDefs"), ctx.openLink("/settings/ledgers")),
  },
  {
    name: "create_ledger_def",
    title: "台帳を足す",
    description: `台帳を 1 つ足す。scope_id を書かなければ会社の全部で使う台帳。同じグループに同じ名前は足せない。台帳の形を変える権限が要る。${META}。`,
    operationIds: ["createLedgerDef"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "台帳の名前" },
        scope_id: { type: "string", description: "置くグループの id（uuid）。書かなければ会社の全部で使う台帳" },
        stages: STAGES,
        fields: FIELDS,
        ...VIEW,
      },
      required: ["name"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("createLedgerDef", { body: input }), ctx.openLink("/settings/ledgers")),
  },
  {
    name: "update_ledger_def",
    title: "台帳の形を保存する",
    description: `台帳の今の形の全部（段階と項目）を渡して保存する。渡さなかった段階と項目は消える（消した項目の値は戻せない）。version は読んだ時の値。${META}。`,
    operationIds: ["updateLedgerDef"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "台帳の id（uuid）" },
        version: { type: "integer", description: "読んだ時の version（ほかの人が先に変えていたら断る）" },
        name: { type: "string", description: "台帳の名前（変える時だけ）" },
        stages: STAGES,
        fields: FIELDS,
        ...VIEW,
      },
      required: ["id", "version", "stages", "fields"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("updateLedgerDef", withId(input)), ctx.openLink("/settings/ledgers")),
  },
  {
    name: "ask_ledger_def_manager",
    title: "台帳の形をマネージャーに頼む",
    description: "台帳の形を変えられる人の鈴に、形を変えてほしいという頼みを送る。同じ日に送り直しても増えない。",
    operationIds: ["askLedgerDefManager"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) =>
      toResult(await api("askLedgerDefManager", { body: {} }), ctx.openLink("/settings/ledgers")),
  },
  {
    name: "list_ledger_fills",
    title: "埋める頼みを読む",
    description:
      "自分が足した項目のうち、過去の分をまだ埋め終えていない頼みを読む（台帳の名前・項目の key と種類つき）。",
    operationIds: ["listLedgerFills"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => toResult(await api("listLedgerFills"), ctx.openLink("/settings/ledgers")),
  },
  {
    name: "report_ledger_fill",
    title: "埋めた値を届ける",
    description:
      "足した項目の値を、過去の 1 件に入れる。空の 1 件にだけ入る（人が入れた値は上書きしない）。全部済んだら done を true にする。",
    operationIds: ["reportLedgerFill"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "頼みの id（uuid）" },
        values: {
          type: "array",
          description: "入れる値の並び。1 つは { record_id（1 件の id・uuid）, value（項目の種類に合う値） }",
          items: { type: "object" },
        },
        done: { type: "boolean", description: "true で、この頼みを済みにする" },
      },
      required: ["id", "values"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("reportLedgerFill", withId(input)), ctx.openLink("/settings/ledgers")),
  },
];
