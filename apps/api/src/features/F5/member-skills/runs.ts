// スキルを使った記録（K-2021）。
//   listMySkillRuns（GET /api/v1/me/skills/:id/runs?limit=）：本人がそのスキルを使った、見えるチケットの記録（新しい順）。
//   recordMySkillRun（POST /api/v1/me/skills/:id/runs・体 { ticket_id, note }）：自分のAI が使ったと残す（足すだけ・関門 C2）。
//   配られたか・見えるチケットか・使える状態かは DB の関数 app.member_skill_runs・app.member_skill_run_add が確かめる
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { callSkillFn, listAnswer, refusal, rowAnswer } from "./reply.js";
import { isUuid, limitOf, runInput } from "./shape.js";

type Fn = (a: HookArgs) => Promise<HookReply>;

export function createListMySkillRuns(appPool: pg.Pool): Fn {
  return callSkillFn(
    appPool,
    "使った記録を読む",
    "select app.member_skill_runs($1, $2) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const limit = limitOf(a.c.req.query("limit"));
      return typeof limit === "number" ? [a.id, limit] : limit;
    },
    listAnswer,
  );
}

export function createRecordMySkillRun(appPool: pg.Pool): Fn {
  return callSkillFn(
    appPool,
    "使った記録を残す",
    "select app.member_skill_run_add($1, $2, $3) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const p = runInput(a.input);
      return "note" in p ? [a.id, p.ticketId, p.note] : p;
    },
    rowAnswer(201, refusal),
  );
}
