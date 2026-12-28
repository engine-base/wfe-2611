// 葉 K-2018「台帳の形」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道に :id を持つ口は 2 つ（保存・届ける）・一覧の口 2 つは問い合わせの scope_id を持つ。uuid でない値は入口が 422 で断る（K144-API-20181〜20184）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2018
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ledger-def"]); // K-2018
  },
  UUID_PARAM_CASES: [
    ["K144-API-20181", "updateLedgerDef", "path", "id"], // K-2018
    ["K144-API-20182", "reportLedgerFill", "path", "id"], // K-2018
    ["K144-API-20183", "listLedgerDefs", "query", "scope_id"], // K-2018
    ["K144-API-20184", "listLedgerFills", "query", "scope_id"], // K-2018
  ],
  BODIES: {
    createLedgerDef: { name: "契約の見本の台帳" }, // K-2018
    updateLedgerDef: { version: 1, stages: [], fields: [] }, // K-2018
    askLedgerDefManager: {}, // K-2018
    reportLedgerFill: { values: [], done: false }, // K-2018
  },
};
