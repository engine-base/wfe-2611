"use client";
// 一覧の「まとめる」（親子／状態／担当／なし・K-1594・K-2069）と、スマホの幅かどうか。
//   まとめる：既定は「親子」（親の下に子と孫を段で出す）。「状態」「担当」は口がまとまりの順に返した行に見出しを付ける。「なし」は平らな一覧（50 件ずつ・「もっと見る」）。
//     選んだ値は列と同じくこのブラウザ（localStorage）に覚える。覚えた値が無い（知らない字も）ときは、グループの既定（fallback・D-220.3）→「親子」の順。
//     読めない・書けないときもその順で動く（エラーは出さない）。最初の描画の前に読む（覚えた「なし」で木の読みを 1 回走らせない）。
//     「はじめに戻す」（reset）は覚えを消す（グループの既定か「親子」に戻る）
//   スマホの幅（767 以下）：木の一覧は題名の列を選ぶ印のすぐ後に出す（字下げ・子の数・絞り込みの外の札が横に送らずに見える）
import { useCallback, useLayoutEffect, useState } from "react";
import { usePhone } from "@/lib/use-phone";

export const LIST_GROUPS = ["family", "state", "owner", "none"] as const;
export type ListGroup = (typeof LIST_GROUPS)[number];
export const GROUP_STORAGE = "kaname.ticket-list.group";

function readGroup(): ListGroup | null {
  try {
    const raw = window.localStorage.getItem(GROUP_STORAGE);
    return LIST_GROUPS.find((g) => g === raw) ?? null;
  } catch {
    return null;
  }
}

function writeGroup(g: ListGroup | null): void {
  try {
    if (g === null) window.localStorage.removeItem(GROUP_STORAGE);
    else window.localStorage.setItem(GROUP_STORAGE, g);
  } catch {
    // 覚えられない（個人用の窓など）ときは、この画面の間だけ効く
  }
}

export interface ListGrouping {
  group: ListGroup;
  setGroup: (g: ListGroup) => void;
  reset: () => void;
}

export function useListGroup(fallback?: ListGroup): ListGrouping {
  const [own, setOwn] = useState<ListGroup | null>(null);
  useLayoutEffect(() => {
    setOwn(readGroup());
  }, []);
  const setGroup = useCallback((g: ListGroup) => {
    setOwn(g);
    writeGroup(g);
  }, []);
  const reset = useCallback(() => {
    setOwn(null);
    writeGroup(null);
  }, []);
  return { group: own ?? fallback ?? "family", setGroup, reset };
}

/** スマホの幅（767 以下）か。サーバーで描くときと最初の描画は広い幅、描いた後に今の幅に替える */
export function usePhoneWidth(): boolean {
  return usePhone() ?? false;
}
