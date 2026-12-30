// 葉 K-2067「チケットを CSV で取り込む」（createTicketImport・getTicketImport・commitTicketImport）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const { leafHooks } = await import("../../F3/leaf-hooks.js");
    leafHooks(f, ["ticket-import"]); // K-2067
  },
  UUID_PARAM_CASES: [
    ["K144-API-20671", "getTicketImport", "path", "id"], // K-2067
    ["K144-API-20672", "commitTicketImport", "path", "id"], // K-2067
  ],
  BODIES: {
    // K-2067
    createTicketImport: {
      scope_id: "00000000-0000-4000-8000-000000002067",
      file_name: "tickets.csv",
      source: "generic",
      on_unknown: "skip",
      rows: [{ line: 2, title: "一次返信" }],
    },
  },
};
