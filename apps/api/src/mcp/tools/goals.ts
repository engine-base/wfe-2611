// K-2053：目標の道具 17（読む・作る・直す・実績を入れる／取り消す・単位・配る・答える・層の決まり・版を読む・改訂・案で配る・終える・チケットの行き先・自分のAI に頼む）。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（判定を別に持たない・D-191.5）。
//   PC が呼ぶ口（submitGoalAiResult・auth device）の道具は作らない
import { toResult } from "../gate.js";
import type { ApiCall, JsonProp, McpTool } from "../types.js";

type In = Record<string, unknown>;
type Props = Record<string, JsonProp>;

const GOAL: JsonProp = { type: "string", description: "目標の id（uuid）。list_goals の rows で読む" };
const VERSION: JsonProp = { type: "integer", description: "読んだ時の version（ほかの人が先に変えていたら断る）" };
const text = (description: string): JsonProp => ({ type: "string", description, nullable: true });
const uuid = (what: string): JsonProp => ({ type: "string", description: `${what}の id（uuid）`, nullable: true });
const PERIOD: Props = {
  target_value: { type: "number", description: "目標値（0 以上）。null で決めない", nullable: true },
  unit: text("単位の名前か記号（20 字まで）。list_goals の units に無い名前は、その名前の単位を足す"),
  period_start: text("始まりの日（YYYY-MM-DD）"),
  period_end: text("終わりの日（YYYY-MM-DD）"),
};
const LINK: Props = {
  rollup_kind: {
    type: "string",
    description: "上の目標への積み上がり方（sum＝足す・avg＝平均する・convert＝割合を掛けて足す・none＝足さない）",
    enum: ["sum", "avg", "convert", "none"],
    nullable: true,
  },
  factor: { type: "number", description: "convert の時に掛ける割合（0 より大きい数）", nullable: true },
  note: text("つなぎの説明（200 字まで）"),
};
const ACTUAL: Props = {
  actual_from: {
    type: "string",
    description: "実績の数え方（manual＝人が入れる・tickets＝結んだチケットの完了を数える）",
    enum: ["manual", "tickets"],
  },
  entry_mode: {
    type: "string",
    description: "入れた実績の読み方（add＝足していく・latest＝いちばん新しい値）",
    enum: ["add", "latest"],
  },
};
const HAND: JsonProp = {
  type: "string",
  description: "渡し方（agree＝相手の合意を取る・direct＝そのまま渡す）",
  enum: ["agree", "direct"],
};
const SHOW: JsonProp = {
  type: "string",
  description: "見せる相手（top＝経営層・owner＝本人・managers＝マネージャー・group＝そのグループ・all＝全員）",
  enum: ["top", "managers", "group", "owner", "all"],
};
const rowsOf = (description: string, properties: Props, required: readonly string[]): JsonProp => ({
  type: "array",
  description,
  items: { type: "object", properties, required, additionalProperties: false },
});

const byId = (input: In): ApiCall => ({
  params: { id: String(input["goal_id"]) },
  body: Object.fromEntries(Object.entries(input).filter(([k]) => k !== "goal_id")),
});
const onlyId = (input: In, key = "goal_id"): ApiCall => ({ params: { id: String(input[key]) } });
const schema = (properties: Props, required: readonly string[] = []): McpTool["inputSchema"] => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const LIST = "/goals";
const at = (input: In, page: string): string => `${LIST}/${String(input["goal_id"])}/${page}`;
const VIEW = { readOnly: true, destructive: false, group: "view", card: null } as const;
const CREATE = { readOnly: false, destructive: false, group: "create", card: null } as const;
const UPDATE = { readOnly: false, destructive: false, group: "update", card: null } as const;
const UNDO = { ...UPDATE, destructive: true } as const;

export const tools: readonly McpTool[] = [
  {
    ...VIEW,
    name: "list_goals",
    title: "目標の木を読む",
    description:
      "自分に見える目標を、上の目標の後に下の目標の順で読む（rows：目標値・実績・割合・まだ配っていない分・持ち主・期間・version）。グループ・単位・結んだチケット・どの目標にもつながっていないチケットも入る。",
    operationIds: ["listGoals"],
    inputSchema: schema({}),
    run: async (_input, api, ctx) => toResult(await api("listGoals"), ctx.openLink(LIST)),
  },
  {
    ...VIEW,
    name: "get_goal_trend",
    title: "目標 1 本の実績の動きを読む",
    description: "目標の期の頭からの積み上がり・月ごとの実績・入れた実績の記録を読む。",
    operationIds: ["getGoalTrend"],
    inputSchema: schema({ goal_id: GOAL }, ["goal_id"]),
    run: async (input, api, ctx) => toResult(await api("getGoalTrend", onlyId(input)), ctx.openLink(LIST)),
  },
  {
    ...CREATE,
    name: "create_goal",
    title: "目標を作る",
    description:
      "目標を 1 本作る。owner_kind は scope（会社かグループ・owner_scope_id を付ける）・member（人・略すと自分）・ai（自分のAI）。parent_id を付けると上の目標につなぐ。直せる所にだけ作れる。",
    operationIds: ["createGoal"],
    inputSchema: schema(
      {
        title: { type: "string", description: "目標の題（1〜80 字）" },
        owner_kind: { type: "string", description: "持ち主の種類", enum: ["scope", "member", "ai"] },
        owner_scope_id: uuid("会社かグループ"),
        owner_member_id: uuid("人"),
        parent_id: uuid("上の目標"),
        why: text("なぜこの目標か（1000 字まで）"),
        ...PERIOD,
        ...ACTUAL,
        ...LINK,
      },
      ["title"],
    ),
    run: async (input, api, ctx) => toResult(await api("createGoal", { body: input }), ctx.openLink(LIST)),
  },
  {
    ...UPDATE,
    name: "update_goal",
    title: "目標の題・訳・つなぎ・見せる相手を直す",
    description:
      "渡した欄だけ変わる。数・期間・単位は revise_goal で変える（前の版が残る）。parent_id を null にすると上の目標から外す。",
    operationIds: ["updateGoal"],
    inputSchema: schema(
      {
        goal_id: GOAL,
        version: VERSION,
        title: { type: "string", description: "目標の題（1〜80 字）" },
        why: text("なぜこの目標か（1000 字まで）"),
        parent_id: uuid("上の目標"),
        hand_mode: { ...HAND, nullable: true },
        show_to: { ...SHOW, nullable: true },
        ...ACTUAL,
        ...LINK,
      },
      ["goal_id", "version"],
    ),
    run: async (input, api, ctx) => toResult(await api("updateGoal", byId(input)), ctx.openLink(LIST)),
  },
  {
    ...CREATE,
    name: "record_goal_actual",
    title: "目標に実績を入れる",
    description: "目標に実績を 1 行入れる。上の目標にも積み上がる。今日より先の日は入れられない。",
    operationIds: ["recordGoalActual"],
    inputSchema: schema(
      {
        goal_id: GOAL,
        occurred_on: { type: "string", description: "実績の日（YYYY-MM-DD）" },
        value: { type: "number", description: "実績の数（減らす時は負の数）" },
        note: text("メモ（400 字まで）"),
      },
      ["goal_id", "occurred_on", "value"],
    ),
    run: async (input, api, ctx) => toResult(await api("recordGoalActual", byId(input)), ctx.openLink(LIST)),
  },
  {
    ...UNDO,
    name: "remove_goal_actual",
    title: "目標に入れた実績を取り消す",
    description: "入れた実績の 1 行を取り消す。積み上げた数から外れる。",
    operationIds: ["removeGoalActual"],
    inputSchema: schema(
      { entry_id: { type: "string", description: "実績の記録の id（uuid）。get_goal_trend の entries で読む" } },
      ["entry_id"],
    ),
    run: async (input, api, ctx) =>
      toResult(await api("removeGoalActual", onlyId(input, "entry_id")), ctx.openLink(LIST)),
  },
  {
    ...CREATE,
    name: "create_goal_unit",
    title: "目標の単位を足す",
    description: "目標で使う単位（件・円・時間 など）を足す。同じ名前か記号の単位が在れば断る。",
    operationIds: ["createGoalUnit"],
    inputSchema: schema(
      {
        label: { type: "string", description: "単位の名前（1〜20 字）" },
        symbol: text("記号（20 字まで）。略すと名前と同じ"),
        decimals: { type: "integer", description: "小数の桁（0〜6）。略すと 0" },
      },
      ["label"],
    ),
    run: async (input, api, ctx) => toResult(await api("createGoalUnit", { body: input }), ctx.openLink(LIST)),
  },
  {
    ...VIEW,
    name: "get_goal_allocation",
    title: "目標の配分を読む",
    description:
      "目標を配れる先（receivers：グループ・人・自分のAI）と、いま配っている数・合意・渡し方・見せる相手の決まりを読む。",
    operationIds: ["getGoalAllocation"],
    inputSchema: schema({ goal_id: GOAL }, ["goal_id"]),
    run: async (input, api, ctx) =>
      toResult(await api("getGoalAllocation", onlyId(input)), ctx.openLink(at(input, "allocation"))),
  },
  {
    ...UPDATE,
    name: "allocate_goal",
    title: "目標を配る",
    description:
      "目標を配る。渡した先だけが変わり、value を null にすると配るのをやめる（その目標は終わる）。合意を取る相手には待ちの形で渡り、受けるまで前の数のまま。",
    operationIds: ["allocateGoal"],
    inputSchema: schema(
      {
        goal_id: GOAL,
        alloc_version: { type: "integer", description: "get_goal_allocation で読んだ alloc_version" },
        rows: rowsOf(
          "配る先と数（同じ先は 1 回）",
          {
            key: { type: "string", description: "配る先の鍵。get_goal_allocation の receivers の key" },
            value: { type: "number", description: "配る数（0 以上）。null は配るのをやめる", nullable: true },
          },
          ["key", "value"],
        ),
      },
      ["goal_id", "alloc_version", "rows"],
    ),
    run: async (input, api, ctx) =>
      toResult(await api("allocateGoal", byId(input)), ctx.openLink(at(input, "allocation"))),
  },
  {
    ...UPDATE,
    name: "answer_goal_allocation",
    title: "配られた目標を受ける・断る",
    description: "合意を待っている目標に答える。受けると配られた数になり、断ると前の数のまま。配られた本人だけ。",
    operationIds: ["answerGoalAllocation"],
    inputSchema: schema(
      {
        goal_id: GOAL,
        answer: { type: "string", description: "agree＝受ける・decline＝断る", enum: ["agree", "decline"] },
      },
      ["goal_id", "answer"],
    ),
    run: async (input, api, ctx) => toResult(await api("answerGoalAllocation", byId(input)), ctx.openLink(LIST)),
  },
  {
    ...UPDATE,
    name: "set_goal_layer_rule",
    title: "目標の層の決まり（見せる相手・渡し方）を変える",
    description:
      "層ごとの決まりを変える。鍵と version は get_goal_allocation の visibility・modes で読む。渡した欄だけ変わる。",
    operationIds: ["setGoalLayerRule"],
    inputSchema: schema(
      {
        key: { type: "string", description: "決まりの鍵（visibility か modes の key）" },
        version: { type: "integer", description: "読んだ時の version（まだ決まりが無い時は 0）" },
        show_to: SHOW,
        down: {
          type: "string",
          description: "下のどこまで見せるか",
          enum: ["all", "groups", "members", "ai", "none"],
        },
        side: { type: "string", description: "横のグループに見せるか", enum: ["show", "hide"] },
        hand_mode: HAND,
      },
      ["key", "version"],
    ),
    run: async (input, api, ctx) => toResult(await api("setGoalLayerRule", { body: input }), ctx.openLink(LIST)),
  },
  {
    ...VIEW,
    name: "get_goal_revision",
    title: "目標の版と、改訂の影響を読む",
    description:
      "目標の前の版・下の目標・結んだチケットと、数を変えた時に下の目標をいくつにするかの案（cascade）を読む。target を渡すと、その数で案を出す。",
    operationIds: ["getGoalRevision"],
    inputSchema: schema(
      { goal_id: GOAL, target: { type: "number", description: "試しに見る目標値（0 以上）。略すと今の数" } },
      ["goal_id"],
    ),
    run: async (input, api, ctx) =>
      toResult(
        await api("getGoalRevision", {
          ...onlyId(input),
          ...(input["target"] === undefined ? {} : { query: { target: String(input["target"]) } }),
        }),
        ctx.openLink(at(input, "edit")),
      ),
  },
  {
    ...UPDATE,
    name: "revise_goal",
    title: "目標を改訂する",
    description:
      "目標の数・期間・単位を変えて新しい版にする（前の版は残る）。下の目標の数はまだ変わらない（apply_goal_cascade で配る）。",
    operationIds: ["reviseGoal"],
    inputSchema: schema({ goal_id: GOAL, version: VERSION, ...PERIOD, reason: text("変える理由（400 字まで）") }, [
      "goal_id",
      "version",
    ]),
    run: async (input, api, ctx) => toResult(await api("reviseGoal", byId(input)), ctx.openLink(at(input, "edit"))),
  },
  {
    ...UPDATE,
    name: "apply_goal_cascade",
    title: "目標の改訂の案で下へ配る",
    description:
      "get_goal_revision の cascade の数で、下の目標を配り直す。自分が直せる目標だけが変わり、合意を取る相手には待ちの形で渡る。",
    operationIds: ["applyGoalCascade"],
    inputSchema: schema({ goal_id: GOAL, version: VERSION }, ["goal_id", "version"]),
    run: async (input, api, ctx) =>
      toResult(await api("applyGoalCascade", byId(input)), ctx.openLink(at(input, "edit"))),
  },
  {
    ...UNDO,
    name: "end_goal",
    title: "目標を終える",
    description:
      "目標と、そこから配った目標を終える（消えずに残るが、元に戻せない）。終えていないチケットは「目標が決まっていない」に戻る。",
    operationIds: ["endGoal"],
    inputSchema: schema({ goal_id: GOAL, version: VERSION }, ["goal_id", "version"]),
    run: async (input, api, ctx) => toResult(await api("endGoal", byId(input)), ctx.openLink(at(input, "edit"))),
  },
  {
    ...UNDO,
    name: "move_goal_links",
    title: "目標に結んだチケットの行き先を決める",
    description:
      "目標に結んだチケットを、別の目標に付け替える（retarget）・自主の仕事にする（self）・やめる（stop＝チケットを消す。30 日は戻せる）。1 件でも通らなければ、どれも変えない。",
    operationIds: ["moveGoalLinks"],
    inputSchema: schema(
      {
        goal_id: GOAL,
        items: rowsOf(
          "チケットと行き先（同じチケットは 1 回）",
          {
            ticket_id: { type: "string", description: "チケットの id（uuid）" },
            to: { type: "string", description: "行き先", enum: ["retarget", "self", "stop"] },
            goal_id: { type: "string", description: "retarget の時だけ、付け替え先の目標の id（uuid）" },
          },
          ["ticket_id", "to"],
        ),
      },
      ["goal_id", "items"],
    ),
    run: async (input, api, ctx) => toResult(await api("moveGoalLinks", byId(input)), ctx.openLink(at(input, "edit"))),
  },
  {
    ...CREATE,
    name: "request_goal_note",
    title: "自分のAI に目標の案を頼む",
    description:
      "着地の読み（goal_landing）・改訂の配り直しの案（goal_cascade）・終える目標のチケットの振り分け案（goal_settle）を、自分の PC の自分のAI に作らせる。PC がつながっていない時は断る。出来た案は list_goals の landing・get_goal_revision の cascade_note と settle_note で読む。",
    operationIds: ["requestGoalNote"],
    inputSchema: schema(
      {
        kind: { type: "string", description: "頼む物", enum: ["goal_landing", "goal_cascade", "goal_settle"] },
        goal_id: { type: "string", description: "goal_cascade・goal_settle の時だけ、目標の id（uuid）" },
      },
      ["kind"],
    ),
    run: async (input, api, ctx) => toResult(await api("requestGoalNote", { body: input }), ctx.openLink(LIST)),
  },
];
