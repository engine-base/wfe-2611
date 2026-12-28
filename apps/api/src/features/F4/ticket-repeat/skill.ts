// このチケットで使うスキルを選ぶ・外す（K-2022・setTicketSkill・PUT /api/v1/tickets/:id/skill・体 { skill_id: uuid | null }・関門 C2）。
//   skill_id は必須（null＝外す）。入口は null を「無い」と同じに扱うので、必須の確かめはここで「鍵が在るか」を見る。
//   今の会社で使えるスキルか・完了したチケットかは DB の関数 app.ticket_skill_set が確かめ、行と証跡を 1 つの取引で書く。決まりの version は変えない
import type pg from "pg";
import type { Row } from "@kaname/db/repository";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { SKILL_CONFLICTS, invalid } from "./reply.js";
import { isRow } from "./shape.js";
import { callRepeat } from "./write.js";

/** 入力の前処理：体は skill_id だけ。知らない欄は、欄 skill_id の誤りとして断る（契約の形の確かめより前） */
export function skillInput(raw: unknown): { input: Row } | { reply: HookReply } {
  if (isRow(raw) && Object.keys(raw).some((key) => key !== "skill_id"))
    return { reply: invalid("skill_id", "体は skill_id だけ") };
  return { input: (isRow(raw) ? raw : {}) as Row };
}

const SKILL_SQL = "select app.ticket_skill_set($1, $2) as v";

export function createSetTicketSkill(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const id = a.input["skill_id"];
    if (id === undefined) return invalid("skill_id", "必須（外す時は null）");
    if (id !== null && !isUuid(id)) return invalid("skill_id", "uuid か null");
    return callRepeat(appPool, a, "setTicketSkill", SKILL_SQL, [a.id, id], SKILL_CONFLICTS);
  };
}
