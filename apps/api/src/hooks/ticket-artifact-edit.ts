// 作業中に戻した後の「自分で直す」（K-2069・D-220.5）の契約の口 editTicketArtifact。振る舞いの本体は features/F5/more/ticket-edit.ts
import { createTicketArtifactEdit } from "../features/F5/more/ticket-edit.js";
import { defineHooks } from "./registry.js";

export const register = defineHooks({
  name: "ticketArtifactEditHooks",
  make: (d) => ({ editTicketArtifact: { before: createTicketArtifactEdit(d.appPool) } }),
  fuzz: "same",
});
