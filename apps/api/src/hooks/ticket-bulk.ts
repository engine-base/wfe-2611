// まとめて変える（K-2055）の契約の口。振る舞いの本体は apps/api/src/features/F4/ticket-bulk/bulk.ts。
//   担当者を変えるときは渡す口と同じくメールを送るので、材料は渡す口（hooks/handovers.ts）と同じ
import type { Hook } from "../contract/deps.js";
import { bulkUpdateHook } from "../features/F4/ticket-bulk/bulk.js";
import type { HandoverDeps } from "../features/F8/handovers/deps.js";
import { defineHooks } from "./registry.js";

export function ticketBulkHooks(d: HandoverDeps): Record<string, Hook> {
  return { bulkUpdateTickets: bulkUpdateHook(d) };
}

export const register = defineHooks({
  name: "ticketBulkHooks",
  make: (d) =>
    ticketBulkHooks({
      appPool: d.appPool,
      ...(d.mailer ? { mailer: d.mailer } : {}),
      config: { webBaseUrl: d.config?.webBaseUrl ?? "" },
    }),
  fuzz: "same",
});
