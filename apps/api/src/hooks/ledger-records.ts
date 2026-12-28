// 台帳と台帳の 1 件（K-2019・画面 /records・/records/:id・行為 A24・A47・A18・A19）の契約の口 16 本。
//   振る舞いの本体は apps/api/src/features/V2/records/。前処理（input）は、知らない欄を欄の名前つきで断り、名前を正規化する。
//   必須の欄・値域・問い合わせの名前は入口が契約の形で確かめる（contractAtEntry）。
//   口ごとに { before, input } をその場に並べる（契約の形の検査 K144-SHAPE-017 が hooks のファイルの字から作った口を数える）
import type { Hook } from "../contract/deps.js";
import {
  adviceInput,
  createGetLedgerImportDraft,
  createRequestLedgerAdvice,
  createRequestLedgerImportDraft,
  createResolveLedgerAdvice,
  createSubmitLedgerAiResult,
  draftInput,
  resolveInput,
  resultInput,
} from "../features/V2/records/ai.js";
import {
  createLinkLedgerRecordTicket,
  createSetLedgerRecordShares,
  createSetLedgerStageDispatch,
  createUnlinkLedgerRecordTicket,
  dispatchInput,
  linkInput,
  sharesInput,
} from "../features/V2/records/links.js";
import { createGetLedgerRecord, createListLedgerRecords } from "../features/V2/records/list.js";
import {
  createCreateLedgerRecord,
  createDeleteLedgerRecord,
  createImportLedgerRecords,
  createInput,
  createMoveLedgerRecordStage,
  createUpdateLedgerRecord,
  importInput,
  moveInput,
  updateInput,
} from "../features/V2/records/write.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ledgerRecordHooks(d: HookDeps): Record<string, Hook> {
  const p = d.appPool;
  return {
    listLedgerRecords: { contractAtEntry: true, before: createListLedgerRecords(p) },
    getLedgerRecord: { contractAtEntry: true, before: createGetLedgerRecord(p) },
    createLedgerRecord: { contractAtEntry: true, input: createInput, before: createCreateLedgerRecord(p) },
    updateLedgerRecord: { contractAtEntry: true, input: updateInput, before: createUpdateLedgerRecord(p) },
    moveLedgerRecordStage: { contractAtEntry: true, input: moveInput, before: createMoveLedgerRecordStage(p) },
    deleteLedgerRecord: { contractAtEntry: true, before: createDeleteLedgerRecord(p) },
    importLedgerRecords: { contractAtEntry: true, input: importInput, before: createImportLedgerRecords(p) },
    requestLedgerImportDraft: { contractAtEntry: true, input: draftInput, before: createRequestLedgerImportDraft(p) },
    getLedgerImportDraft: { contractAtEntry: true, before: createGetLedgerImportDraft(p) },
    requestLedgerAdvice: { contractAtEntry: true, input: adviceInput, before: createRequestLedgerAdvice(p) },
    resolveLedgerAdvice: { contractAtEntry: true, input: resolveInput, before: createResolveLedgerAdvice(p) },
    linkLedgerRecordTicket: { contractAtEntry: true, input: linkInput, before: createLinkLedgerRecordTicket(p) },
    unlinkLedgerRecordTicket: { contractAtEntry: true, before: createUnlinkLedgerRecordTicket(p) },
    setLedgerRecordShares: { contractAtEntry: true, input: sharesInput, before: createSetLedgerRecordShares(p) },
    setLedgerStageDispatch: { contractAtEntry: true, input: dispatchInput, before: createSetLedgerStageDispatch(p) },
    submitLedgerAiResult: { contractAtEntry: true, input: resultInput, before: createSubmitLedgerAiResult(p) },
  };
}

export const register = defineHooks({
  name: "ledgerRecordHooks",
  make: (d) => ledgerRecordHooks(d),
  fuzz: "same",
});
