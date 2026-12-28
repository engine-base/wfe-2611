// K-2054：仮説と施策・自分の目標・ふりかえりの道具 13（読む・足す・直す・採る・判定を残す・施策・チケットにする・自分のAI に頼む・見せる相手）。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（判定を別に持たない・D-191.5）。
//   目標の木を読む・実績を入れる道具は K-2053。PC が答えを返す口の道具は作らない
import { toResult } from "../gate.js";
import type { ApiCall, JsonProp, McpTool } from "../types.js";

type In = Record<string, unknown>;

const HYP: JsonProp = { type: "string", description: "仮説の id（uuid）。list_hypotheses で読む" };
const MEASURE: JsonProp = { type: "string", description: "施策の id（uuid）。list_hypotheses の measures で読む" };
const VERSION: JsonProp = { type: "integer", description: "読んだ時の version（ほかの人が先に変えていたら断る）" };
const GOAL: JsonProp = { type: "string", description: "つなぐ目標の id（uuid）。終えていない、自分に見える目標" };
const OWNER: JsonProp = {
  type: "string",
  description: "担当の人か AI社員の id（uuid）。list_hypotheses の people で読む",
};
const text = (description: string): JsonProp => ({ type: "string", description, nullable: true });
const num = (description: string): JsonProp => ({ type: "number", description, nullable: true });
const yen = (what: string): JsonProp => ({
  type: "integer",
  description: `${what}（円・0 以上の整数）`,
  nullable: true,
});
const day = (what: string): JsonProp => ({ type: "string", description: `${what}（YYYY-MM-DD）`, nullable: true });

const HYP_FIELDS: Record<string, JsonProp> = {
  title: { type: "string", description: "仮説（1〜200 字）" },
  need: text("解く課題（200 字まで）"),
  reason: text("なぜそう考えたか（2000 字まで）"),
  metric: text("見る数字の名前（60 字まで）"),
  unit: text("見る数字の単位（20 字まで）"),
  baseline: num("今の数"),
  target: num("目標の数"),
  judge_on: day("判定する日"),
  owner_id: OWNER,
};
const MEASURE_FIELDS: Record<string, JsonProp> = {
  title: { type: "string", description: "試すこと（1〜200 字）" },
  owner_id: OWNER,
  budget_yen: yen("予算"),
  cost_yen: yen("使ったお金"),
  starts_on: day("始める日"),
  ends_on: day("終える日"),
};
const STEPS: JsonProp = {
  type: "array",
  description: "手順の題の並び（20 個まで）。仮説を採った時に、1 つずつチケットになる",
  items: { type: "string" },
};

const byId = (input: In, key: string): ApiCall => ({
  params: { id: String(input[key]) },
  body: Object.fromEntries(Object.entries(input).filter(([k]) => k !== key)),
});
const PAGE = "/hypotheses";
const schema = (properties: Record<string, JsonProp>, required: readonly string[]): McpTool["inputSchema"] => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const VIEW = { readOnly: true, destructive: false, group: "view", card: null } as const;
const CREATE = { readOnly: false, destructive: false, group: "create", card: null } as const;
const UPDATE = { readOnly: false, destructive: false, group: "update", card: null } as const;

export const tools: readonly McpTool[] = [
  {
    ...VIEW,
    name: "list_hypotheses",
    title: "仮説と施策を読む",
    description:
      "自分に見える目標に付いた仮説を、施策（予算・使ったお金・期間・チケット）と判定の記録つきで読む。効き目は 今 → 目標 のうち動いた割合（-100〜100）。担当に選べる人は people に入る。",
    operationIds: ["listHypotheses"],
    inputSchema: schema({}, []),
    run: async (_input, api, ctx) => toResult(await api("listHypotheses", {}), ctx.openLink(PAGE)),
  },
  {
    ...CREATE,
    name: "create_hypothesis",
    title: "仮説を足す",
    description: "目標に仮説を 1 つ足す（候補として置く。採るまで何も動かない）。measure を渡すと施策も一緒に足す。",
    operationIds: ["createHypothesis"],
    inputSchema: schema(
      {
        goal_id: GOAL,
        ...HYP_FIELDS,
        measure: {
          type: "object",
          description: "一緒に足す施策",
          properties: { ...MEASURE_FIELDS, steps: STEPS },
          required: ["title"],
          additionalProperties: false,
        },
      },
      ["goal_id", "title"],
    ),
    run: async (input, api, ctx) => toResult(await api("createHypothesis", { body: input }), ctx.openLink(PAGE)),
  },
  {
    ...UPDATE,
    name: "update_hypothesis",
    title: "仮説を直す",
    description:
      "仮説の、渡した欄だけを直す。goal_id を渡すとつなぐ目標を付け替える。状態は set_hypothesis_status で替える。",
    operationIds: ["updateHypothesis"],
    inputSchema: schema(
      { hypothesis_id: HYP, version: VERSION, goal_id: GOAL, ...HYP_FIELDS, learned: text("学び（2000 字まで）") },
      ["hypothesis_id", "version"],
    ),
    run: async (input, api, ctx) =>
      toResult(await api("updateHypothesis", byId(input, "hypothesis_id")), ctx.openLink(PAGE)),
  },
  {
    ...UPDATE,
    name: "set_hypothesis_status",
    title: "仮説を採る・やめる・戻す",
    description:
      "adopt＝候補を採る（施策の手順がチケットになる）・drop＝やめる（消さずに残る）・reopen＝やめた物や判定した物をもう一度試す。meta.made に出来たチケットの id が入る。",
    operationIds: ["setHypothesisStatus"],
    inputSchema: schema(
      {
        hypothesis_id: HYP,
        version: VERSION,
        action: { type: "string", description: "adopt・drop・reopen", enum: ["adopt", "drop", "reopen"] },
      },
      ["hypothesis_id", "version", "action"],
    ),
    run: async (input, api, ctx) =>
      toResult(await api("setHypothesisStatus", byId(input, "hypothesis_id")), ctx.openLink(PAGE)),
  },
  {
    ...UPDATE,
    name: "record_hypothesis_result",
    title: "仮説の判定を残す",
    description: "採った仮説が効いたかを残す。測った数を渡すと効き目は Kaname が数える。前の判定は消えない。",
    operationIds: ["recordHypothesisResult"],
    inputSchema: schema(
      {
        hypothesis_id: HYP,
        version: VERSION,
        verdict: {
          type: "string",
          description: "worked＝効いた・failed＝効かなかった・unknown＝分からない",
          enum: ["worked", "failed", "unknown"],
        },
        value: num("測った数"),
        confidence: { type: "string", description: "確度（low・middle・high）", enum: ["low", "middle", "high"] },
        sample_size: { type: "integer", description: "母数", nullable: true },
        note: text("学び（2000 字まで）"),
        next_judge_on: day("次に判定する日"),
      },
      ["hypothesis_id", "version", "verdict"],
    ),
    run: async (input, api, ctx) =>
      toResult(await api("recordHypothesisResult", byId(input, "hypothesis_id")), ctx.openLink(PAGE)),
  },
  {
    ...CREATE,
    name: "create_hypothesis_measure",
    title: "施策を足す",
    description: "仮説に施策（試すこと・予算・期間・担当・手順）を足す。",
    operationIds: ["createHypothesisMeasure"],
    inputSchema: schema({ hypothesis_id: HYP, ...MEASURE_FIELDS, steps: STEPS }, ["hypothesis_id", "title"]),
    run: async (input, api, ctx) =>
      toResult(await api("createHypothesisMeasure", byId(input, "hypothesis_id")), ctx.openLink(PAGE)),
  },
  {
    ...UPDATE,
    name: "update_hypothesis_measure",
    title: "施策を直す",
    description: "施策の、渡した欄だけを直す（予算・使ったお金・期間・担当・題）。version は施策の version。",
    operationIds: ["updateHypothesisMeasure"],
    inputSchema: schema({ measure_id: MEASURE, version: VERSION, ...MEASURE_FIELDS }, ["measure_id", "version"]),
    run: async (input, api, ctx) =>
      toResult(await api("updateHypothesisMeasure", byId(input, "measure_id")), ctx.openLink(PAGE)),
  },
  {
    ...CREATE,
    name: "create_measure_ticket",
    title: "施策にチケットを足す",
    description: "採った仮説の施策に、チケットを 1 つ作って付ける。担当を書かなければ施策の担当になる。",
    operationIds: ["createMeasureTicket"],
    inputSchema: schema(
      {
        measure_id: MEASURE,
        title: { type: "string", description: "チケットの題（1〜200 字）" },
        assignee_id: { ...OWNER, nullable: true },
        due_on: day("期限"),
      },
      ["measure_id", "title"],
    ),
    run: async (input, api, ctx) =>
      toResult(await api("createMeasureTicket", byId(input, "measure_id")), ctx.openLink(PAGE)),
  },
  {
    ...CREATE,
    name: "request_hypothesis_ideas",
    title: "仮説の案を自分のAI に頼む",
    description:
      "自分の PC の自分のAI に、目標に届くための仮説の案を頼む。出来た案は候補として list_hypotheses に並ぶ（採るまで動かない）。PC がつながっていないと断る。",
    operationIds: ["requestHypothesisIdeas"],
    inputSchema: schema(
      { goal_id: { ...GOAL, description: `${GOAL.description}。書かなければ見える目標の全部から` } },
      [],
    ),
    run: async (input, api, ctx) => toResult(await api("requestHypothesisIdeas", { body: input }), ctx.openLink(PAGE)),
  },
  {
    ...VIEW,
    name: "get_my_progress",
    title: "自分の目標の進みを読む",
    description:
      "自分に見える目標の行（mine が true なら自分の目標）と、自分が担当で目標に結んだチケットを読む。閲覧のみの人には、渡された案件だけを返す。",
    operationIds: ["getMyProgress"],
    inputSchema: schema({}, []),
    run: async (_input, api, ctx) => toResult(await api("getMyProgress", {}), ctx.openLink("/my-progress")),
  },
  {
    ...VIEW,
    name: "get_review",
    title: "ふりかえりを読む",
    description:
      "終わった期間ごとに、目標と実績の差・達成と未達の数・検証した仮説・未達の繰り越しと、自分のAI の読みを読む。見せると決めた役の人だけが読める。",
    operationIds: ["getReview"],
    inputSchema: schema({}, []),
    run: async (_input, api, ctx) => toResult(await api("getReview", {}), ctx.openLink("/review")),
  },
  {
    ...CREATE,
    name: "request_review_reading",
    title: "ふりかえりの読みを自分のAI に頼む",
    description: "自分の PC の自分のAI に、その期間の差分と要因を書いてもらう。key は get_review の periods の key。",
    operationIds: ["requestReviewReading"],
    inputSchema: schema({ key: { type: "string", description: "ふりかえりの期間の鍵" } }, ["key"]),
    run: async (input, api, ctx) =>
      toResult(await api("requestReviewReading", { body: input }), ctx.openLink("/review")),
  },
  {
    ...UPDATE,
    name: "set_review_shares",
    title: "ふりかえりを見せる相手を決める",
    description:
      "期間ごとに、グループの長・担当者・閲覧のみの人に見せるかを決める。管理者だけ。version は get_review の shares.version。",
    operationIds: ["setReviewShares"],
    inputSchema: schema(
      {
        version: VERSION,
        items: {
          type: "array",
          description: "期間ごとの見せる相手",
          items: {
            type: "object",
            properties: {
              key: { type: "string", description: "期間の鍵" },
              manager: { type: "boolean", description: "グループの長に見せる" },
              member: { type: "boolean", description: "担当者に見せる（自分の分だけ）" },
              viewer: { type: "boolean", description: "閲覧のみの人に見せる" },
            },
            required: ["key", "manager", "member", "viewer"],
            additionalProperties: false,
          },
        },
      },
      ["version", "items"],
    ),
    run: async (input, api, ctx) => toResult(await api("setReviewShares", { body: input }), ctx.openLink("/review")),
  },
];
