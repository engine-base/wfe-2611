"use client";
// 期限間近・詰まりの日数の下絵の描き手（K-1957）：本番の区画 SignalsCard に見本の値を渡すだけ（口は呼ばない）
import { useState, type ReactNode } from "react";
import { SignalsCard } from "@/features/F10/ws/settings-signals";
import type { Signals } from "@/features/F10/ws/settings-shape";

/** 区画だけ（選び直せる）。外枠の中に置く下絵（K-2061）も使う */
export function SignalsSample(): ReactNode {
  const [signals, setSignals] = useState<Signals>({ due_soon_days: 2, stuck_hold_days: 7, stuck_reply_days: 3 });
  return <SignalsCard signals={signals} onPick={(key, days) => setSignals((s) => ({ ...s, [key]: days }))} />;
}

export function SignalDays(): ReactNode {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-signals-state">
      <header className="k-page-head">
        <h1 id="mock-v107-signals-state">設定：期限と詰まりの印</h1>
      </header>
      <SignalsSample />
    </main>
  );
}
