"use client";
// 下見の左のメニューの「目標」の中（K-2053）。部品は本体と同じ NavSubs で、行き先だけ下絵の道にする
import type { ReactNode } from "react";
import { NavSubs, type OnHere } from "@/components/k/nav-link";
import { GOALS_INSIDE } from "@/features/V2/goals/goals-nav";
import { mockHref } from "@/features/V2/soon";
import { V2_NAV_GOALS } from "./nav";

/** 外枠の口 navInside に渡す物 */
export const mockGoalsInside = (screen: string) => ({
  goals: (onHere: OnHere): ReactNode => (
    <NavSubs
      label={GOALS_INSIDE}
      rows={V2_NAV_GOALS.map((l) => ({
        key: l.screen,
        label: l.label,
        href: l.href,
        current: l.screen === screen,
        pending: l.pending,
      }))}
      none={{ label: "目標", href: mockHref("goals") }}
      onHere={onHere}
    />
  ),
});
