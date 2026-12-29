"use client";
// 自分の AI との会話の、開いている会話と書きかけ（K-2062）。「話す」の画面と、どの画面にも在る右のパネルが同じ物を見る。
//   画面を移っても残る（このタブの中だけ・読み込み直しとログアウトで消える）。会話の中身は持たない（react-query の答えのまま）
import { useCallback, useSyncExternalStore } from "react";

interface Kept {
  /** 開いている会話。null＝新しく始める・undefined＝まだ選んでいない（いちばん新しい会話） */
  conv: string | null | undefined;
  /** 書きかけ（置き場の道ごと） */
  text: Readonly<Record<string, string>>;
}
const START: Kept = { conv: undefined, text: {} };
let now: Kept = START;
const heard = new Set<() => void>();
const put = (next: Kept): void => {
  now = next;
  for (const f of heard) f();
};
const subscribe = (f: () => void): (() => void) => {
  heard.add(f);
  return () => heard.delete(f);
};

export function openTalk(conv: string | null): void {
  if (now.conv !== conv) put({ ...now, conv });
}
export function useOpenTalk(): Kept["conv"] {
  return useSyncExternalStore(
    subscribe,
    () => now.conv,
    () => undefined,
  );
}

export type SetText = (next: string | ((cur: string) => string)) => void;
/** 書きかけ。place が同じ所どうしで 1 つ */
export function useKeptText(place: string): [string, SetText] {
  const text = useSyncExternalStore(
    subscribe,
    () => now.text[place] ?? "",
    () => "",
  );
  const set = useCallback<SetText>(
    (next) => {
      const cur = now.text[place] ?? "";
      const words = typeof next === "function" ? next(cur) : next;
      if (words !== cur) put({ ...now, text: { ...now.text, [place]: words } });
    },
    [place],
  );
  return [text, set];
}
