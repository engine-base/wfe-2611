"use client";
// 画面が、開いている間だけ右のパネル（ai-dock.tsx）に足す物（K-2062）。中身は画面の側の木のまま、パネルの中の置き場へ描く
//   （画面の状態・問い合わせ・書きかけをそのまま使い、外枠へ渡し直さない）。画面を離れると外れる。
//   AiDockTab：もう 1 つのタブ（チケットの詳細の「やり取り」）。AiDockOwn：会話の欄の代わり（作る画面の「作る会話」）
import { useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AiDockContext, type AiDockState, type DockFill } from "./ai-dock-slot";

/** 今の右のパネル。パネルの無い外枠（AI の部屋を開けない役・外枠なし）では null */
export function useAiDockState(): AiDockState | null {
  return useContext(AiDockContext)?.dock ?? null;
}

function useFill(kind: DockFill["kind"], label: string, count: number): HTMLElement | null {
  const dock = useAiDockState();
  const setFill = dock?.setFill;
  useLayoutEffect(() => {
    if (!setFill) return;
    const mine: DockFill = kind === "own" ? { kind } : { kind, label, ...(count > 0 ? { count } : {}) };
    setFill(mine);
    // 次の画面が先に足していたら、それは外さない
    return () => setFill((cur) => (cur === mine ? null : cur));
  }, [setFill, kind, label, count]);
  return dock && dock.fill?.kind === kind ? dock.host : null;
}

/** もう 1 つのタブ。中身は初めて見せるまで描かない（読んだ印を付けない）。shown＝今見えているか */
export function AiDockTab({
  label,
  count = 0,
  children,
}: {
  label: string;
  count?: number;
  children: (shown: boolean) => ReactNode;
}): ReactNode {
  const host = useFill("tab", label, count);
  const dock = useAiDockState();
  const shown = dock !== null && dock.open && dock.tab === "more";
  const [seen, setSeen] = useState(false);
  if (shown && !seen) setSeen(true);
  return host && seen ? createPortal(children(shown), host) : null;
}

/** 会話の欄の代わりに、この画面の会話を置く */
export function AiDockOwn({ children }: { children: ReactNode }): ReactNode {
  const host = useFill("own", "", 0);
  return host ? createPortal(children, host) : null;
}
