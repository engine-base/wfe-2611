// 運営の記録：会社の AI の使用量の上限を変えた記録を、運営の記録の 1 行にする（K-2012・決める人 2026-12-27）。状態を持たない
import { limitChangeText, type LimitChange } from "@/features/V2/ops-llm/limit-change";
import type { AuditLogRow } from "./views";

/** 上限を変えた記録を、運営の記録の 1 行に（誰が・いつ・どのワークスペースに・何をした）。小窓に理由の欄が無いので理由は「—」 */
export function limitLogRow(c: LimitChange): AuditLogRow {
  return {
    id: `llm-limit-${c.id}`,
    at: c.at,
    who: c.who,
    place: { name: c.company, href: `/ops/tenants/${c.companyId}?tab=log` },
    what: limitChangeText(c),
    reason: "—",
  };
}
