// チケットのくり返しと使うスキル（K-2022）の契約の口 5 本。振る舞いの本体は apps/api/src/features/F4/ticket-repeat/。
//   決める・止める口は、必須の欄と欄ごとの形を入口に任せる（contractAtEntry）。使うスキルの口は skill_id が null でも通す口なので、
//   必須の確かめを口の中で持つ（入口の必須は null を「無い」と同じに扱う）
import type { Hook } from "../contract/deps.js";
import { createGetTicketRepeat, createListTicketRepeats } from "../features/F4/ticket-repeat/read.js";
import { createSetTicketSkill, skillInput } from "../features/F4/ticket-repeat/skill.js";
import { createPauseTicketRepeat, createSetTicketRepeat } from "../features/F4/ticket-repeat/write.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ticketRepeatHooks(d: HookDeps): Record<string, Hook> {
  return {
    getTicketRepeat: { before: createGetTicketRepeat(d.appPool) },
    setTicketRepeat: { before: createSetTicketRepeat(d.appPool), contractAtEntry: true },
    pauseTicketRepeat: { before: createPauseTicketRepeat(d.appPool), contractAtEntry: true },
    listTicketRepeats: { before: createListTicketRepeats(d.appPool) },
    setTicketSkill: { before: createSetTicketSkill(d.appPool), input: skillInput },
  };
}

export const register = defineHooks({
  name: "ticketRepeatHooks",
  make: (d) => ticketRepeatHooks(d),
  fuzz: "same",
});
