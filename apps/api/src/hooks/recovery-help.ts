// 2 段階認証で入れなくなった：運営に問い合わせる（K-2045）の契約の口の振る舞い。中身は apps/api/src/features/F1/recovery-help/
import type { Hook } from "../contract/deps.js";
import { recoveryHelpFeature, type RecoveryHelpDeps } from "../features/F1/recovery-help/index.js";
import { defineHooks } from "./registry.js";

export function recoveryHelpHooks(d: RecoveryHelpDeps): Record<string, Hook> {
  const f = recoveryHelpFeature(d);
  // 冪等キーは使わない：重なりは DB の関数が見る（開いている頼みは口座ごとに 1 つ）
  return { requestRecoveryHelp: { input: f.input, before: f.request, noIdempotency: true, contractAtEntry: true } };
}

export const register = defineHooks({
  name: "recoveryHelpHooks",
  make: (d) =>
    recoveryHelpHooks({
      appPool: d.appPool,
      authPool: d.authPool,
      ...(d.mailer ? { mailer: d.mailer } : {}),
      // 要求の時に読む（make で読まない・葉の土台 leafHooks は appPool しか渡さない）
      config: {
        get opsEmail() {
          return d.config.opsEmail;
        },
      },
    }),
  fuzz: "same",
});
