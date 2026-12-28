"use client";
// 下見（/dev/mock/v2）の左のメニューに足す物（K-2000）：見るための入口「下絵の一覧」と、運営の左のバーで v2 で増える行。
//   主ナビの行は本番の外枠 Shell がそのまま出す（台帳は K-2035・目標は K-2053 で本番の項目になった）。
//   行の見た目は外枠の項目と同じ値を自前の名前（k-v2nav-）で写した（外枠の名前は components/k の外で使えない・nav.css）
import { ClipboardList, FileText, LayoutList, Route, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { routeOf } from "@/components/k/route-of";
import type { OpsExtraNav } from "@/features/F12/ops/ops-shell";
import { V2_INDEX, V2_NAV_OPS } from "./nav";
import "./nav.css";

/** 見るための入口「下絵の一覧」（左のメニューの一番下・これ 1 つだけ） */
export function V2IndexLink() {
  return (
    <div className="k-v2nav" data-v2nav="index">
      <Link className="k-v2nav-item" href={routeOf(V2_INDEX)} title="下絵の一覧" data-nav="index">
        <LayoutList size={16} aria-hidden="true" />
        <span className="k-v2nav-label">下絵の一覧</span>
      </Link>
    </div>
  );
}

const OPS_ICONS: Record<string, LucideIcon> = {
  "ops-audit": ClipboardList,
  "ops-llm": Route,
  "ops-disclosure": FileText,
};

/** 運営の左のバーで v2 で増える行（本番の ワークスペース・問い合わせ・お知らせ・請求・配るもの のすぐ下。運営の外枠 OpsShell の口 extraNav に渡す）。
 *  「配るもの」（ops-catalog）は本番の項目そのものなので、ここには入れない。行は本番の外枠が本番の行と同じ見た目で描く。
 *  見るための入口「下絵の一覧」は一番下に 1 つだけ */
export const opsExtraNav = (screen: string): OpsExtraNav[] => [
  ...V2_NAV_OPS.map((it) => ({
    label: it.label,
    href: it.href,
    icon: OPS_ICONS[it.screen] ?? ClipboardList,
    current: it.screen === screen,
  })),
  { label: "下絵の一覧", href: V2_INDEX, icon: LayoutList },
];
