// 運営のプラン（K-2016）：頁の題 → 外枠のいまの場所の並び（プラン › その頁の題）と、案の頁の題。
//   画面の外の純粋な関数だけ。プランは「配るもの」の外の独立した行なので、いまの場所の頭は「プラン」
import { addTitle, isAddProposal } from "./plan-add-shape";
import type { PlanProposal } from "./plans-shape";

/** プランの頁の道（配るものの外・K-2030。古い道 /ops/skills/plans とその下はここへ送る） */
export const PLANS_PATH = "/ops/plans";

export interface PlanCrumb {
  label: string;
  href?: string;
}

/** いまの場所の並び：題が無ければ「プラン」だけ（行き先なし）・在れば「プラン（行き先つき）› 題」 */
export function planCrumbs(title: string | null | undefined): PlanCrumb[] {
  const t = (title ?? "").trim();
  if (t === "") return [{ label: "プラン" }];
  return [{ label: "プラン", href: PLANS_PATH }, { label: t }];
}

/** 案を作る頁の題（部品 PlanEditPage の題と同じ字） */
export const editTitle = (planName: string): string => `${planName}の値段を変える案`;

/** 案を決める頁の題 */
export function reviewTitle(p: Pick<PlanProposal, "plan_name" | "from_version" | "to_version">): string {
  return isAddProposal(p) ? addTitle(p) : `${p.plan_name} v${p.from_version} → v${p.to_version} の案`;
}

/** 案の頁の題：案が無ければプランの名前で作る頁の題（プランも無ければ null）・直せる案は作る頁の題・ほかは決める頁の題 */
export function proposalTitle(plan: { name: string } | undefined, p: PlanProposal | null): string | null {
  if (p === null) return plan ? editTitle(plan.name) : null;
  return p.can_edit ? editTitle(p.plan_name) : reviewTitle(p);
}
