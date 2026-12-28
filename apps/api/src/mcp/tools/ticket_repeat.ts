// K-2022：チケットのくり返しと使うスキルの道具 5 つ（読む・一覧・決める・止める・使うスキルを選ぶ）。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（判定を別に持たない・D-191.5）。
//   くり返し方の種類・曜日・休みの日の扱いの値は口の契約が決める（ここに値の一覧を持たない＝口が増やせば道具も通る）
import { toResult } from "../gate.js";
import type { JsonProp, McpTool } from "../types.js";

type In = Record<string, unknown>;

const TICKET_ID: JsonProp = { type: "string", description: "チケットの id（uuid）" };
const VERSION: JsonProp = {
  type: "integer",
  description: "読んだ時の version（get_ticket_repeat の data.version。古いと断られる）",
};
/** 道の :id（チケットの id） */
const idOf = (input: In): { id: string } => ({ id: String(input["ticket_id"]) });
/** 開く先（そのチケットのくり返しの頁） */
const pageOf = (input: In): string => `/tickets/${String(input["ticket_id"])}/repeat`;
/** 入力から ticket_id を除いた残り（口の体） */
const bodyOf = (input: In): In => Object.fromEntries(Object.entries(input).filter(([key]) => key !== "ticket_id"));

export const tools: readonly McpTool[] = [
  {
    name: "get_ticket_repeat",
    title: "チケットのくり返しを読む",
    description:
      "チケットのくり返しの決まり（くり返し方・時刻・いつから・いつまで・休みの日の扱い）・次に動く日時・これまで動いた回・使うスキルを読む。決めた事が無いチケットは on false と version 0 が返る。",
    operationIds: ["getTicketRepeat"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: { ticket_id: TICKET_ID },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("getTicketRepeat", { params: idOf(input) }), ctx.openLink(pageOf(input))),
  },
  {
    name: "list_ticket_repeats",
    title: "くり返すチケットを読む",
    description:
      "見えるチケットのうち、くり返しを入れている物の決まりと次に動く日時を読む（止めている物も入る・切った物は入らない）。",
    operationIds: ["listTicketRepeats"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => toResult(await api("listTicketRepeats"), ctx.openLink("/tickets")),
  },
  {
    name: "set_ticket_repeat",
    title: "チケットのくり返しを決める",
    description:
      "チケットのくり返しを入れる・直す（on true）か、切る（on false・決めた中身は残る）。動かす人は保存した人になる。on true では unit・time・from_on・holiday が要り、unit が weekly なら weekdays、monthly なら month_day、interval なら interval_n と interval_unit が要る。",
    operationIds: ["setTicketRepeat"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        on: { type: "boolean", description: "true でくり返す・false で切る" },
        version: VERSION,
        unit: { type: "string", description: "くり返し方（daily・weekly・monthly・interval）" },
        weekdays: {
          type: "array",
          items: { type: "integer" },
          description: "曜日（0＝日〜6＝土）。unit が weekly の時",
        },
        month_day: { type: "string", description: "日にち（1〜31 か last）。unit が monthly の時" },
        interval_n: { type: "integer", description: "何日・何週ごとか。unit が interval の時" },
        interval_unit: { type: "string", description: "day か week。unit が interval の時" },
        time: { type: "string", description: "動かす時刻（HH:MM・日本時間）" },
        from_on: { type: "string", description: "いつから（YYYY-MM-DD）" },
        until_on: { type: "string", description: "いつまで（YYYY-MM-DD）。決めないなら null" },
        holiday: { type: "string", description: "休みの日の扱い（run・prev・next・skip）" },
      },
      required: ["ticket_id", "on", "version"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("setTicketRepeat", { params: idOf(input), body: bodyOf(input) }), ctx.openLink(pageOf(input))),
  },
  {
    name: "pause_ticket_repeat",
    title: "チケットのくり返しを止める・再開する",
    description:
      "くり返しを一時的に止める（paused true）・再開する（paused false）。決めた中身は変わらない。くり返していないチケットには使えない。",
    operationIds: ["pauseTicketRepeat"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        paused: { type: "boolean", description: "true で止める・false で再開する" },
        version: VERSION,
      },
      required: ["ticket_id", "paused", "version"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("pauseTicketRepeat", { params: idOf(input), body: bodyOf(input) }),
        ctx.openLink(pageOf(input)),
      ),
  },
  {
    name: "set_ticket_skill",
    title: "チケットで使うスキルを選ぶ",
    description:
      "AI がこのチケットを進める時に使うスキルを 1 つ選ぶ。外す（人がやる）時は skill_id に null。選べるのは今のワークスペースで使えるスキルだけ（list_my_skills の data の id）。",
    operationIds: ["setTicketSkill"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        skill_id: { type: "string", nullable: true, description: "スキルの id（uuid）。外す時は null" },
      },
      required: ["ticket_id", "skill_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("setTicketSkill", { params: idOf(input), body: { skill_id: input["skill_id"] ?? null } }),
        ctx.openLink(pageOf(input)),
      ),
  },
];
