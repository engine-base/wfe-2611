// 目標・配分・改訂（K-2053・行為 A22・A23・A29・A52・A54）の契約の口 18 本。
//   振る舞いの本体は apps/api/src/features/V2/goals/。必須の欄・値域・候補は入口が契約の形で確かめる（contractAtEntry）。
//   口ごとに { before, input } をその場に並べる（契約の形の検査 K144-SHAPE-017 が hooks のファイルの字から作った口を数える）
import type { Hook } from "../contract/deps.js";
import { known } from "../features/F7/task-day/reply.js";
import { createRequestGoalNote, createSubmitGoalAiResult } from "../features/V2/goals/ai.js";
import {
  createGetGoalAllocation,
  createGetGoalRevision,
  createGetGoalTrend,
  createListGoals,
} from "../features/V2/goals/read.js";
import type { GoalDeps } from "../features/V2/goals/reply.js";
import {
  createAllocateGoal,
  createAnswerGoalAllocation,
  createApplyGoalCascade,
  createCreateGoal,
  createCreateGoalUnit,
  createEndGoal,
  createMoveGoalLinks,
  createRecordGoalActual,
  createRemoveGoalActual,
  createReviseGoal,
  createSetGoalLayerRule,
  createUpdateGoal,
} from "../features/V2/goals/write.js";
import { defineHooks } from "./registry.js";

const LINK = ["rollup_kind", "factor", "note"];
const PERIOD = ["target_value", "unit", "period_start", "period_end"];
const createInput = known([
  "owner_kind",
  "owner_scope_id",
  "owner_member_id",
  "parent_id",
  "title",
  "why",
  "actual_from",
  "entry_mode",
  ...PERIOD,
  ...LINK,
]);
const updateInput = known([
  "version",
  "title",
  "why",
  "actual_from",
  "entry_mode",
  "hand_mode",
  "show_to",
  "parent_id",
  ...LINK,
]);
const unitInput = known(["label", "symbol", "decimals"]);
const entryInput = known(["occurred_on", "value", "note"]);
const allocInput = known(["alloc_version", "rows"]);
const answerInput = known(["answer"]);
const ruleInput = known(["key", "version", "show_to", "down", "side", "hand_mode"]);
const reviseInput = known(["version", "reason", ...PERIOD]);
const versionInput = known(["version"]);
const linksInput = known(["items"]);
const noteInput = known(["kind", "goal_id"]);
const resultInput = known(["result", "failed"]);

export function goalHooks(d: GoalDeps): Record<string, Hook> {
  return {
    listGoals: { contractAtEntry: true, before: createListGoals(d) },
    createGoal: { contractAtEntry: true, input: createInput, before: createCreateGoal(d) },
    updateGoal: { contractAtEntry: true, input: updateInput, before: createUpdateGoal(d) },
    getGoalTrend: { contractAtEntry: true, before: createGetGoalTrend(d) },
    recordGoalActual: { contractAtEntry: true, input: entryInput, before: createRecordGoalActual(d) },
    removeGoalActual: { contractAtEntry: true, before: createRemoveGoalActual(d) },
    createGoalUnit: { contractAtEntry: true, input: unitInput, before: createCreateGoalUnit(d) },
    getGoalAllocation: { contractAtEntry: true, before: createGetGoalAllocation(d) },
    allocateGoal: { contractAtEntry: true, input: allocInput, before: createAllocateGoal(d) },
    answerGoalAllocation: { contractAtEntry: true, input: answerInput, before: createAnswerGoalAllocation(d) },
    setGoalLayerRule: { contractAtEntry: true, input: ruleInput, before: createSetGoalLayerRule(d) },
    getGoalRevision: { contractAtEntry: true, before: createGetGoalRevision(d) },
    reviseGoal: { contractAtEntry: true, input: reviseInput, before: createReviseGoal(d) },
    applyGoalCascade: { contractAtEntry: true, input: versionInput, before: createApplyGoalCascade(d) },
    endGoal: { contractAtEntry: true, input: versionInput, before: createEndGoal(d) },
    moveGoalLinks: { contractAtEntry: true, input: linksInput, before: createMoveGoalLinks(d) },
    requestGoalNote: { contractAtEntry: true, input: noteInput, before: createRequestGoalNote(d) },
    submitGoalAiResult: { contractAtEntry: true, input: resultInput, before: createSubmitGoalAiResult(d) },
  };
}

export const register = defineHooks({
  name: "goalHooks",
  make: (d) => goalHooks({ appPool: d.appPool }),
  fuzz: "same",
});
