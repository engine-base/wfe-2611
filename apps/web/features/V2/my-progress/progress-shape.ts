// 自分の目標の口（K-2054・getMyProgress）の答え → 下見と同じ部品（views.tsx）の値。React を描かない決まりの関数だけ。
//   木は K-2053 の目標の行（goalNodes）の下に、自分のチケットを足す。数・達成率は口が数えた物だけを字にする
import { goalDetail, goalNodes, numText, type GoalRow } from "@/features/V2/goals/goal-shape";
import type { NodeDetail, TreeNode } from "@/features/V2/goals/tree";
import { isObj } from "@/features/V2/hypotheses/answer";
import { md } from "@/features/V2/hypotheses/words";
import type { AiShareData, MyProgressViewProps, SharedDealData, SummaryStatData } from "./views";

export interface MyTicket {
  id: string;
  number: string | null;
  title: string;
  goal_id: string;
  stage: string | null;
  done: boolean;
  due_on: string | null;
}
export interface SharedRow {
  id: string;
  title: string;
  stage: string | null;
  occurred_on: string | null;
}
export interface MyProgress {
  today: string;
  /** own＝会社のメンバー／shared＝閲覧のみ・依頼する人（渡された案件だけ） */
  view: "own" | "shared";
  goals: GoalRow[];
  tickets: MyTicket[];
  shared: SharedRow[];
}

export const isMyProgress = (v: unknown): v is MyProgress =>
  isObj(v) &&
  typeof v["today"] === "string" &&
  (v["view"] === "own" || v["view"] === "shared") &&
  [v["goals"], v["tickets"], v["shared"]].every(Array.isArray);

const NONE = "—";
const ticketId = (id: string): string => `ticket:${id}`;
const dueText = (due: string, today: string): string => (due === today ? "今日" : md(due));

/** 自分が持ち主の、終えていない目標（自分のAI の分は入れない） */
export const ownGoals = (p: MyProgress): GoalRow[] =>
  p.goals.filter((g) => g.mine && g.owner_kind === "member" && g.ended_at === null);

function ticketNode(t: MyTicket, p: MyProgress): TreeNode {
  return {
    id: ticketId(t.id),
    parentId: t.goal_id,
    kind: "task",
    layer: "チケット",
    title: t.title,
    owner: { id: "me", name: "あなた" },
    mine: true,
    ...(t.done
      ? { status: { label: "完了", tone: "success" } }
      : t.stage
        ? { status: { label: t.stage, tone: "neutral" } }
        : {}),
    ...(t.due_on ? { due: dueText(t.due_on, p.today) } : {}),
  };
}
const ticketDetail = (t: MyTicket): NodeDetail => ({
  facts: [
    { k: "番号", v: t.number ?? "なし" },
    { k: "状態", v: t.stage ?? (t.done ? "完了" : "決めていない") },
    { k: "期限", v: t.due_on ? md(t.due_on) : "決めていない" },
  ],
  acts: [{ label: "チケットを開く", href: `/tickets/${t.id}` }],
});

/** 目標値を持つ自分の目標を 1 つずつ・最後に、期限が今日までの自分のチケットの数 */
function summaryOf(p: MyProgress, nodes: readonly TreeNode[], tickets: readonly MyTicket[]): SummaryStatData[] {
  const toneOf = new Map(nodes.map((n) => [n.id, n.tone] as const));
  const goals = ownGoals(p)
    .filter((g) => g.target_value !== null)
    .map((g): SummaryStatData => {
      const tone = toneOf.get(g.id);
      return {
        id: g.id,
        label: g.title,
        value: `${numText(g.actual_value, g.unit, g.decimals)} ／ ${numText(g.target_value, g.unit, g.decimals)}`,
        note: [
          g.actual_value === null || g.pct === null ? "実績はまだありません" : `達成率 ${g.pct}%`,
          g.period_end ? `${md(g.period_end)} まで` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        ...(tone ? { tone } : {}),
      };
    });
  const due = tickets.filter((t) => !t.done && t.due_on !== null && t.due_on <= p.today);
  return [
    ...goals,
    {
      id: "due-tickets",
      label: "今日までのチケット",
      value: `${due.length} 件`,
      note: due[0]?.title ?? "期限が今日までのチケットはありません",
    },
  ];
}

/** 自分の目標の下の、自分のAI の目標（配った分）。無い目標には出さない */
function sharesOf(p: MyProgress, built: (route: string) => boolean): Record<string, AiShareData> {
  const pairs = ownGoals(p).flatMap((g): [string, AiShareData][] => {
    const rows = p.goals
      .filter((k) => k.parent_id === g.id && k.owner_kind === "ai")
      .map((k) => ({
        id: k.id,
        name: k.owner_name ?? "自分のAI",
        goal: k.title,
        target: numText(k.target_value, k.unit, k.decimals),
        actual: numText(k.actual_value, k.unit, k.decimals),
      }));
    if (rows.length === 0) return [];
    const href = built("/goals/:id/allocation") ? { href: `/goals/${g.id}/allocation` } : {};
    return [[g.id, { rows, empty: "", ...href }]];
  });
  return Object.fromEntries(pairs);
}

const LEAD =
  "会社の目標から自分のチケットまでを 1 本の木で出しています。「あなた」の札の行があなたの分で、本人が直接直せます（すぐ反映・承認なし）。ほかの人の分は薄く出ます。";
const LEAD_MINE = "あなたの分と、その親の目標だけを出しています。「全員」を押すと、ほかの人の分も薄く出ます。";

/** 出す目標もチケットも無い（配られる前） */
export const isBare = (p: MyProgress): boolean => p.goals.length === 0;

export function progressViewOf(
  p: MyProgress,
  o: { built: (route: string) => boolean; focus?: string | undefined },
): Omit<MyProgressViewProps, "live" | "stopped"> {
  const known = new Set(p.goals.map((g) => g.id));
  const tickets = p.tickets.filter((t) => known.has(t.goal_id));
  const nodes = [...goalNodes(p.goals, p.today), ...tickets.map((t) => ticketNode(t, p))];
  const details = Object.fromEntries([
    ...p.goals.map((g): [string, NodeDetail] => [g.id, goalDetail(g, p.goals, p.today)]),
    ...tickets.map((t): [string, NodeDetail] => [ticketId(t.id), ticketDetail(t)]),
  ]);
  return {
    lead: LEAD,
    leadMine: LEAD_MINE,
    period: `${md(p.today)} 時点`,
    scope: "all",
    summary: summaryOf(p, nodes, tickets),
    nodes,
    details,
    selectedId: nodes.find((n) => n.id === o.focus)?.id ?? ownGoals(p)[0]?.id ?? nodes[0]?.id ?? "",
    closedIds: [],
    aiShares: sharesOf(p, o.built),
  };
}

export const dealsOf = (p: MyProgress): SharedDealData[] =>
  p.shared.map((r) => ({
    id: r.id,
    deal: r.title,
    stage: r.stage ?? NONE,
    next: r.occurred_on ? md(r.occurred_on) : NONE,
  }));
