// スキル（K-2021・画面 /ai/skills・行為 A81／運営が配る口・行為 A59）の契約の口 9 本。振る舞いの本体は apps/api/src/features/F5/member-skills/。
import type { Hook } from "../contract/deps.js";
import { createListMySkills } from "../features/F5/member-skills/list.js";
import { createListOpsSkills } from "../features/F5/member-skills/ops-read.js";
import {
  createCreateOpsSkill,
  createDealOpsSkill,
  createReleaseOpsSkill,
} from "../features/F5/member-skills/ops-write.js";
import { createListMySkillRuns, createRecordMySkillRun } from "../features/F5/member-skills/runs.js";
import { CREATE_KEYS, DEAL_KEYS, RELEASE_KEYS, RUN_KEYS } from "../features/F5/member-skills/shape.js";
import { createUpdateMySkill } from "../features/F5/member-skills/use.js";
import { createUpdateWorkspaceSkill } from "../features/F5/member-skills/workspace-off.js";
import { onlyKeys } from "../features/V2/records/input.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function memberSkillsHooks(d: HookDeps): Record<string, Hook> {
  return {
    // 会社の側：読む・自分の切り替え・全員の切り替え・使った記録
    listMySkills: { before: createListMySkills(d.appPool) },
    updateMySkill: { before: createUpdateMySkill(d.appPool), contractAtEntry: true, input: onlyKeys(["use"]) },
    updateWorkspaceSkill: {
      before: createUpdateWorkspaceSkill(d.appPool),
      contractAtEntry: true,
      input: onlyKeys(["off"]),
    },
    listMySkillRuns: { before: createListMySkillRuns(d.appPool), contractAtEntry: true },
    recordMySkillRun: { before: createRecordMySkillRun(d.appPool), contractAtEntry: true, input: onlyKeys(RUN_KEYS) },
    // 運営の側：一覧・作る・版を出す・プランで配る
    listOpsSkills: { before: createListOpsSkills(d.appPool) },
    createOpsSkill: { before: createCreateOpsSkill(d.appPool), contractAtEntry: true, input: onlyKeys(CREATE_KEYS) },
    releaseOpsSkill: { before: createReleaseOpsSkill(d.appPool), contractAtEntry: true, input: onlyKeys(RELEASE_KEYS) },
    dealOpsSkill: { before: createDealOpsSkill(d.appPool), contractAtEntry: true, input: onlyKeys(DEAL_KEYS) },
  };
}

export const register = defineHooks({
  name: "memberSkillsHooks",
  make: (d) => memberSkillsHooks(d),
  fuzz: "same",
});
