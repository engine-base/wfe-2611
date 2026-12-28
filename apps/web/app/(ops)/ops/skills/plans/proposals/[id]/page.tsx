import { redirect } from "next/navigation";
import { planNewPath, type OldQuery } from "@/features/F12/ops2/plan-old-path";

// 古い道（配るものの下のプランの案）。プランは配るものの外に出たので、新しい道 /ops/plans/proposals/<id> へ送る（K-2030）
export default async function OldOpsPlanProposalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<OldQuery>;
}) {
  const { id } = await params;
  redirect(planNewPath(`/proposals/${encodeURIComponent(id)}`, await searchParams));
}
