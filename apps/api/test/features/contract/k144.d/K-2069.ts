// 葉 K-2069「グループの一覧の既定の見え方」（setScopeListView）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const { leafHooks } = await import("../../F3/leaf-hooks.js");
    leafHooks(f, ["scope-list-view"]); // K-2069
  },
  UUID_PARAM_CASES: [
    ["K144-API-2069", "setScopeListView", "path", "id"], // K-2069
  ],
  BODIES: {
    setScopeListView: { on: false }, // K-2069
  },
};
