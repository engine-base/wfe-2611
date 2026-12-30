// 葉 K-2069「グループの一覧の既定の見え方」（setScopeListView）と「作業中に戻した後の自分で直す」（editTicketArtifact）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const { leafHooks } = await import("../../F3/leaf-hooks.js");
    leafHooks(f, ["scope-list-view", "ticket-artifact-edit"]); // K-2069
  },
  UUID_PARAM_CASES: [
    ["K144-API-2069", "setScopeListView", "path", "id"], // K-2069
    ["K144-API-2070", "editTicketArtifact", "path", "id"], // K-2069
  ],
  BODIES: {
    setScopeListView: { on: false }, // K-2069
    editTicketArtifact: { text: "直した成果物", version: 1 }, // K-2069
  },
};
