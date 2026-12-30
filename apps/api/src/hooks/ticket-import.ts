// チケットを CSV で取り込む（K-2067）の契約の口。振る舞いの本体は apps/api/src/features/F4/ticket-import/hooks.ts
import type pg from "pg";
import type { Hook } from "../contract/deps.js";
import { ticketImportHooks as make } from "../features/F4/ticket-import/hooks.js";
import { defineHooks } from "./registry.js";

/** ここは「作った口」の一覧（生成の試験と目録がこのファイルを見る） */
export function ticketImportHooks(appPool: pg.Pool): Record<string, Hook> {
  const h = make(appPool);
  return {
    createTicketImport: { ...h["createTicketImport"] },
    getTicketImport: { ...h["getTicketImport"] },
    commitTicketImport: { ...h["commitTicketImport"] },
  };
}

export const register = defineHooks({
  name: "ticketImportHooks",
  make: (d) => ticketImportHooks(d.appPool),
  fuzz: "same",
});
