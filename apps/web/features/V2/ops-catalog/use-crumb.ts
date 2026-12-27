"use client";
// 運営：配るもの の下絵で、1 件を頁で開いている間のパンくず（K-2011・決める人 2026-12-27：題・左のメニュー・パンくずを食い違わせない）。
//   左のメニューは「配るもの」のまま・パンくずは「配るもの › 開いている物の名前」（本体のチケットの詳細の頁「チケット › 名前」と同じ形）。
//   頁を閉じたら「配るもの」に戻る。パンくずの「配るもの」を押しても頁が閉じる。下見の枠への口は features/V2/types.ts の V2FrameIo
import { useCallback, useEffect, useRef } from "react";

/** onCrumb＝下見の枠の口（無ければ何もしない）・name＝頁で開いている物の名前（頁でなければ null）・close＝頁を閉じる */
export function usePageCrumb(
  onCrumb: ((label: string | null, back?: () => void) => void) | undefined,
  name: string | null,
  close: () => void,
): void {
  // 閉じる口は描くたびに替わるので、いちばん新しい物を置いておき、枠には変わらない口を 1 つだけ渡す
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  const back = useCallback(() => latest.current(), []);
  useEffect(() => {
    onCrumb?.(name, back);
    return () => onCrumb?.(null);
  }, [onCrumb, name, back]);
}
