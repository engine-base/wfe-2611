// 仮説と施策の口の答え → 下見と同じ部品（views.tsx）の値（K-2054）。React を描かない決まりの関数だけ。
//   木は K-2053 の目標の行（goalNodes）の下に 課題 → 仮説 → 施策 → チケット を足す。数・効き目は口が数えた物だけを字にする
import { colorOf, type ColorKey } from "@/components/k/color-of";
import type { GanttRow } from "@/features/F7/gantt/views";
import { goalDetail, goalNodes, type GoalRow } from "@/features/V2/goals/goal-shape";
import type { NodeDetail, NodeOwner, TreeNode } from "@/features/V2/goals/tree";
import type { HypBoard, HypItem, HypResult, MeasureItem, MeasureTicket, Person } from "./answer";
import { STATUS, type HypCount, type HypStatus, type Hypothesis } from "./detail";
import type { HypGantt, HypothesesViewProps } from "./views";
import { amount, dayOf, jstDay, md, minutesText, spanText, sumOf, yen } from "./words";

const NOBODY: NodeOwner = { id: "none", name: "担当なし" };
const CONFIDENCE = { low: "低", middle: "中", high: "高" } as const;
const NOT_SET = "決めていない";
const ORDER: readonly HypStatus[] = ["candidate", "running", "worked", "failed", "unknown", "dropped"];
/** ガントの棒の色（通した下見と同じ鍵） */
const BAR_COLOR: Readonly<Record<HypStatus, string>> = {
  candidate: "gray",
  running: "indigo",
  worked: "green",
  failed: "coral",
  unknown: "orange",
  dropped: "gray",
};

export const ownerOf = (p: Person | null): NodeOwner =>
  p ? { id: p.id, name: p.name, ...(p.ai ? { ai: true } : {}) } : NOBODY;
const needId = (h: HypItem): string => `need:${h.goal_id}:${h.need ?? ""}`;
export const measureId = (id: string): string => `measure:${id}`;
export const ticketId = (id: string): string => `ticket:${id}`;

export function sourceText(h: HypItem): string {
  const day = md(jstDay(h.created_at));
  if (h.source === "ai") return `自分のAI の候補 · ${day}`;
  return h.created_by ? `${h.created_by.name} が足した · ${day}` : day;
}

const lastOf = (h: HypItem): HypResult | undefined => h.results[0];
const isJudged = (h: HypItem): boolean => h.status === "worked" || h.status === "failed" || h.status === "unknown";

/** 仮説 1 件 → 表と右の面の値 */
export function hypothesisOf(h: HypItem, goals: ReadonlyMap<string, GoalRow>): Hypothesis {
  const last = isJudged(h) ? lastOf(h) : undefined;
  const budget = sumOf(h.measures.map((m) => m.budget_yen));
  const cost = sumOf(h.measures.map((m) => m.cost_yen));
  const minutes = sumOf(h.measures.map((m) => m.minutes));
  const value = (n: number | null): string => (n === null ? NOT_SET : amount(n, h.unit));
  return {
    id: h.id,
    title: h.title,
    source: sourceText(h),
    status: h.status,
    measure: h.measures.map((m) => m.title).join("・") || "まだ無い",
    metric: h.metric ?? "見る数字は決めていない",
    now: value(h.baseline),
    target: value(h.target),
    ...(last && last.value !== null ? { measured: amount(last.value, h.unit) } : {}),
    effect: last?.effect ?? null,
    confidence: last?.confidence ? CONFIDENCE[last.confidence] : "",
    budget: budget === null ? NOT_SET : yen(budget),
    cost: cost === null ? "記録なし" : yen(cost),
    budgetYen: budget,
    costYen: cost,
    ...(minutes === null ? {} : { time: minutesText(minutes) }),
    due: h.judged_at ? md(jstDay(h.judged_at)) : h.judge_on ? md(h.judge_on) : "",
    judged: isJudged(h),
    who: h.owner?.name ?? NOBODY.name,
    goal: goals.get(h.goal_id)?.title ?? "",
    steps: h.measures.flatMap((m) =>
      m.draft_steps.map((title) => ({ title, note: `${m.title} · 採るとチケットになる` })),
    ),
    log: h.results.map((r) => ({
      key: r.id,
      title: [STATUS[r.verdict].label, r.value === null ? "" : amount(r.value, h.unit)].filter(Boolean).join(" · "),
      note: [
        `${md(jstDay(r.at))}${r.by ? ` ${r.by.name}` : ""}`,
        r.sample_size === null ? "" : `${r.sample_size.toLocaleString("ja-JP")} 件で確かめた`,
        r.note ?? "",
      ]
        .filter(Boolean)
        .join(" · "),
      status: r.verdict,
    })),
  };
}

function ticketNode(t: MeasureTicket, parentId: string): TreeNode {
  return {
    id: ticketId(t.id),
    parentId,
    kind: "task",
    layer: "チケット",
    title: t.title,
    owner: ownerOf(t.owner),
    ...(t.done
      ? { status: { label: "完了", tone: "success" } }
      : t.stage
        ? { status: { label: t.stage, tone: "neutral" } }
        : {}),
    ...(t.due_on ? { due: md(t.due_on) } : {}),
  };
}
function measureNodes(m: MeasureItem, h: HypItem): TreeNode[] {
  const id = measureId(m.id);
  const done = m.tickets.filter((t) => t.done).length;
  const span = spanText(m.starts_on, m.ends_on);
  return [
    {
      id,
      parentId: h.id,
      kind: "measure",
      layer: "施策",
      title: m.title,
      owner: ownerOf(m.owner),
      ...(span ? { due: span } : {}),
      ...(m.tickets.length > 0
        ? { count: `${done}/${m.tickets.length}` }
        : m.budget_yen === null
          ? {}
          : { count: `予算 ${yen(m.budget_yen)}` }),
    },
    ...m.tickets.map((t) => ticketNode(t, id)),
  ];
}
function hypNodes(h: HypItem): TreeNode[] {
  const count =
    h.baseline !== null && h.target !== null
      ? `${amount(h.baseline, h.unit)} → ${amount(h.target, h.unit)}`
      : undefined;
  return [
    {
      id: h.id,
      parentId: h.need ? needId(h) : h.goal_id,
      kind: "hypothesis",
      layer: "仮説",
      title: h.title,
      owner: ownerOf(h.owner),
      ...(h.mine ? { mine: true } : {}),
      status: STATUS[h.status],
      ...(h.judge_on && !isJudged(h) ? { due: `${md(h.judge_on)} 判定` } : {}),
      ...(count ? { count } : {}),
    },
    ...h.measures.flatMap((m) => measureNodes(m, h)),
  ];
}

/** 仮説の付いた目標と、その上の目標だけ */
export function goalsWith(goals: readonly GoalRow[], ids: ReadonlySet<string>): GoalRow[] {
  const byId = new Map(goals.map((g) => [g.id, g] as const));
  const keep = new Set<string>();
  for (const id of ids)
    for (let at = byId.get(id); at && !keep.has(at.id); at = at.parent_id ? byId.get(at.parent_id) : undefined)
      keep.add(at.id);
  return goals.filter((g) => keep.has(g.id));
}

/** 目標 → 課題 → 仮説 → 施策 → チケット の木。親の後に子が並ぶ */
export function nodesOf(board: HypBoard): TreeNode[] {
  const rows = goalsWith(board.goals, new Set(board.items.map((h) => h.goal_id)));
  const needs = new Map<string, TreeNode>();
  for (const h of board.items)
    if (h.need && !needs.has(needId(h)))
      needs.set(needId(h), {
        id: needId(h),
        parentId: h.goal_id,
        kind: "need",
        layer: "課題",
        title: h.need,
        owner: ownerOf(h.owner),
      });
  return [...goalNodes(rows, board.today), ...needs.values(), ...board.items.flatMap(hypNodes)];
}

const facts = (pairs: readonly (readonly [string, string | null])[]): { k: string; v: string }[] =>
  pairs.map(([k, v]) => ({ k, v: v ?? NOT_SET }));

function measureDetail(m: MeasureItem): NodeDetail {
  return {
    facts: facts([
      ["予算", m.budget_yen === null ? null : yen(m.budget_yen)],
      ["使ったお金", m.cost_yen === null ? "記録なし" : yen(m.cost_yen)],
      ["かけた時間", m.minutes === null ? "記録なし" : minutesText(m.minutes)],
      ["期間", spanText(m.starts_on, m.ends_on)],
    ]),
  };
}
const ticketDetail = (t: MeasureTicket): NodeDetail => ({
  facts: facts([
    ["番号", t.number ?? "なし"],
    ["状態", t.stage ?? (t.done ? "完了" : null)],
    ["期限", t.due_on ? md(t.due_on) : null],
  ]),
  acts: [{ label: "チケットを開く", href: `/tickets/${t.id}` }],
});

export function detailsOf(board: HypBoard): Record<string, NodeDetail> {
  const rows = goalsWith(board.goals, new Set(board.items.map((h) => h.goal_id)));
  const pairs: [string, NodeDetail][] = [
    ...rows.map((g): [string, NodeDetail] => [g.id, goalDetail(g, rows, board.today)]),
    ...board.items.flatMap((h): [string, NodeDetail][] => [
      [h.id, { ...(h.reason ? { why: h.reason } : {}), ...(h.learned ? { memo: h.learned } : {}) }],
      ...h.measures.flatMap((m): [string, NodeDetail][] => [
        [measureId(m.id), measureDetail(m)],
        ...m.tickets.map((t): [string, NodeDetail] => [ticketId(t.id), ticketDetail(t)]),
      ]),
    ]),
  ];
  return Object.fromEntries(pairs);
}

const look = (name: string, key: string): { stage: string; color: ColorKey } => ({
  stage: name,
  color: colorOf({ color_key: key }),
});

/** 期間の在る行だけのガント。目標は期間・仮説は施策とチケットの期間から判定の日まで・判定の日は旗 */
export function ganttOf(board: HypBoard, selectedId: string): HypGantt {
  const rows: GanttRow[] = [];
  const goals = goalsWith(board.goals, new Set(board.items.map((h) => h.goal_id)));
  const add = (r: Omit<GanttRow, "start" | "end">, days: readonly (string | null)[]): boolean => {
    const known = days.filter((d): d is string => d !== null).sort();
    const first = known[0];
    const last = known.at(-1);
    if (!first || !last) return false;
    rows.push({ ...r, start: dayOf(first), end: dayOf(last) });
    return true;
  };
  for (const g of goals)
    if (g.period_start && g.period_end)
      add(
        {
          id: g.id,
          title: g.title,
          owner: g.owner_name,
          kind: "parent",
          ...look("目標", "teal-light"),
          ...(g.parent_id ? { parentId: g.parent_id } : {}),
        },
        [g.period_start, g.period_end],
      );
  for (const h of board.items) {
    const who = ownerOf(h.owner);
    const st = look(STATUS[h.status].label, BAR_COLOR[h.status]);
    const own = { owner: who.name, ownerId: who.id };
    const inner = h.measures.flatMap((m) => [m.starts_on, m.ends_on, ...m.tickets.map((t) => t.due_on)]);
    if (!add({ id: h.id, title: h.title, ...own, ...st, kind: "parent", parentId: h.goal_id }, [...inner, h.judge_on]))
      continue;
    for (const m of h.measures) {
      const mo = ownerOf(m.owner);
      const id = measureId(m.id);
      add({ id, title: m.title, owner: mo.name, ownerId: mo.id, ...st, kind: "task", parentId: h.id }, [
        m.starts_on,
        m.ends_on,
      ]);
      for (const t of m.tickets) {
        const to = ownerOf(t.owner);
        add(
          {
            id: ticketId(t.id),
            title: t.title,
            owner: to.name,
            ownerId: to.id,
            done: t.done,
            kind: "task",
            parentId: h.id,
            ...look(t.stage ?? "チケット", t.color_key ?? "gray"),
          },
          [t.start_on ?? t.due_on, t.due_on ?? t.start_on],
        );
      }
    }
    if (h.judge_on)
      rows.push({
        id: `check:${h.id}`,
        title: `判定 · ${h.metric ?? h.title}（${md(h.judge_on)}）`,
        ...own,
        ...look("判定", "violet"),
        kind: "milestone",
        parentId: h.id,
        start: dayOf(h.judge_on),
      });
  }
  const today = dayOf(board.today);
  const starts = rows.map((r) => r.start.getTime());
  const ends = rows.map((r) => (r.end ?? r.start).getTime());
  return {
    rows,
    range: {
      start: new Date(Math.min(today.getTime(), ...starts)),
      end: new Date(Math.max(today.getTime(), ...ends)),
    },
    today,
    selectedId: rows.some((r) => r.id === selectedId) ? selectedId : (rows[0]?.id ?? ""),
    note:
      rows.length === 0
        ? "期間の入った目標・施策・チケットがまだありません。施策に期間を入れるとここに並びます。"
        : "施策とチケットの期間と、判定する日（旗）。行を選ぶと、その中身が横に出ます。期間の無い行はここに出ません。",
  };
}

/** 状態ごとの数。「やめた」は在る時だけ */
export function countsOf(items: readonly HypItem[]): HypCount[] {
  return ORDER.map((status) => ({ status, count: items.filter((h) => h.status === status).length })).filter(
    (c) => c.status !== "dropped" || c.count > 0,
  );
}

export type BoardView = Pick<HypothesesViewProps, "counts" | "rows" | "nodes" | "details" | "selectedId" | "gantt">;

/** 最初に選ぶ行：渡した id → 決めていない候補 → 最初の仮説 */
export function boardViewOf(board: HypBoard, focus?: string): BoardView {
  const goals = new Map(board.goals.map((g) => [g.id, g] as const));
  const selectedId =
    board.items.find((h) => h.id === focus)?.id ??
    board.items.find((h) => h.status === "candidate")?.id ??
    board.items[0]?.id ??
    "";
  return {
    counts: countsOf(board.items),
    rows: board.items.map((h) => hypothesisOf(h, goals)),
    nodes: nodesOf(board),
    details: detailsOf(board),
    selectedId,
    gantt: ganttOf(board, selectedId),
  };
}

/** 書いた口の答え（仮説 1 件）を一覧に戻す。無ければ末に足す */
export const withItem = (board: HypBoard, h: HypItem): HypBoard => ({
  ...board,
  items: board.items.some((x) => x.id === h.id) ? board.items.map((x) => (x.id === h.id ? h : x)) : [...board.items, h],
});
