"use client";
// 会話（スレッド）/ai/thread の入れ物（K-2015・K-2031）：「話す」の入れ物に、道とスレッドの形を渡すだけ（タブの道は枠の置き場 room-pages.tsx が決める・K-2046）。
//   口を呼ぶ物（use-thread-shape.tsx）とこの入れ物は頁のフォルダに置く（features/V2 の下は見た目と純粋な関数だけ）
import { RoomTalkPage } from "@/features/F5/room/room-talk";
import { useThreadShape } from "./use-thread-shape";

/** 一覧に並べる物：ふつうの会話と、チケットから始まったスレッド（K-2031） */
const KINDS = "clone,ticket";

export function ThreadPage() {
  return <RoomTalkPage base="/ai/thread" kinds={KINDS} useShape={useThreadShape} />;
}
