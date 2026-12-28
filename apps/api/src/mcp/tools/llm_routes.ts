// K-2024 MCP の道具（5 個）：AI の動かし方を読む・保存する・上限に届いた知らせを片づける・会社の API キーを失効させる・キーが無効の知らせを片づける。
//   どれも口を中の呼び出し（api）で 1 回呼ぶだけ（判定・DB・外の口を別に持たない。断りの番号は口のまま）。
//   キーを預ける口 putLlmKey の道具は作らない：道具の入力は AI を通るので、キーの値を入力に持つ道具を 1 つも置かない（D-083.3）
import { toResult } from "../gate.js";
import type { JsonSchema, McpTool } from "../types.js";

const ADMIN_NOTE = "管理者だけが呼べます。";
const NONE: JsonSchema = { type: "object", properties: {}, additionalProperties: false };
const PROVIDER: JsonSchema = {
  type: "object",
  properties: {
    provider: {
      type: "string",
      description: "提供者の鍵（get_llm_routes の keys の provider）",
    },
  },
  required: ["provider"],
  additionalProperties: false,
};
// 長さ（1〜64 字）と在る道かは口が確かめる（道具の入力の型は字かどうかだけを持つ）
const ROUTE = { type: "string" } as const;
const providerOf = (input: Record<string, unknown>): Record<string, string> => ({
  provider: String(input["provider"]),
});

export const tools: readonly McpTool[] = [
  {
    name: "get_llm_routes",
    title: "AI の動かし方を読む",
    description: `このワークスペースの AI を動かす道・PC が閉じているときの道・会社の API キーの状態・今月の使用量と上限を読みます。キーの値は出ません。${ADMIN_NOTE}`,
    operationIds: ["getLlmRoutes"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: NONE,
    run: async (_input, api, ctx) => toResult(await api("getLlmRoutes"), ctx.openLink("/settings/llm")),
  },
  {
    name: "update_llm_routes",
    title: "AI の動かし方を保存する",
    description: `AI を動かす道と、PC が閉じているときの道を保存します。選べる道の鍵は get_llm_routes の routes・offline_routes の key です。${ADMIN_NOTE}`,
    operationIds: ["updateLlmRoutes"],
    readOnly: false,
    destructive: false,
    card: null,
    group: "settings_write",
    inputSchema: {
      type: "object",
      properties: {
        default_route: { ...ROUTE, description: "AI を動かす道の鍵" },
        offline_route: { ...ROUTE, description: "PC が閉じているときの道の鍵" },
      },
      required: ["default_route", "offline_route"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("updateLlmRoutes", { body: input }), ctx.openLink("/settings/llm")),
  },
  {
    name: "acknowledge_llm_overage",
    title: "上限に届いた知らせを片づける",
    description: `運営マネージドが今月の上限に届いた知らせを片づけます。上限に届いた運営マネージドの AI は止まったままです。${ADMIN_NOTE}`,
    operationIds: ["ackLlmOverage"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: NONE,
    run: async (_input, api, ctx) => toResult(await api("ackLlmOverage"), ctx.openLink("/settings/llm")),
  },
  {
    name: "revoke_llm_key",
    title: "会社の API キーを失効させる",
    description: `預けてある会社の API キーを失効させます。元には戻せません（使うには Kaname の画面で預け直します）。${ADMIN_NOTE}`,
    operationIds: ["revokeLlmKey"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: PROVIDER,
    run: async (input, api, ctx) =>
      toResult(await api("revokeLlmKey", { params: providerOf(input) }), ctx.openLink("/settings/llm")),
  },
  {
    name: "acknowledge_llm_key_alert",
    title: "キーが無効の知らせを片づける",
    description: `会社の API キーが無効になった知らせを片づけます。新しいキーを預けるのは Kaname の画面で行います。${ADMIN_NOTE}`,
    operationIds: ["ackLlmKeyAlert"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: PROVIDER,
    run: async (input, api, ctx) =>
      toResult(await api("ackLlmKeyAlert", { params: providerOf(input) }), ctx.openLink("/settings/llm")),
  },
];
