"use client";
// 詳細の中のボタンが、右のパネルのタブ（やり取り・AI）を開くための入れ物（K-382・K-392 → K-2062 で外枠の右のパネルに）。DOM を足さない。
//   区画をまたぐ読み直しは問い合わせの鍵（react-query）で行い、この Context に欄を足さない（後ろの葉が同じファイルを取り合わないため）。
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useAiDockState } from "@/components/k/ai-dock-fill";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";

export type PanelTab = "talk" | "ai";

interface ScopeValue {
  /** パネルを開いて、そのタブにする */
  setTab: (tab: PanelTab) => void;
}

const Scope = createContext<ScopeValue | null>(null);

/** 右のパネルのタブを開く。窓の中の詳細（パネルにこのチケットの物が無い）と DetailScope の外では null */
export function usePanelTab(): ScopeValue | null {
  return useContext(Scope);
}

export function DetailScope({ ticket, children }: { ticket: SlotTicket; children: ReactNode }): ReactNode {
  const show = useAiDockState()?.show;
  const page = ticket.layout === "page";
  const value = useMemo<ScopeValue | null>(
    () => (page && show ? { setTab: (tab) => show(tab === "ai" ? "ai" : "more") } : null),
    [page, show],
  );
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
}
