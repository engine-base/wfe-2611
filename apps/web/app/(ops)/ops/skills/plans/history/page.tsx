import { redirect } from "next/navigation";
import { planNewPath, type OldQuery } from "@/features/F12/ops2/plan-old-path";

// 古い道（配るものの下のプラン）。プランは配るものの外に出たので、新しい道 /ops/plans/history へ送る（K-2030）
export default async function OldOpsPlanHistoryPage({ searchParams }: { searchParams: Promise<OldQuery> }) {
  redirect(planNewPath("/history", await searchParams));
}
