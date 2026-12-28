// 葉 K-2026「運営の開示資料」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :id が uuid の形でなければ 422 になる行（出す・戻す）と、口を叩くときの体の見本。行 ID は本体と置き場の空き（2026n）を取った。
//   運営の口（auth: ops）は、本体の叩き手が運営の人（opsPerson）で叩く。体は必須の欄を入れた正しい形（正しい uuid では 422 にしない）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ops-disclosure"]); // K-2026（K144-API-20261・20262）
  },
  UUID_PARAM_CASES: [
    ["K144-API-20261", "publishOpsDisclosure", "path", "id"], // K-2026
    ["K144-API-20262", "revertOpsDisclosure", "path", "id"], // K-2026
  ],
  BODIES: {
    publishOpsDisclosure: { rev: 1 }, // K-2026
    revertOpsDisclosure: {}, // K-2026
  },
};
