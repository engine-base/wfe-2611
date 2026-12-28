// ワークスペースの全員にスキルを使わせないを切り替える（K-2021・updateWorkspaceSkill・PATCH /api/v1/workspace/skills/:id・体 { off }・関門 C2）。
//   管理者か（今の役）・今の会社に配られたかは DB の関数 app.workspace_skill_set が確かめ、配りの行と証跡（skill.workspace_off）を
//   1 つの取引で書く。1 人ずつの「使う」の値は変えない
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { callSkillFn, plainRefusal, rowAnswer } from "./reply.js";
import { flagInput, isUuid } from "./shape.js";

export function createUpdateWorkspaceSkill(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callSkillFn(
    appPool,
    "全員に使わせないを切り替える",
    "select app.workspace_skill_set($1, $2) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const off = flagInput(a.input, "off");
      return typeof off === "boolean" ? [a.id, off] : off;
    },
    rowAnswer(200, plainRefusal),
  );
}
