// チケットを CSV で取り込む（K-2067）の契約の口。振る舞いの本体は apps/api/src/features/F4/ticket-import/hooks.ts
import { ticketImportHooks } from "../features/F4/ticket-import/hooks.js";
import { defineHooks } from "./registry.js";

export const register = defineHooks({
  name: "ticketImportHooks",
  make: (d) => ticketImportHooks(d.appPool),
  fuzz: "same",
});
