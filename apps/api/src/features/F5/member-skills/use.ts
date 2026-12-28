// 自分のAI でスキルを使うかを切り替える（K-2021・updateMySkill・PATCH /api/v1/me/skills/:id・体 { use }・関門 C2）。
//   今の会社に配られたか・全員に使わせないか・ログイン情報を預けたかは DB の関数 app.member_skill_set が確かめ、
//   1 人ずつの値と証跡（skill.use）を 1 つの取引で書く。同じ値なら何も書かない
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { callSkillFn, refusal, rowAnswer } from "./reply.js";
import { flagInput, isUuid } from "./shape.js";

export function createUpdateMySkill(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callSkillFn(
    appPool,
    "使うを切り替える",
    "select app.member_skill_set($1, $2) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const use = flagInput(a.input, "use");
      return typeof use === "boolean" ? [a.id, use] : use;
    },
    rowAnswer(200, refusal),
  );
}
