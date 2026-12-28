"use client";
// 運営：プラン の下絵（K-2011）の、記録の頁と「Claude から使う」の頁の入れ物。見た目は本体の部品（PlanLogPage・PlanMcpPage）をそのまま使う。
//   記録：この下絵で作った・回した・決めた・差し戻した・足した・おすすめにした物が、新しい順に並ぶ。プランの札と種類の札で絞れる（本体は道に載せる。下絵はこの頁の中で持つ）。
//   Claude から使う：今日の直しの外なので、本体の表を見るだけの形で出す（プランの列は今のプランの並びから）。まとまりの中の操作は開いて見られる（K-2047）
import { useState, type ReactNode } from "react";
import { GROUPS } from "@/app/(dev)/dev/mock/f12-ops2/plan-mcp-v105-data";
import type { FeedItem } from "@/features/F12/ops/ops-parts";
import { gridOf, type McpPlanRow } from "@/features/F12/ops-plan-mcp/plan-mcp-shape";
import { PlanMcpPage } from "@/features/F12/ops-plan-mcp/plan-mcp-views";
import { familyName, historyItem, jstStamp } from "@/features/F12/ops2/plans-shape";
import { PlanLogPage, type PlanLogKind } from "@/features/F12/ops2/views-plans";
import { usePlanCrumb, type OpsPlansCtx } from "./ctx";
import type { LogRow } from "./shape";

/** 記録の 1 行の字。おすすめを替えた行だけ、今日足した字（ほかは本体の historyItem） */
function logItem(r: LogRow): FeedItem {
  if (r.action === "plan.recommend")
    return { at: jstStamp(r.at), who: familyName(r.actor_name), text: `が ${r.plan_name} をおすすめにした` };
  return historyItem(r);
}

/** 中の頁の題（本体の部品 PlanLogPage・PlanMcpPage の題と同じ字）：パンくずの終わりに出す */
const LOG_TITLE = "プランの記録";
const MCP_TITLE = "Claude から使える物";

/** プランの記録（消せない・直せない） */
export function LogFlow({ ctx }: { ctx: OpsPlansCtx }): ReactNode {
  const [plan, setPlan] = useState<string | null>(null);
  const [kind, setKind] = useState<PlanLogKind | null>(null);
  usePlanCrumb(ctx.io, LOG_TITLE);
  // 下絵の記録は値段と中身だけ（Claude から使える物を変えた記録は、この下絵では作らない）
  const rows = kind === "mcp" ? [] : ctx.state.log.filter((r) => plan === null || r.plan_key === plan);
  return (
    <PlanLogPage
      items={rows.map(logItem)}
      plan={plan}
      onPlan={setPlan}
      kind={kind}
      onKind={setKind}
      hrefs={ctx.hrefs}
      proposals={ctx.open}
      plans={ctx.plans.map((p) => [p.key, p.name] as const)}
    />
  );
}

/** Claude につないでいる会社の数の仮の値（プランの鍵ごと。無いプランは 0） */
const ACTIVE: Readonly<Record<string, number>> = { free: 4, team: 7, business: 5 };
const VIEW_ONLY = "下見では、ここは見るだけです（変える流れは本体の画面のまま）";

/** Claude から使える物（プランごとの表）。見るだけ */
export function McpFlow({ ctx }: { ctx: OpsPlansCtx }): ReactNode {
  usePlanCrumb(ctx.io, MCP_TITLE);
  const plans: McpPlanRow[] = ctx.plans.map((p) => ({
    plan_key: p.key,
    name: p.name,
    places: p.places,
    active_places: ACTIVE[p.key] ?? 0,
    closed: [],
  }));
  return (
    <PlanMcpPage
      load="ready"
      groups={GROUPS}
      plans={plans}
      grid={gridOf({ groups: GROUPS, plans })}
      notice={null}
      lockedNote={VIEW_ONLY}
      hrefs={ctx.hrefs}
      proposals={ctx.open}
    />
  );
}
