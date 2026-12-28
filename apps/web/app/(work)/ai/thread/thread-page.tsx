"use client";
// 会話（スレッド）/ai/thread の入れ物（K-2015・K-2031）：「話す」の入れ物に、道・タブ・スレッドの形を渡すだけ。
//   口を呼ぶ物（use-thread-shape.tsx）とこの入れ物は頁のフォルダに置く（features/V2 の下は見た目と純粋な関数だけ）
import { RoomTalkPage } from "@/features/F5/room/room-talk";
import { BUILT_ROUTES } from "@/lib/built-routes";
import { useThreadShape } from "./use-thread-shape";

const THREAD_LINKS = { now: "/ai", talk: "/ai/thread", done: "/ai/done" };
const SKILLS = "/ai/skills";
/** 作っていない道は押させない */
const SKILL_TAB = BUILT_ROUTES.includes(SKILLS) ? [{ label: "スキル", href: SKILLS }] : [];
/** 一覧に並べる物：ふつうの会話と、チケットから始まったスレッド（K-2031） */
const KINDS = "clone,ticket";
const FRAME = { links: THREAD_LINKS, extraTabs: SKILL_TAB, crumbTab: false };

export function ThreadPage() {
  return <RoomTalkPage base="/ai/thread" frame={FRAME} kinds={KINDS} useShape={useThreadShape} />;
}
