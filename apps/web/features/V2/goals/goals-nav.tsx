"use client";
// 左のメニューの「目標」の中（K-2053・D-209.7）：目標の画面の行。並びは通した下見（/dev/mock/v2）と同じ。
//   目標の配分・目標を改訂する は目標 1 本の頁（道に id が要る）なので行に出さず、目標の画面の「配る」「改訂する」から開く。
//   出すのは、その役が入れて（flow.json の by_role）、もう作った画面だけ（押せない行を出さない）
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { NavSubs, type NavSubRow, type OnHere } from "@/components/k/nav-link";
import { isBuilt } from "@/lib/built-routes";
import { NAV, type RoleId, type ScreenId } from "@/lib/nav";

export const GOALS_INSIDE = "目標の中";
const ORDER: readonly ScreenId[] = ["hypotheses", "goals", "review", "my-progress"];
const none = { label: "目標", href: "/goals" };

/** 中の行：役が入れて作ってある画面。いま見ている道の行に印 */
export function goalRowsOf(role: RoleId, path: string, built: (route: string) => boolean): NavSubRow[] {
  const allowed = NAV.byRole[role] ?? [];
  return ORDER.filter((id) => allowed.includes(id) && built(NAV.screens[id].route)).map((id) => {
    const { name, route } = NAV.screens[id];
    return { key: id, label: name, href: route, current: path === route };
  });
}

function GoalRows({ role, onHere }: { role: RoleId; onHere: OnHere }) {
  const path = usePathname() ?? "";
  return <NavSubs label={GOALS_INSIDE} rows={goalRowsOf(role, path, isBuilt)} none={none} onHere={onHere} />;
}

/** 外枠の口 navInside に渡す物 */
export const goalsInside =
  (role: RoleId) =>
  (onHere: OnHere): ReactNode => <GoalRows role={role} onHere={onHere} />;
