"use client";
// 概要の「残りの量」と「分類ごと」の下絵の描き手（K-1958・Kaname の中のチケット DEV-91）：本番の部品に見本の値を渡すだけ（口は呼ばない）。
//   値はキャンバス Overview の見本（40h のうち残り・予定より 4h 遅れ・分類 4 つ）
import type { ReactNode } from "react";
import { ClassCounts, RemainingLine } from "@/features/F7/overview/views";
import "@/features/F7/overview/overview.css";
import { OVERVIEW } from "../f7/states/overview";

function Side({ children }: { children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-overview-amounts-state">
      <header className="k-page-head">
        <h1 id="mock-v107-overview-amounts-state">概要：残りの量と分類ごと</h1>
      </header>
      <aside className="k-list-side" aria-label="概要の右の列">
        {children}
      </aside>
    </main>
  );
}

export function OverviewAmounts() {
  return (
    <Side>
      <RemainingLine value={OVERVIEW.remaining} />
      <ClassCounts value={OVERVIEW.classes} />
    </Side>
  );
}

export function OverviewAmountsNone() {
  return (
    <Side>
      <RemainingLine value={null} />
      <ClassCounts value={null} />
    </Side>
  );
}
