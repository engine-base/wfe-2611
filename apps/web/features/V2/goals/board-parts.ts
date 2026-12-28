// 目標の画面の見方ごとの値（K-2053）：配分と実績の図・グラフ・タイムライン・投資と成果。口の答え → 部品の props。決まりの関数だけ
import { colorOf, type BadgeTone } from "@/components/k";
import type { GanttRow } from "@/features/F7/gantt/views";
import { STATUS } from "@/features/V2/hypotheses/detail";
import type { GoalBoard, GoalRow, GoalTrend, PlanRow, SpendRow } from "./answer";
import type { MonthBar, TrendData } from "./chart";
import type { FlowCell } from "./flow";
import { byIdOf, goalOwner, goalState, isInner, numText, rollupText, termText } from "./goal-shape";
import type { NodeDetail, TreeNode } from "./tree";
import type { GoalsFlow, GoalsSpent } from "./views";

const amount = (r: GoalRow, v: number | null): string => numText(v, r.unit, r.decimals);
export const allocHref = (id: string): string => `/goals/${id}/allocation`;
export const editHref = (id: string): string => `/goals/${id}/edit`;

// ---- 配分と実績の図 ----

/** 目標の行 → 箱（月のゴールは出さない）と、列の名前。列は木の深さ：上につながない目標は、同じ層の名前の列に置く */
export function flowOf(board: Pick<GoalBoard, "rows" | "today">): { layers: string[]; cells: FlowCell[] } {
  const { today } = board;
  const byId = byIdOf(board.rows);
  const rows = board.rows.filter((r) => !isInner(r, byId.get(r.parent_id ?? "")));
  const kids = (id: string): GoalRow[] => rows.filter((r) => r.parent_id === id);
  const depth = (r: GoalRow): number => (r.parent_id && byId.has(r.parent_id) ? depth(byId.get(r.parent_id)!) + 1 : 0);
  const colOfLayer = new Map<string, number>();
  for (const r of rows) {
    const d = depth(r);
    if (d > 0) colOfLayer.set(r.layer, Math.min(colOfLayer.get(r.layer) ?? d, d));
  }
  const names: Set<string>[] = [];
  const cells: FlowCell[] = [];
  const put = (r: GoalRow, col: number): number => {
    const mine = kids(r.id);
    const state = goalState(r, today, mine);
    const left = r.unallocated !== null && r.unallocated > 0 ? r.unallocated : null;
    const at = cells.length;
    (names[col] ??= new Set()).add(r.layer);
    const under = mine.map((k) => put(k, col + 1)).reduce((a, b) => a + b, 0) + (left === null ? 0 : 1);
    const span = Math.max(1, under);
    const cell: FlowCell = {
      id: r.id,
      col,
      span,
      owner: goalOwner(r),
      ...(r.mine ? { me: true } : {}),
      ...(r.parent_id === null ? {} : { link: rollupText(r) }),
      ...(r.parent_id === null && col > 0 ? { root: true } : {}),
      goal: col === 0 ? [r.title, termText(r.period_start, r.period_end, today)].filter(Boolean).join(" · ") : r.title,
      target: amount(r, r.target_value),
      actual: amount(r, r.actual_value),
      pct: r.pct ?? 0,
      tone: state?.num ?? "warning",
      ...(r.allocated === null || r.unallocated === null
        ? {}
        : {
            allocated: `配った ${amount(r, r.allocated)} ／ ${amount(r, r.target_value)}${left === null ? "" : `（未配分 ${amount(r, left)}）`}`,
          }),
      ...(r.can_edit && r.owner_kind !== "ai" ? { href: allocHref(r.id) } : {}),
    };
    cells.splice(at, 0, cell);
    if (left !== null) {
      (names[col + 1] ??= new Set()).add("未配分");
      cells.push({
        id: `rest:${r.id}`,
        col: col + 1,
        span: 1,
        owner: goalOwner(r),
        goal: r.title,
        target: amount(r, left),
        actual: "",
        pct: 0,
        tone: "danger",
        ghost: true,
        ...(r.can_edit ? { href: allocHref(r.id) } : {}),
      });
    }
    return span;
  };
  for (const r of rows.filter((x) => x.parent_id === null)) put(r, colOfLayer.get(r.layer) ?? 0);
  const layers = Array.from(names, (s) => {
    const all = [...(s ?? [])];
    const real = all.filter((n) => n !== "未配分");
    return (real.length > 0 ? real : all).join("・");
  });
  return { layers, cells };
}

// ---- グラフ ----

/** 横に並べる月の名前。多い時は間を空ける（狭い幅で重ねない） */
function monthNames(months: GoalTrend["months"]): string[] {
  const step = Math.ceil(months.length / 6);
  return months.map((m, i) => (i % step === 0 ? `${Number(m.month.slice(5))}月` : ""));
}
export function trendOf(r: GoalRow, t: GoalTrend): Pick<GoalsFlow, "trend" | "bars" | "reading"> {
  if (t.points.length === 0)
    return { trend: null, bars: null, reading: "期（始まりと終わり）を決めると、ここに実績の線と月ごとの棒が出ます。" };
  if (r.actual_value === null)
    return {
      trend: null,
      bars: null,
      reading: "まだ実績がありません。実績を入れるか、結んだタスクを終えると線が出ます。",
    };
  const past = t.points.filter((p) => p.on <= t.today).map((p) => p.total ?? 0);
  const from = Date.parse(t.points[0]!.on);
  const to = Date.parse(t.points.at(-1)!.on);
  const at = Math.min(1, Math.max(0, (Date.parse(t.today) - from) / (to - from)));
  const landing = t.landing ?? r.actual_value;
  const target = r.target_value ?? 0;
  const title = r.unit ? `${r.title}（${r.unit}）` : r.title;
  const level = r.entry_mode === "latest";
  const bars = t.months.map((m): MonthBar => {
    const done = m.total === null ? null : level ? m.total : m.total - (m.before ?? 0);
    const now = m.month === t.today.slice(0, 7);
    const met = m.target === null || done === null || now ? undefined : done >= m.target ? "success" : "danger";
    return {
      label: `${Number(m.month.slice(5))}月${now ? "（途中）" : ""}`,
      target: m.target ?? 0,
      actual: done ?? 0,
      text: m.target === null ? amount(r, done) : `${amount(r, done)} ／ ${amount(r, m.target)}`,
      ...(met ? { tone: met } : {}),
    };
  });
  const short = target - landing;
  const over = r.period_end !== null && r.period_end < t.today;
  const reading =
    r.target_value === null
      ? `いま ${amount(r, r.actual_value)} です。目標値を決めると、届くかが分かります。`
      : over
        ? `期は終わっています。結果は ${amount(r, r.actual_value)}（目標値 ${amount(r, target)}）です。`
        : short > 0
          ? `このままの着地は ${amount(r, landing)} で、目標値まで ${amount(r, short)} 足りません。`
          : `このままの着地は ${amount(r, landing)} で、目標値に届きます。`;
  return {
    trend: {
      title,
      unit: r.unit ?? "",
      max: Math.max(target, landing, ...past, r.actual_value) || 1,
      target,
      actual: past,
      steps: t.points.length,
      now: { at, value: r.actual_value },
      landing,
      months: monthNames(t.months),
    } satisfies TrendData,
    bars: {
      title,
      unit: r.unit ?? "",
      max: Math.max(...bars.flatMap((b) => [b.target, b.actual])) || 1,
      bars,
    },
    reading,
  };
}

// ---- タイムライン ----

const dateOf = (d: string): Date => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** 期を持つ行の棒（目標・仮説・施策・結んだタスク）。1 本も無ければ null */
export function ganttOf(
  board: Pick<GoalBoard, "rows" | "plan" | "tickets" | "today">,
  nodes: readonly TreeNode[],
): { rows: GanttRow[]; range: { start: Date; end: Date }; today: Date } | null {
  const span = new Map<string, { from: string; to: string }>();
  const add = (id: string, a: string | null, b: string | null): void => {
    if (a && b) span.set(id, a <= b ? { from: a, to: b } : { from: b, to: b });
  };
  for (const r of board.rows) add(r.id, r.period_start, r.period_end);
  for (const p of board.plan) add(p.id, p.start_on, p.end_on);
  for (const t of board.tickets) add(t.id, t.start_on, t.due_on);
  const shown = nodes.filter((n) => span.has(n.id));
  if (shown.length === 0) return null;
  const parents = new Set(shown.map((n) => n.parentId));
  const up = byIdOf(nodes);
  /** 棒を持つ一番近い親 */
  const above = (n: TreeNode): string | undefined => {
    for (let at = n.parentId; at !== null; at = up.get(at)?.parentId ?? null) if (span.has(at)) return at;
    return undefined;
  };
  const rows = shown.map((n): GanttRow => {
    const s = span.get(n.id)!;
    const parent = above(n);
    const done = n.status?.label === "済み";
    return {
      id: n.id,
      title: n.title,
      owner: n.owner.name,
      ownerId: n.owner.id,
      stage: n.status?.label ?? "状態なし",
      color: colorOf(n.status),
      kind: parents.has(n.id) ? "parent" : "task",
      ...(parent ? { parentId: parent } : {}),
      start: dateOf(s.from),
      end: dateOf(s.to),
      ...(done ? { done: true } : {}),
      ...(n.kind === "task" && !done && s.to < board.today ? { late: true } : {}),
    };
  });
  const all = [...span.values()];
  const start = all.map((s) => s.from).sort()[0]!;
  const end = all
    .map((s) => s.to)
    .sort()
    .at(-1)!;
  return { rows, range: { start: dateOf(start), end: dateOf(end) }, today: dateOf(board.today) };
}

// ---- 課題・仮説・施策とタスクの行 ----

const KIND_TEXT = { need: "課題", hypothesis: "仮説", measure: "施策" } as const;
const planTone = (t: PlanRow["status_tone"]): BadgeTone => t ?? "neutral";
/** 仮説の状態の定め（口は札の字だけを返すので、同じ字の定めを引く） */
const hypStatus = (label: string) => Object.values(STATUS).find((s) => s.label === label);
export function planNodes(board: Pick<GoalBoard, "plan" | "tickets" | "member_id">): TreeNode[] {
  const plan = board.plan.map((p): TreeNode => ({
    id: p.id,
    parentId: p.parent_id ?? p.goal_id,
    kind: p.kind,
    layer: KIND_TEXT[p.kind],
    title: p.title,
    owner: { id: p.owner_member_id ?? p.id, name: p.owner_name ?? "担当なし", ...(p.owner_ai ? { ai: true } : {}) },
    ...(p.owner_member_id === board.member_id ? { mine: true } : {}),
    ...(p.status_label
      ? {
          status: {
            label: p.status_label,
            tone: planTone(p.status_tone),
            color_key: hypStatus(p.status_label)?.color_key,
          },
        }
      : {}),
    ...(p.end_on ? { due: `${Number(p.end_on.slice(5, 7))}/${Number(p.end_on.slice(8))}` } : {}),
    ...(p.note ? { count: p.note } : {}),
    fixed: true,
  }));
  const tasks = board.tickets.map((t): TreeNode => ({
    id: t.id,
    parentId: t.goal_id,
    kind: "task",
    layer: "タスク",
    title: t.title,
    owner: { id: t.owner_id ?? t.id, name: t.owner ?? "担当なし", ...(t.ai ? { ai: true } : {}) },
    ...(t.owner_id === board.member_id ? { mine: true } : {}),
    status: t.done ? { label: "済み", tone: "success", color_key: "green" } : { label: "まだ", tone: "neutral" },
    ...(t.due_on ? { due: `${Number(t.due_on.slice(5, 7))}/${Number(t.due_on.slice(8))}` } : {}),
    fixed: true,
  }));
  return [...plan, ...tasks];
}
export function planDetails(
  board: Pick<GoalBoard, "plan" | "tickets">,
  hypothesesHref: string | null,
): Record<string, NodeDetail> {
  const plan = board.plan.map((p): [string, NodeDetail] => [
    p.id,
    {
      ...(p.note ? { why: p.note } : {}),
      facts: [
        { k: "始まり", v: p.start_on ?? "決めていない" },
        { k: "終わり", v: p.end_on ?? "決めていない" },
      ],
      ...(hypothesesHref ? { acts: [{ label: "仮説と施策を開く", href: hypothesesHref }] } : {}),
    },
  ]);
  const tasks = board.tickets.map((t): [string, NodeDetail] => [
    t.id,
    {
      facts: [
        { k: "番号", v: t.number },
        { k: "期限", v: t.due_on ?? "決めていない" },
        { k: "かかった時間", v: t.minutes === null ? "記録なし" : `${t.minutes} 分` },
      ],
      acts: [{ label: "タスクを開く", href: `/tickets/${t.id}` }],
    },
  ]);
  return Object.fromEntries([...plan, ...tasks]);
}

// ---- 投資と成果 ----

const sum = (vs: readonly (number | null)[]): number | null => {
  const known = vs.filter((v) => v !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
};
const yenText = (v: number | null): string => numText(v, "円", 0);
const hoursText = (min: number | null): string => numText(min === null ? null : min / 60, "時間", 1);

export function spentOf(spend: readonly SpendRow[]): GoalsSpent {
  const budget = sum(spend.map((s) => s.budget));
  const cost = sum(spend.map((s) => s.cost));
  const minutes = sum(spend.map((s) => s.minutes));
  const judged = spend.filter((s) => s.outcome).length;
  const share = budget !== null && budget > 0 && cost !== null ? Math.round((cost / budget) * 100) : null;
  return {
    title: "投資（コスト）と成果（リターン）",
    stats: [
      {
        label: "投資（実コスト）",
        value: yenText(cost),
        note:
          budget === null
            ? "予算は決めていません"
            : `予算 ${yenText(budget)}${share === null ? "" : ` に対して ${share}%`}`,
        ...(share === null ? {} : { meter: { value: share, ...(share > 100 ? { tone: "danger" as const } : {}) } }),
      },
      { label: "時間", value: hoursText(minutes), note: "施策に結んだタスクにかかった時間" },
      { label: "成果", value: `${judged} 件`, note: `施策 ${spend.length} 件のうち、成果が入っている物` },
    ],
    rows: spend.map((s) => ({
      key: s.id,
      measure: s.title,
      budget: yenText(s.budget),
      cost: yenText(s.cost),
      hours: hoursText(s.minutes),
      out: s.outcome ?? "—",
      verdict: s.verdict_label ?? "まだ判定していない",
      tone: planTone(s.verdict_tone),
    })),
    note:
      spend.length === 0
        ? "まだ施策がありません。仮説と施策で施策を足すと、ここに予算・実コスト・時間と成果が出ます。"
        : "施策に入れた予算と実コスト、結んだタスクにかかった時間を集めています。",
  };
}
