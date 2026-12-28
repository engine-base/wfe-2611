"use client";
// ナレッジの道（/knowledge と /knowledge/<ページの id>）の置き場（K-2046）。木と本文をここで 1 回だけ描き、頁（page.tsx）は道を持つだけ。
//   layout は中の頁が替わっても作り直されないので、木の行を押しても左の木・開いたフォルダ・巻いた位置は残る。
//   (work)＝PC をつないでいなくても書ける（D-127.8）。役が合わない人には入れ物が「いまの権限では開けません」を出す。
//   管理の面は問い合わせ（?view=admin&list=…・K-694）で持ち、入れ物が useSearchParams で読むので Suspense で包む
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { GatedSuspense } from "@/components/k/hydration-gate";
import { KnowledgePage, KnowledgePageLoading } from "@/features/F9/knowledge/knowledge-page";

export default function KnowledgeRoutes({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  return (
    <>
      <GatedSuspense fallback={<KnowledgePageLoading />}>
        <KnowledgePage {...(id ? { pageId: id } : {})} />
      </GatedSuspense>
      {children}
    </>
  );
}
