// 「（名前）のAI」の頭のタブの、下見の道（K-2000）。会話（スレッド）の下絵とスキルの下絵が同じ並びを出すために 1 か所に置く。
//   本体の並び（ようす・話す・やったこと・知っていること）はそのまま。v2 で増える「スキル」を「知っていること」の前に足す（本体の部品 RoomTabs の口 extra）。
//   ようす・やったこと は下絵が無いので、道を渡さない（押しても動かないボタンのまま）
import type { RoomExtraTab, RoomTab } from "@/features/F5/room/head";
import { mockHref } from "./soon";

/** タブごとの道：「話す」は会話（スレッド）の下絵 */
export const ROOM_TAB_LINKS: Partial<Record<RoomTab, string>> = { talk: mockHref("clone-thread") };

/** 足す行「スキル」。here＝スキルの画面に居る（いまの場所にする） */
export const roomExtraTabs = (here: boolean): readonly RoomExtraTab[] => [
  { label: "スキル", href: mockHref("skills"), ...(here ? { current: true } : {}) },
];
