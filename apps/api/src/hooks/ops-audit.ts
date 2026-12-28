// 運営の記録を全部のワークスペースをまたいで読む口 listOpsAudit（K-2033）の契約の口。
//   振る舞いの本体は apps/api/src/features/F12/ops/audit-read.ts。材料は appPool だけ
import type { Hook } from "../contract/deps.js";
import { createListOpsAudit } from "../features/F12/ops/audit-read.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function opsAuditHooks(d: HookDeps): Record<string, Hook> {
  return { listOpsAudit: { before: createListOpsAudit(d.appPool) } };
}

export const register = defineHooks({
  name: "opsAuditHooks",
  make: (d) => opsAuditHooks(d),
  fuzz: "same",
});
