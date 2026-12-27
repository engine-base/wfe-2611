import { PlanCrumbs } from "@/features/F12/ops2/plan-crumbs";
import { PlanMcpScreen } from "@/features/F12/ops-plan-mcp/plan-mcp-screen";

// プラン › Claude から使える物（K-1518・いまの場所は K-2016：プランは配るものの外）。入れ物（layout・運営の外枠）は K-946
export default function OpsPlanMcpPage() {
  return (
    <>
      <PlanCrumbs title="Claude から使える物" />
      <PlanMcpScreen />
    </>
  );
}
