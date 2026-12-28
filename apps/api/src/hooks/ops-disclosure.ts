// 運営：開示資料の口 4 本（K-2026・getOpsDisclosure・publishOpsDisclosure・revertOpsDisclosure・addOpsSubprocessor）の契約の口。
//   振る舞いの本体は apps/api/src/features/F12/ops-disclosure/。ops の印・入力の形・上限は契約の入口が先に見る
import type { Hook } from "../contract/deps.js";
import { createPublishOpsDisclosure, createRevertOpsDisclosure } from "../features/F12/ops-disclosure/publish.js";
import { createGetOpsDisclosure, type OpsDisclosureDeps } from "../features/F12/ops-disclosure/read.js";
import { createAddOpsSubprocessor } from "../features/F12/ops-disclosure/subprocessors.js";
import { defineHooks } from "./registry.js";

export function opsDisclosureHooks(d: OpsDisclosureDeps): Record<string, Hook> {
  return {
    // 読む（運営の人なら誰でも・直せるかは can_edit）
    getOpsDisclosure: { before: createGetOpsDisclosure(d) },
    // 新しい版を出す・前の版に戻す（全社向けのお知らせと運営の記録が同じ取引）
    publishOpsDisclosure: { before: createPublishOpsDisclosure(d), contractAtEntry: true },
    revertOpsDisclosure: { before: createRevertOpsDisclosure(d), contractAtEntry: true },
    // サブプロセッサを足す・まだ知らせていない同じ名前は入れ直す（お知らせは出さない）
    addOpsSubprocessor: { before: createAddOpsSubprocessor(d), contractAtEntry: true },
  };
}

export const register = defineHooks({
  name: "opsDisclosureHooks",
  make: (d) => opsDisclosureHooks({ appPool: d.appPool }),
  fuzz: "same",
});
