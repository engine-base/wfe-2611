"use client";
// 運営のプラン（K-2016）：頁の題を外枠のいまの場所（プラン › 題）に渡すフックと、サーバーで描く page.tsx から置くための部品
import { useOpsCrumbs } from "@/features/F12/ops/ops-frame";
import { planCrumbs } from "./plan-crumbs-shape";

export function usePlanCrumbs(title: string | null): void {
  useOpsCrumbs(planCrumbs(title));
}

export function PlanCrumbs({ title }: { title: string }): null {
  usePlanCrumbs(title);
  return null;
}
