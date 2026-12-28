"use client";
// 期限の時刻の下絵の描き手（K-1966）：本番の小窓 DuePopover に見本の値を渡すだけ（口は呼ばない）
import { useState, type ReactNode } from "react";
import { DuePopover } from "@/features/F7/due/views";
import { DUE_BASE } from "@/features/F7/saved/sample";

export function DueTime(): ReactNode {
  const [time, setTime] = useState("18:00");
  const [reason, setReason] = useState(DUE_BASE.reason);
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-due-time-state">
      <header className="k-list-head">
        <h1 id="mock-v107-due-time-state">期限を変える：時刻も選べる</h1>
      </header>
      <div className="k-f7-due-anchor">
        <DuePopover {...DUE_BASE} time={time} onTime={setTime} reason={reason} onReason={setReason} />
      </div>
    </main>
  );
}
