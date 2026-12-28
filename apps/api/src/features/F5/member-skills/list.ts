// 配られたスキルの一覧を読む（K-2021・listMySkills・GET /api/v1/me/skills）。
//   DB の関数 app.member_skills が、今の会社に配られたスキル（鍵 11）と meta（count・using・can_manage）を 1 回で返す。
//   閲覧のみの人・ゲストは 403（関数が確かめる）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { callSkillFn, listAnswer } from "./reply.js";

export function createListMySkills(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callSkillFn(appPool, "スキルを読む", "select app.member_skills() as v", () => [], listAnswer);
}
