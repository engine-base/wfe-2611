// 葉 K-2055「まとめて変える口（bulkUpdateTickets）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   uuid の行は無い（id は体の中だけで、道すじ・問い合わせの uuid は持たない）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const { leafHooks } = await import("../../F3/leaf-hooks.js");
    leafHooks(f, ["ticket-bulk"]); // K-2055
  },
  BODIES: {
    bulkUpdateTickets: { ticket_ids: ["00000000-0000-4000-8000-000000002055"], parent_ticket_id: null }, // K-2055
  },
};
