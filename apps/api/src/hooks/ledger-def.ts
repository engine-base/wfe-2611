// 台帳の形（K-2018・画面 /settings/ledgers・行為 A44）の契約の口 6 本。振る舞いの本体は apps/api/src/features/F9/ledger-def/。
import type { Hook } from "../contract/deps.js";
import { createAskLedgerDefManager } from "../features/F9/ledger-def/ask.js";
import { createCreateLedgerDef } from "../features/F9/ledger-def/create.js";
import { createListLedgerFills, createReportLedgerFill } from "../features/F9/ledger-def/fills.js";
import { createListLedgerDefs } from "../features/F9/ledger-def/list.js";
import { createSaveLedgerDef } from "../features/F9/ledger-def/save.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ledgerDefHooks(d: HookDeps): Record<string, Hook> {
  return {
    listLedgerDefs: { before: createListLedgerDefs(d.appPool) },
    createLedgerDef: { before: createCreateLedgerDef(d.appPool) },
    updateLedgerDef: { before: createSaveLedgerDef(d.appPool) },
    askLedgerDefManager: { before: createAskLedgerDefManager(d.appPool) },
    listLedgerFills: { before: createListLedgerFills(d.appPool) },
    reportLedgerFill: { before: createReportLedgerFill(d.appPool) },
  };
}

export const register = defineHooks({
  name: "ledgerDefHooks",
  make: (d) => ledgerDefHooks(d),
  fuzz: "same",
});
