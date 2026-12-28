// 葉 K-2027「退会する」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値は持たない（3 本とも /workspace/closure）。口を叩くときの体の見本だけ足す（必須の欄を入れた正しい形）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["workspace-closure"]); // K-2027
  },
  UUID_PARAM_CASES: [],
  BODIES: {
    requestWorkspaceClosure: { confirm_name: "x" }, // K-2027
  },
};
