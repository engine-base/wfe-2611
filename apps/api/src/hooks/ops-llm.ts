// 運営：AI の動かし方と使用量の口 4 本（K-2025・getOpsLlm・getOpsLlmLimit・updateOpsLlmLimit・updateOpsLlmPermit）の契約の口。
//   振る舞いの本体は apps/api/src/features/F12/ops-llm/。ops の印・本人確認の取り直し・入力の形・上限は契約の入口が先に見る
import type { Hook } from "../contract/deps.js";
import { createUpdateOpsLlmLimit } from "../features/F12/ops-llm/limit.js";
import { createUpdateOpsLlmPermit } from "../features/F12/ops-llm/permit.js";
import { createGetOpsLlm, createGetOpsLlmLimit, type OpsLlmDeps } from "../features/F12/ops-llm/read.js";
import { defineHooks } from "./registry.js";

export function opsLlmHooks(d: OpsLlmDeps): Record<string, Hook> {
  return {
    // 読む（運営の人なら誰でも・直せるかは can_edit）
    getOpsLlm: { before: createGetOpsLlm(d) },
    getOpsLlmLimit: { before: createGetOpsLlmLimit(d) },
    // 1 社の上限を変える・プランの値に戻す（理由・本人確認の取り直し・運営の記録と会社の記録）
    updateOpsLlmLimit: { before: createUpdateOpsLlmLimit(d), contractAtEntry: true },
    // 運営のキーを許可する・止める（運営の記録と会社の記録）
    updateOpsLlmPermit: { before: createUpdateOpsLlmPermit(d), contractAtEntry: true },
  };
}

export const register = defineHooks({
  name: "opsLlmHooks",
  make: (d) => opsLlmHooks({ appPool: d.appPool }),
  fuzz: "same",
});
