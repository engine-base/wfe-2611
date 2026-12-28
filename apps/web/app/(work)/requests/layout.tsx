"use client";
// 届いた依頼の 2 つの道（/requests と /requests/:id）の置き場（K-2046）。一覧と開いた 1 件をここで 1 回だけ描き、頁（page.tsx）は道を持つだけ。
//   layout は中の頁が替わっても作り直されないので、行を押しても左の一覧は消えない・巻いた位置も残る
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { RequestsPage } from "@/features/F11/requests/requests-page";

export default function RequestsLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  return (
    <>
      <RequestsPage {...(id ? { id } : {})} />
      {children}
    </>
  );
}
