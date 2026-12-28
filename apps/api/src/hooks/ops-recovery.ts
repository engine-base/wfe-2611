// 運営が、2 段階認証で入れなくなった人を確かめて外す（K-2045）の契約の口 7 本。振る舞いの本体は apps/api/src/features/F12/ops-recovery/
import type { Hook } from "../contract/deps.js";
import { opsRecoveryFeature, type OpsRecoveryDeps } from "../features/F12/ops-recovery/index.js";
import { defineHooks } from "./registry.js";

export function opsRecoveryHooks(d: OpsRecoveryDeps): Record<string, Hook> {
  const f = opsRecoveryFeature(d);
  return {
    sendOpsRecoveryCode: { before: f.sendCode, contractAtEntry: true },
    checkOpsRecoveryCode: { before: f.checkCode, contractAtEntry: true, noIdempotency: true },
    saveOpsRecoveryContact: { before: f.saveContact, contractAtEntry: true },
    resetOpsTwoFactor: { before: f.reset, contractAtEntry: true },
    refuseOpsRecovery: { before: f.refuse, contractAtEntry: true },
    getOpsRecoverySettings: { before: f.readSettings },
    updateOpsRecoverySettings: { before: f.saveSettings, contractAtEntry: true },
  };
}

export const register = defineHooks({
  name: "opsRecoveryHooks",
  make: (d) =>
    opsRecoveryHooks({
      appPool: d.appPool,
      ...(d.mailer ? { mailer: d.mailer } : {}),
      config: { opsEmail: d.config.opsEmail },
    }),
  fuzz: "same",
});
