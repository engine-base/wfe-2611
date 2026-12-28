import { redirect } from "next/navigation";
import { planNewPath, type OldQuery } from "@/features/F12/ops2/plan-old-path";

// 古い道（配るものの下のプラン）。プランは配るものの外に出たので、新しい道 /ops/plans/mcp へ送る（K-2030）
export default async function OldOpsPlanMcpPage({ searchParams }: { searchParams: Promise<OldQuery> }) {
  redirect(planNewPath("/mcp", await searchParams));
}
