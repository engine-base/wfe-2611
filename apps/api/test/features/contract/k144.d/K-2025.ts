// 葉 K-2025「運営：AI の動かし方と使用量」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :id が uuid の形でなければ 422 になる行（1 社の上限を読む・変える・許可を変えるの 3 本）と、口を叩くときの体の見本。
//   行 ID は本体と置き場の空き（20251〜20253）を取った。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 運営の AI の口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2025
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ops-llm"]); // K-2025（K144-API-20251〜20253）
  },
  UUID_PARAM_CASES: [
    ["K144-API-20251", "getOpsLlmLimit", "path", "id"], // K-2025
    ["K144-API-20252", "updateOpsLlmLimit", "path", "id"], // K-2025
    ["K144-API-20253", "updateOpsLlmPermit", "path", "id"], // K-2025
  ],
  BODIES: {
    updateOpsLlmLimit: { limit_man: 150, expected_limit_man: 100, reason: "k144" }, // K-2025
    updateOpsLlmPermit: { allowed: true }, // K-2025
  },
};
