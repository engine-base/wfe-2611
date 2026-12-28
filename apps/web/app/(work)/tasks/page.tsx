// 前の「タスク」の道 /tasks（K-2037）。チケットの画面の「今日やること」へ送る（古いしおり・知らせのリンクのため）。
//   行き先の決まりは features/V2/today/old-link.ts（日・見え方・足す・1 件を開くを、今の道の字に直す）
import type { Route } from "next";
import { redirect } from "next/navigation";
import { oldLink, type OldQuery } from "@/features/V2/today/old-link";

export default async function TasksPage({ searchParams }: { searchParams: Promise<OldQuery> }): Promise<never> {
  redirect(oldLink(await searchParams) as Route);
}
