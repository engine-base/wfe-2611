"use client";
// 決定の小窓を閉じて、頼む文を入れた AI のタブを開く（K-1969）。
//   小窓を閉じると、開いたボタンへ焦点が戻る（次の描画の番）。書く欄の焦点がそれに負けないよう、戻った後の番で開く
import { useCallback } from "react";
import { openAiTab } from "@/features/F5/more/fills/talk";

export function useAskAi(ticketId: string, close: () => void): (ask: string) => void {
  return useCallback(
    (ask: string) => {
      close();
      requestAnimationFrame(() => requestAnimationFrame(() => openAiTab(ticketId, ask)));
    },
    [ticketId, close],
  );
}
