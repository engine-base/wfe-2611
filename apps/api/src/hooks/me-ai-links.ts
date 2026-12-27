// AI との連携（K-1951・自分の設定 › AI との連携）の契約の口：
//   listMyAiLinks・startChatgptLink・finishChatgptLink・removeChatgptLink（D-199）。
//   振る舞いの本体は features/F10/me/ai-link.ts。設定（client ID など）は config.siwc（無ければ「まだ使えない」）
import type { Hook } from "../contract/deps.js";
import { createAiLink } from "../features/F10/me/ai-link.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function meAiLinksHooks(d: HookDeps): Record<string, Hook> {
  const made = createAiLink({
    appPool: d.appPool,
    secrets: d.secrets,
    actions: d.actions,
    siwc: d.config.siwc ?? null,
  });
  return {
    listMyAiLinks: { before: made.list },
    startChatgptLink: { contractAtEntry: true, before: made.start },
    finishChatgptLink: { contractAtEntry: true, before: made.finish },
    removeChatgptLink: { before: made.remove },
  };
}

export const register = defineHooks({ name: "meAiLinksHooks", make: (d) => meAiLinksHooks(d), fuzz: "same" });
