// 葉 K-2019「台帳の 1 件」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   入口の値が uuid の形でなければ 422 になる行（一覧の ledger_id・1 件の道の :id）と、口を叩くときの体の見本。行 ID は本体と置き場の空き（2019n）を取った。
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
  ],
  BODIES: {
    createLedgerRecord: { ledger_id: "0193c5a0-0000-7000-8000-000000002019", title: "件" }, // K-2019
    updateLedgerRecord: { version: 1, title: "件" }, // K-2019
    moveLedgerRecordStage: { version: 1, stage_id: "0193c5a0-0000-7000-8000-000000002019" }, // K-2019
    importLedgerRecords: { ledger_id: "0193c5a0-0000-7000-8000-000000002019", rows: [{ title: "件" }] }, // K-2019
  },
};
