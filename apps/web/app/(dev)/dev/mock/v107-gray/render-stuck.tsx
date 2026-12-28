"use client";
// 「詰まっています」の下絵の描き手（K-1965）：本番の部品（印・上げるボタン・理由の小窓）に見本の値を渡すだけ（口は呼ばない）
import { useState, type ReactNode } from "react";
import "@/features/F7/due/due.css";
import { StuckMark, StuckUpButton } from "@/features/F7/due/due-mark";
import { stuckText, type Stuck } from "@/features/F7/due/stuck";
import { StuckDialog } from "@/features/F7/due/stuck-slot";

const ROWS: readonly Stuck[] = [
  { by: "hand", reason: "先方の返事が来ない", days: 0 },
  { by: "hold", reason: null, days: 7 },
  { by: "handover", reason: null, days: 3 },
];

export function StuckMarks(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-stuck-state">
      <header className="k-list-head">
        <h1 id="mock-v107-stuck-state">「詰まっています」の印と、上げるボタン</h1>
      </header>
      {ROWS.map((s) => (
        <p key={s.by}>
          <StuckMark reason={stuckText(s)} />
        </p>
      ))}
      <div className="k-f7-due-stuckup">
        <StuckUpButton onClick={() => setOpen(true)} />
      </div>
      {open ? (
        <StuckDialog
          open
          target="EG-128 11月分の請求書を送る"
          onCancel={() => setOpen(false)}
          onSubmit={() => setOpen(false)}
        />
      ) : null}
    </main>
  );
}
