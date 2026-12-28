// 葉 K-2045「2 段階認証で入れなくなった時の道」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :id が uuid の形でなければ 422 になる行（運営の 5 口）と、口を叩くときの体の見本。行 ID は本体と置き場の空き（20451〜20455）を取った。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 運営の確かめの口と、ログインの前の問い合わせの口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2045
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ops-recovery", "recovery-help"]); // K-2045（K144-API-20451〜20455）
  },
  UUID_PARAM_CASES: [
    ["K144-API-20451", "sendOpsRecoveryCode", "path", "id"], // K-2045
    ["K144-API-20452", "checkOpsRecoveryCode", "path", "id"], // K-2045
    ["K144-API-20453", "saveOpsRecoveryContact", "path", "id"], // K-2045
    ["K144-API-20454", "resetOpsTwoFactor", "path", "id"], // K-2045
    ["K144-API-20455", "refuseOpsRecovery", "path", "id"], // K-2045
  ],
  BODIES: {
    requestRecoveryHelp: { pending: "k144" }, // K-2045
    sendOpsRecoveryCode: {}, // K-2045
    checkOpsRecoveryCode: { code: "12345678" }, // K-2045
    saveOpsRecoveryContact: { contact_id: "00000000-0000-4000-8000-000000000001", method: "phone", note: "k144" }, // K-2045
    resetOpsTwoFactor: { reason: "k144" }, // K-2045
    refuseOpsRecovery: { reason: "k144" }, // K-2045
    updateOpsRecoverySettings: { code_required: true, contact_required: true }, // K-2045
  },
};
