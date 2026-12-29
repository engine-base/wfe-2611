"use client";
// 詳細の頁から右のパネルの「〈名〉のAI」を開く 2 つの道（K-764 → K-2062）。DOM を足さない
//   ① 道の ?ai=1 で開いたら一度だけ（道は書き換えない）② 帯の合図 OPEN_AI_TAB_EVENT（書く欄へ焦点を置く）
//   窓の中の詳細は合図を受けない（帯のボタンが ?ai=1 で詳細を開く）
import { useEffect, useRef } from "react";
import { useAiDockState } from "@/components/k/ai-dock-fill";
import {
  OPEN_AI_TAB_EVENT,
  takeComposerFocus,
  wantComposerFocus,
  type OpenAiTabDetail,
} from "@/features/F5/more/fills/talk";

const COMPOSER = '#k-ai-dock [role="region"][aria-label="AI と話す"] textarea';

export function TicketDockSignal({ ticketId }: { ticketId: string }): null {
  const show = useAiDockState()?.show;
  const fromUrl = useRef(false);
  useEffect(() => {
    if (fromUrl.current || !show) return;
    fromUrl.current = true;
    if (new URLSearchParams(window.location.search).get("ai") === "1") show("ai");
  }, [show]);
  useEffect(() => {
    if (!show) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<OpenAiTabDetail>).detail;
      if (d?.ticketId !== ticketId) return;
      e.preventDefault();
      wantComposerFocus();
      show("ai");
      // すでに開いていれば、その書く欄へ（まだなら中身が描かれたときに置く）
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLTextAreaElement>(COMPOSER);
        if (el && takeComposerFocus()) el.focus();
      });
    };
    window.addEventListener(OPEN_AI_TAB_EVENT, on);
    return () => window.removeEventListener(OPEN_AI_TAB_EVENT, on);
  }, [show, ticketId]);
  return null;
}
