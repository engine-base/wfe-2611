// 運営がカードの引き落としを始める口（K-2043）。振る舞いの本体は apps/api/src/features/F12/ops/card-charges.ts
import type { Hook } from "../contract/deps.js";
import { createChargeOpsCardInvoices } from "../features/F12/ops/card-charges.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function opsCardChargesHooks(
  d: Pick<HookDeps, "appPool"> & Partial<Pick<HookDeps, "cards">>,
): Record<string, Hook> {
  return {
    chargeOpsCardInvoices: {
      before: createChargeOpsCardInvoices({ appPool: d.appPool, cards: () => d.cards ?? null }),
      noBody: true,
    },
  };
}

export const register = defineHooks({
  name: "opsCardChargesHooks",
  make: (d) => opsCardChargesHooks(d),
  fuzz: "same",
});
