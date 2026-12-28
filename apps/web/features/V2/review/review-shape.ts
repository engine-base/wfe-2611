// ふりかえりの口（K-2054・getReview）の答え → 下見と同じ部品（views.tsx）の値。React を描かない決まりの関数だけ。
//   達成・未達・差・繰り越し・見通しは口が数えた物だけを字にする。記録が無い目標は「記録なし」と出し、未達に数えない。
//   自分のAI の読みは頼んだ本人の分だけが来る（文だけ。数は書かせない）
import type { BadgeTone } from "@/components/k";
import { byIdOf, goalNodes, numText, termText, type GoalRow } from "@/features/V2/goals/goal-shape";
import type { NodeAct, NodeDetail, TreeNode } from "@/features/V2/goals/tree";
import { isObj } from "@/features/V2/hypotheses/answer";
import { STATUS } from "@/features/V2/hypotheses/detail";
import { amount, jstDay, md } from "@/features/V2/hypotheses/words";
import type { CarryHeads, CarryRow, Factor, PeriodReview, RowReview, ShareChoice, ShareSettings, Tally } from "./views";

type Verdict = "worked" | "failed" | "unknown";
export interface PeriodRow {
  goal_id: string;
  parent_id: string | null;
  /** その期間に判定する目標か（false は上の目標として出しているだけ） */
  judged: boolean;
  actual: number | null;
  target: number | null;
  diff: number | null;
  pct: number | null;
  met: boolean | null;
}
export interface FactorRow {
  id: string;
  goal_id: string;
  title: string;
  verdict: Verdict;
  effect: number | null;
  note: string | null;
  metric: string | null;
  unit: string | null;
  baseline: number | null;
  value: number | null;
}
export interface CarryA {
  goal_id: string;
  prev_target: number | null;
  prev_actual: number | null;
  short: number;
  target: number;
  carried: number;
  actual: number;
  next_target: number | null;
  next_carried: number | null;
  pct: number | null;
  outlook: "ok" | "hard" | "miss";
}
export interface Reading {
  state: "pending" | "ready" | "failed";
  body: {
    summary?: string;
    rows?: { goal_id: string; text: string }[];
    factors?: { goal_id: string; title: string; verdict: Verdict; note: string | null }[];
  } | null;
  failed_reason: string | null;
  done_at: string | null;
}
export interface ReviewPeriod {
  key: string;
  label: string;
  form: "period" | "carry";
  from: string;
  to: string;
  rows: PeriodRow[];
  factors: FactorRow[];
  carry: CarryA[];
  tally: Record<string, number>;
  reading: Reading | null;
}
export interface ShareItem {
  key: string;
  label: string;
  manager: boolean;
  member: boolean;
  viewer: boolean;
}
export interface ReviewA {
  today: string;
  periods: ReviewPeriod[];
  goals: GoalRow[];
  lead: boolean;
  shares: { version: number; items: ShareItem[] } | null;
}

const isPeriod = (v: unknown): v is ReviewPeriod =>
  isObj(v) &&
  typeof v["key"] === "string" &&
  typeof v["from"] === "string" &&
  typeof v["to"] === "string" &&
  [v["rows"], v["factors"], v["carry"]].every(Array.isArray) &&
  isObj(v["tally"]);
export const isReview = (v: unknown): v is ReviewA =>
  isObj(v) &&
  typeof v["today"] === "string" &&
  Array.isArray(v["goals"]) &&
  Array.isArray(v["periods"]) &&
  v["periods"].every(isPeriod);

/** 判定する目標も繰り越しも検証も無い */
export const isBare = (r: ReviewA): boolean => r.periods.every((p) => p.rows.length === 0 && p.carry.length === 0);

export interface ReviewOptions {
  aiName: string;
  aiStopped: boolean;
  built: (route: string) => boolean;
}

const NONE = "—";
const num = (v: number | null, g: GoalRow): string => numText(v, g.unit, g.decimals);
/** 差の字：「+26 万円」「−59 万円」「±0 件」 */
export const diffText = (v: number | null, g: GoalRow): string =>
  v === null ? NONE : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${num(Math.abs(v), g)}`;

/** 目標の行から、いまの期の札と数を外す（ふりかえりの期間の物だけを出す） */
const bareNode = (n: TreeNode): TreeNode => ({
  id: n.id,
  parentId: n.parentId,
  kind: n.kind,
  layer: n.layer,
  title: n.title,
  owner: n.owner,
  ...(n.mine ? { mine: true } : {}),
  ...(n.due ? { due: n.due } : {}),
});

function periodNode(n: TreeNode, r: PeriodRow, g: GoalRow): TreeNode {
  const base = { ...bareNode(n), parentId: r.parent_id };
  if (!r.judged) return base;
  if (r.met === null)
    return { ...base, status: { label: "記録なし", tone: "neutral" }, count: `目標 ${num(r.target, g)}` };
  const tone = r.met ? "success" : "danger";
  return {
    ...base,
    status: { label: `${r.met ? "達成" : "未達"} ${diffText(r.diff, g)}`, tone },
    tone,
    target: num(r.target, g),
    actual: num(r.actual, g),
    ...(r.pct === null ? {} : { pct: r.pct }),
  };
}

const factorNote = (f: FactorRow): string =>
  [
    f.metric && f.value !== null
      ? `${f.metric}：${f.baseline === null ? "" : `${amount(f.baseline, f.unit)} → `}${amount(f.value, f.unit)}`
      : "",
    f.note ?? "",
  ]
    .filter(Boolean)
    .join(" · ");
function factorsOf(p: ReviewPeriod, goalId: string): Factor[] {
  const said = p.reading?.body?.factors ?? [];
  return [
    ...p.factors
      .filter((f) => f.goal_id === goalId)
      .map((f) => ({
        key: f.id,
        verdict: STATUS[f.verdict].label,
        tone: STATUS[f.verdict].tone,
        title: f.title,
        note: factorNote(f),
      })),
    ...said
      .filter((f) => f.goal_id === goalId)
      .map((f, i) => ({
        key: `ai-${goalId}-${i}`,
        verdict: STATUS[f.verdict].label,
        tone: STATUS[f.verdict].tone,
        title: f.title,
        note: f.note ?? "",
      })),
  ];
}

const whyTitle = (met: boolean | null, aiName: string): string =>
  met === null ? `${aiName}の読み` : `なぜ${met ? "届いたか" : "届かなかったか"}（${aiName}の読み）`;
function readingOf(p: ReviewPeriod, goalId: string, met: boolean | null, aiName: string): Pick<RowReview, "reading"> {
  const text = p.reading?.body?.rows?.find((r) => r.goal_id === goalId)?.text;
  return text ? { reading: { title: whyTitle(met, aiName), text } } : {};
}

/** 読みの様子 → 書いた人の字・まとめ・頼む押す物 */
function askOf(p: ReviewPeriod, o: ReviewOptions): Pick<PeriodReview, "writtenBy" | "summary" | "ask" | "asking"> {
  const r = p.reading;
  const ask = (label: string) => (o.aiStopped ? {} : { ask: label });
  if (!r) return { writtenBy: "読みはまだ書いていません", ...ask(`${o.aiName}に読みを書いてもらう`) };
  if (r.state === "pending") return { writtenBy: "", ask: `${o.aiName}が読みを書いています`, asking: true };
  if (r.state === "failed")
    return { writtenBy: `読みを書けませんでした。${r.failed_reason ?? ""}`, ...ask("もう一度書いてもらう") };
  return {
    writtenBy: `${o.aiName}が書きました${r.done_at ? ` · ${md(jstDay(r.done_at))}` : ""}`,
    ...(r.body?.summary ? { summary: r.body.summary } : {}),
    ...ask("書き直してもらう"),
  };
}

const count = (p: ReviewPeriod, key: string): number => p.tally[key] ?? 0;
function tallyOf(p: ReviewPeriod): Tally[] {
  if (p.form === "carry")
    return [
      { key: "ok", label: "届く", value: count(p, "ok"), tone: "success" },
      { key: "hard", label: "厳しい", value: count(p, "hard"), tone: "warning" },
      { key: "miss", label: "届かない", value: count(p, "miss"), tone: "danger" },
    ];
  const none = count(p, "unrecorded");
  return [
    { key: "met", label: "達成", value: count(p, "met"), tone: "success" },
    { key: "missed", label: "未達", value: count(p, "missed"), tone: "danger" },
    ...(none > 0 ? [{ key: "unrecorded", label: "記録なし", value: none }] : []),
  ];
}

const seeActs = (lead: boolean): readonly NodeAct[] => (lead ? [{ label: "仮説を見る", href: "/hypotheses" }] : []);

function periodOf(p: ReviewPeriod, a: ReviewA, o: ReviewOptions): PeriodReview {
  const rowOf = new Map(p.rows.map((r) => [r.goal_id, r] as const));
  const goals = a.goals.filter((g) => rowOf.has(g.id));
  const byId = byIdOf(goals);
  const when = termText(p.from, p.to, a.today);
  const nodeOf = byIdOf(goalNodes(goals, a.today));
  const known = p.rows.flatMap((r) => {
    const g = byId.get(r.goal_id);
    const n = nodeOf.get(r.goal_id);
    return g && n ? [{ r, g, n }] : [];
  });
  const details = known.map(({ r, g }): [string, NodeDetail] => {
    const tone = r.met === null ? undefined : r.met ? "success" : "danger";
    return [
      g.id,
      {
        ...(g.why ? { why: g.why } : {}),
        ...(r.judged && r.pct !== null
          ? {
              progress: {
                label: `${when}：${num(r.actual, g)} ／ ${num(r.target, g)}`,
                value: r.pct,
                text: `${r.pct}%`,
                ...(tone ? { tone } : {}),
              },
            }
          : {}),
        acts: seeActs(a.lead),
      },
    ];
  });
  const rows = known.map(({ r, g }): [string, RowReview] => [
    g.id,
    {
      ...(r.judged && r.met !== null
        ? {
            diff: {
              target: num(r.target, g),
              actual: num(r.actual, g),
              diff: diffText(r.diff, g),
              tone: r.met ? "success" : "danger",
            },
          }
        : {}),
      ...readingOf(p, g.id, r.judged ? r.met : null, o.aiName),
      factors: factorsOf(p, g.id),
    },
  ]);
  return {
    tab: p.key,
    tabLabel: p.label,
    title: `${when}のふりかえり`,
    ...askOf(p, o),
    tally: tallyOf(p),
    nodes: known.map(({ r, g, n }) => periodNode(n, r, g)),
    details: Object.fromEntries(details),
    rows: Object.fromEntries(rows),
    selectedId: (known.find((k) => k.r.met === false) ?? known.find((k) => k.r.judged) ?? known[0])?.g.id ?? "",
    numbersLabel: `${when}の実績 ／ 目標値 · 達成率`,
  };
}

const OUTLOOK: Readonly<Record<CarryA["outlook"], { label: string; tone: "success" | "warning" | "danger" }>> = {
  ok: { label: "届く", tone: "success" },
  hard: { label: "厳しい", tone: "warning" },
  miss: { label: "届かない", tone: "danger" },
};
/** 「2026-09-01」の月から n か月ずらした「9月」 */
const monthText = (from: string, n: number): string => `${((Number(from.slice(5, 7)) - 1 + n + 12) % 12) + 1}月`;
const headsOf = (from: string): CarryHeads => ({
  prev: monthText(from, -1),
  next: `${monthText(from, 0)}（上乗せ後）`,
  rest: `${monthText(from, 1)}（残り）`,
});
function carryRow(c: CarryA, g: GoalRow, today: string): CarryRow {
  const over = c.next_target !== null && c.next_carried !== null && c.next_carried > c.next_target;
  const look: { label: string; tone: BadgeTone } = OUTLOOK[c.outlook];
  return {
    key: g.id,
    goal: g.title,
    prev: c.prev_target === null ? NONE : `${num(c.prev_actual, g)}（目標 ${num(c.prev_target, g)}）`,
    short: c.short > 0 ? num(c.short, g) : NONE,
    next: `${c.short > 0 ? `${num(c.target, g)} + ${num(c.short, g)} = ` : ""}${num(c.carried, g)} → 実績 ${num(c.actual, g)}（${md(today)} 時点）`,
    rest: over
      ? `${num(c.next_target, g)} + ${num((c.next_carried ?? 0) - (c.next_target ?? 0), g)} = ${num(c.next_carried, g)}`
      : num(c.next_target, g),
    outlook: look.label,
    tone: look.tone,
  };
}

const CARRY_NOTE =
  "月の未達は、多く出来た月と差し引きして翌月に上乗せします。今のペースのまま月末まで進んだ時に届くかで、守れるかを出します。";

function carryOf(p: ReviewPeriod, a: ReviewA, o: ReviewOptions): PeriodReview {
  const of = new Map(p.carry.map((c) => [c.goal_id, c] as const));
  const goals = a.goals.filter((g) => of.has(g.id));
  const heads = headsOf(p.from);
  const nodes = goalNodes(goals, a.today);
  const known = goals.flatMap((g) => {
    const c = of.get(g.id);
    const n = nodes.find((x) => x.id === g.id);
    return c && n ? [{ c, g, n, row: carryRow(c, g, a.today) }] : [];
  });
  const revise = o.built("/goals/:id/edit");
  return {
    tab: p.key,
    tabLabel: p.label,
    title: "未達の繰り越し",
    ...askOf(p, o),
    tally: tallyOf(p),
    nodes: known.map(({ c, g, n, row }) => ({
      ...bareNode(n),
      status: { label: row.outlook, tone: row.tone },
      due: heads.next,
      target: num(c.carried, g),
      actual: num(c.actual, g),
      ...(c.pct === null ? {} : { pct: c.pct }),
      tone: OUTLOOK[c.outlook].tone,
    })),
    details: Object.fromEntries(
      known.map(({ c, g }): [string, NodeDetail] => [
        g.id,
        {
          ...(g.why ? { why: g.why } : {}),
          acts: [
            ...(c.outlook !== "ok" && g.can_edit && revise
              ? [{ label: "目標を見直す", href: `/goals/${g.id}/edit` }]
              : []),
            ...seeActs(a.lead),
          ],
        },
      ]),
    ),
    rows: Object.fromEntries(
      known.map(({ g, row }): [string, RowReview] => [
        g.id,
        { carry: row, ...readingOf(p, g.id, null, o.aiName), factors: factorsOf(p, g.id) },
      ]),
    ),
    selectedId: (known.find((k) => k.c.outlook !== "ok") ?? known[0])?.g.id ?? "",
    numbersLabel: `${monthText(p.from, 0)}の実績 ／ 上乗せ後の目標値 · 達成率`,
    carryHeads: heads,
    ...(known.length > 0 ? { carryTable: { note: CARRY_NOTE, rows: known.map((k) => k.row) } } : {}),
  };
}

export const periodsOf = (a: ReviewA, o: ReviewOptions): PeriodReview[] =>
  a.periods.map((p) => (p.form === "carry" ? carryOf(p, a, o) : periodOf(p, a, o)));

const ROLES = ["管理者", "グループの長", "担当者", "閲覧のみ"] as const;
const SHARE_NOTES = [
  "担当者には、本人が持ち主の目標だけを出します。会社とグループの数は出しません。",
  "目標 1 本ごとの「見せる相手」より広くは見せません（狭い方が勝ちます）。",
  "この設定を開けるのは会社の管理者だけです。",
] as const;

/** 「見せる相手」の設定。管理者にだけ来る */
export const shareOf = (s: NonNullable<ReviewA["shares"]>): ShareSettings => ({
  roles: ROLES,
  rows: s.items.map((i) => ({
    key: i.key,
    label: i.label,
    cells: [
      { on: true, scope: "全部", locked: true },
      { on: i.manager, scope: "見える目標の全部", locked: false },
      { on: i.member, scope: "自分の分だけ", locked: false },
      { on: i.viewer, scope: "見える目標だけ", locked: false },
    ],
  })),
  notes: SHARE_NOTES,
});
/** 小窓の選び → 口に送る並び（管理者の列は送らない） */
export const shareItems = (choice: ShareChoice): Omit<ShareItem, "label">[] =>
  Object.entries(choice).map(([key, [, manager = false, member = false, viewer = false]]) => ({
    key,
    manager,
    member,
    viewer,
  }));
