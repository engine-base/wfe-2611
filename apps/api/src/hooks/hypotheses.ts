// 仮説と施策（K-2054・画面 /hypotheses・行為 A27）の契約の口 9 本。振る舞いの本体は apps/api/src/features/V2/hypotheses/。
//   必須の欄・値域は入口が契約の形で確かめる（contractAtEntry）。前処理（input）は知らない欄を欄の名前つきで断り、字をそろえる
import type { Hook } from "../contract/deps.js";
import {
  createCreateHypothesis,
  createCreateHypothesisMeasure,
  createCreateMeasureTicket,
  createInput,
  createListHypotheses,
  createRecordHypothesisResult,
  createRequestHypothesisIdeas,
  createSetHypothesisStatus,
  createUpdateHypothesis,
  createUpdateHypothesisMeasure,
  ideasInput,
  measureInput,
  measureUpdateInput,
  resultInput,
  statusInput,
  ticketInput,
  updateInput,
} from "../features/V2/hypotheses/write.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function hypothesisHooks(d: HookDeps): Record<string, Hook> {
  const p = d.appPool;
  return {
    listHypotheses: { contractAtEntry: true, before: createListHypotheses(p) },
    createHypothesis: { contractAtEntry: true, input: createInput, before: createCreateHypothesis(p) },
    updateHypothesis: { contractAtEntry: true, input: updateInput, before: createUpdateHypothesis(p) },
    setHypothesisStatus: { contractAtEntry: true, input: statusInput, before: createSetHypothesisStatus(p) },
    recordHypothesisResult: { contractAtEntry: true, input: resultInput, before: createRecordHypothesisResult(p) },
    createHypothesisMeasure: { contractAtEntry: true, input: measureInput, before: createCreateHypothesisMeasure(p) },
    updateHypothesisMeasure: {
      contractAtEntry: true,
      input: measureUpdateInput,
      before: createUpdateHypothesisMeasure(p),
    },
    createMeasureTicket: { contractAtEntry: true, input: ticketInput, before: createCreateMeasureTicket(p) },
    requestHypothesisIdeas: { contractAtEntry: true, input: ideasInput, before: createRequestHypothesisIdeas(p) },
  };
}

export const register = defineHooks({
  name: "hypothesisHooks",
  make: (d) => hypothesisHooks(d),
  fuzz: "same",
});
