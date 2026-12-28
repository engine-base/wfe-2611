// K-2021：スキルの道具 5 つ（読む・自分のAI で使うかを切り替える・全員に使わせないを切り替える・最近使ったチケットを読む・使ったと残す）。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（判定を別に持たない・D-191.5）。
//   どのスキルが在るか・使えるかは口の答えで決まる（運営が配る・増える）ので、ここにスキルの一覧も数も書かない。
//   運営の配る口（作る・版を出す・プランで配る）の道具は足さない（運営の口は MCP から呼べない）
import { toResult } from "../gate.js";
import type { JsonProp, McpTool } from "../types.js";

type In = Record<string, unknown>;

const PAGE = "/ai/skills";
const SKILL_ID: JsonProp = { type: "string", description: "スキルの id（uuid）。list_my_skills の data の id" };
/** 道の :id（スキルの id） */
const idOf = (input: In): { id: string } => ({ id: String(input["skill_id"]) });

export const tools: readonly McpTool[] = [
  {
    name: "list_my_skills",
    title: "スキルを読む",
    description:
      "今のワークスペースに配られたスキルの全部を読む（何をするか・外に出る時に承認が要るか・操作する外部サービス・版・自分のAI で使うか・全員に使わせないか）。meta に、数・使っている数・全員の切り替えができるかが入る。",
    operationIds: ["listMySkills"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => toResult(await api("listMySkills"), ctx.openLink(PAGE)),
  },
  {
    name: "set_my_skill_use",
    title: "スキルを自分のAI で使うかを切り替える",
    description:
      "スキルを、自分のAI で使う・使わないに切り替える。管理者が全員に使わせないにしたスキルと、要るログイン情報を預けていないスキルは、使うにできない。",
    operationIds: ["updateMySkill"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { skill_id: SKILL_ID, use: { type: "boolean", description: "true で使う・false で使わない" } },
      required: ["skill_id", "use"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("updateMySkill", { params: idOf(input), body: { use: input["use"] } }), ctx.openLink(PAGE)),
  },
  {
    name: "set_workspace_skill_off",
    title: "スキルを全員に使わせないを切り替える",
    description:
      "スキルを、ワークスペースの全員に使わせない・使わせるに切り替える（管理者だけ）。1 人ずつが入れた「使う」の値は消えない。",
    operationIds: ["updateWorkspaceSkill"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        skill_id: SKILL_ID,
        off: { type: "boolean", description: "true で全員に使わせない・false で使わせる" },
      },
      required: ["skill_id", "off"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("updateWorkspaceSkill", { params: idOf(input), body: { off: input["off"] } }),
        ctx.openLink(PAGE),
      ),
  },
  {
    name: "list_my_skill_runs",
    title: "スキルを最近使ったチケットを読む",
    description: "自分のAI がそのスキルを使ったチケットの記録を、新しい順に読む（見えるチケットの分だけ）。",
    operationIds: ["listMySkillRuns"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { skill_id: SKILL_ID, limit: { type: "integer", description: "読む件数（省くと口の既定の件数）" } },
      required: ["skill_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("listMySkillRuns", {
          params: idOf(input),
          ...(input["limit"] === undefined ? {} : { query: { limit: String(input["limit"]) } }),
        }),
        ctx.openLink(PAGE),
      ),
  },
  {
    name: "use_my_skill",
    title: "スキルを使ったと残す",
    description:
      "自分のAI がスキルをチケットに使った事を残す。使うにしていないスキル・全員に使わせないのスキル・要るログイン情報を預けていないスキルには残せない。",
    operationIds: ["recordMySkillRun"],
    readOnly: false,
    destructive: false,
    group: "run",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        skill_id: SKILL_ID,
        ticket_id: { type: "string", description: "使ったチケットの id（uuid）" },
        note: { type: "string", description: "何をしたか（短い 1 文）" },
      },
      required: ["skill_id", "ticket_id", "note"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("recordMySkillRun", {
          params: idOf(input),
          body: { ticket_id: input["ticket_id"], note: input["note"] },
        }),
        ctx.openLink(PAGE),
      ),
  },
];
