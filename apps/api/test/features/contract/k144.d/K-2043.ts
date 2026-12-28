// 葉 K-2043「支払い方法」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値は持たない。欄を持つ体は saveCard だけ（ほかの 2 つは空の形）。決済の会社の設定が無い材料で叩くので、形が通れば 409（準備中）で止まる
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["billing-card", "ops-card-charges"]); // K-2043
  },
  UUID_PARAM_CASES: [],
  BODIES: {
    startCardSetup: {}, // K-2043
    chargeOpsCardInvoices: {}, // K-2043
    saveCard: { setup_ref: "setup_test" }, // K-2043
  },
};
