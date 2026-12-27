// 支払い方法を登録する（K-2010）の、選べるプランの行の作り方。運営の「プランの定義」（features/V2/plans-sample.ts の PlanDef）の並びをそのまま行にする。
//   プランの数・名前・値段を決め打ちにしない：運営がプランを足す・直す・おすすめを替えると、この画面の並びも同じに替わる（決める人 2026-12-27）
import type { PlanDef } from "@/features/V2/plans-sample";
import type { BillingPlan } from "./views";

/** 運営のプランの定義の並び → 支払いの画面で選べるプランの行（並びはそのまま） */
export function billingPlans(defs: readonly PlanDef[]): BillingPlan[] {
  return defs.map((d) => ({
    id: d.key,
    name: d.name,
    price: `${d.price} ／月`,
    note: `${d.people}。税別。上限は「プランと支払い」で見られます`,
    recommended: d.recommended,
  }));
}
