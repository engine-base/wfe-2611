// 会社モデル（K-2020）の道具 2 つ。判定は口の側（管理者か・同じ版は 1 行だけ）に持ち、道具は口の答えをそのまま返す。
//   読む道具はカードを出さない（K-1606）。保存する道具は入力の欄が無く、確かめる中身が無いのでカードなし
import { toResult } from "../gate.js";
import type { JsonSchema, McpTool } from "../types.js";

const NO_INPUT: JsonSchema = { type: "object", properties: {}, additionalProperties: false };

export const tools: readonly McpTool[] = [
  {
    name: "get_company_model",
    title: "会社モデルを見る",
    description:
      "会社の定義の今（目標・台帳の形・組織・決まり・記憶）と、版の履歴・テンプレを読みます。管理者だけが呼べます。くり返すチケットは list_ticket_repeats、スキルは list_my_skills で読みます。",
    operationIds: ["getCompanyModel"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: NO_INPUT,
    run: async (_input, api, ctx) => toResult(await api("getCompanyModel"), ctx.openLink("/company-model")),
  },
  {
    name: "save_company_model_template",
    title: "いまの定義をテンプレとして保存する",
    description:
      "会社のいまの定義の写しを、テンプレとして保存します。同じ版をもう一度保存しても増えません。管理者だけが呼べます。",
    operationIds: ["saveCompanyModelTemplate"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: NO_INPUT,
    run: async (_input, api, ctx) => toResult(await api("saveCompanyModelTemplate"), ctx.openLink("/company-model")),
  },
];
