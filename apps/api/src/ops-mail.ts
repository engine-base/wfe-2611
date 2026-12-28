import type { HookDeps, HookMailer } from "./hooks/registry.js";

/** 運営の連絡先を書いたメールを送る口の材料（K-2045）。連絡先は要求の時に読む（make で読まない・葉の土台 leafHooks は appPool しか渡さない） */
export function opsMailDeps(d: HookDeps): { mailer?: HookMailer; config: { opsEmail: string } } {
  return {
    ...(d.mailer ? { mailer: d.mailer } : {}),
    config: {
      get opsEmail() {
        return d.config.opsEmail;
      },
    },
  };
}
