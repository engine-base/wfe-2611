"use client";
// 会話（スレッド）/ai/thread（K-2015）。外枠・頭は ../layout.tsx（K-2046）、会話の入れ物は「話す」と同じ（features/F5/room/room-talk.tsx）に、スレッドの形を渡す。
//   ?c=<会話の id>・?new=1 を読むので Suspense の中に置く（本番ビルドの prerender で useSearchParams が落ちないように）
import { GatedSuspense } from "@/components/k/hydration-gate";
import { RoomLoading } from "@/features/F5/room/overview";
import { ThreadPage } from "./thread-page";

export default function Thread() {
  return (
    <GatedSuspense fallback={<RoomLoading />}>
      <ThreadPage />
    </GatedSuspense>
  );
}
