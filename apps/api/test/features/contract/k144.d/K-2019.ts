// 葉 K-2019「台帳の 1 件」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   入口の値が uuid の形でなければ 422 になる行（一覧の ledger_id・1 件の道の :id）と、口を叩くときの体の見本。行 ID は本体と置き場の空き（2019n。足りない分は空いていた 20190・20231〜20233。行 ID は 5 桁まで＝検査の読み方）を取った。
//   道に :id を持つ残りの口 7 つ（8 行）は実装の段で足した（作った口の uuid の値は全部に行が要る・契約の形の検査 K144-SHAPE-017）。
//   体は必須の欄を入れた正しい形（正しい uuid では 422 にしない）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ledger-records"]); // K-2019（K144-API-20191〜20195）
  },
  UUID_PARAM_CASES: [
    ["K144-API-20191", "listLedgerRecords", "query", "ledger_id"], // K-2019
    ["K144-API-20192", "getLedgerRecord", "path", "id"], // K-2019
    ["K144-API-20193", "updateLedgerRecord", "path", "id"], // K-2019
    ["K144-API-20194", "moveLedgerRecordStage", "path", "id"], // K-2019
    ["K144-API-20195", "deleteLedgerRecord", "path", "id"], // K-2019
    ["K144-API-20196", "getLedgerImportDraft", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20197", "resolveLedgerAdvice", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20198", "linkLedgerRecordTicket", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20199", "unlinkLedgerRecordTicket", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20190", "unlinkLedgerRecordTicket", "path", "ticket_id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20231", "setLedgerRecordShares", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20232", "setLedgerStageDispatch", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
    ["K144-API-20233", "submitLedgerAiResult", "path", "id"], // K-2019（実装の段で足した：作った口の uuid の値は全部に行が要る・K144-SHAPE-017）
  ],
  BODIES: {
    createLedgerRecord: { ledger_id: "0193c5a0-0000-7000-8000-000000002019", title: "件" }, // K-2019
    updateLedgerRecord: { version: 1, title: "件" }, // K-2019
    moveLedgerRecordStage: { version: 1, stage_id: "0193c5a0-0000-7000-8000-000000002019" }, // K-2019
    importLedgerRecords: { ledger_id: "0193c5a0-0000-7000-8000-000000002019", rows: [{ title: "件" }] }, // K-2019
    resolveLedgerAdvice: { action: "deal" }, // K-2019
    linkLedgerRecordTicket: { ticket_id: "0193c5a0-0000-7000-8000-000000002019", kind: "child" }, // K-2019
    setLedgerRecordShares: { shares: [] }, // K-2019
    setLedgerStageDispatch: { items: [] }, // K-2019
    submitLedgerAiResult: { failed: "試験" }, // K-2019
  },
};
