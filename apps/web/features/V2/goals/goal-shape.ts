// 目標の行（app.goal_rows）→ 共通の木（tree.tsx）の行と右の面の値（K-2053）。目標・自分の目標・仮説と施策・ふりかえりが同じ関数を使う。
//   React を描かない決まりの関数だけ。数はサーバーが数えた物をそのまま字にする（ここで足し引きして作るのは「残り」だけ）
import type { BadgeTone, ColorKey } from "@/components/k";
import type { GoalRow, GoalTicket, ShowTo } from "./answer";
import type { NodeAct, NodeDetail, NodeOwner, NodeTone, NodeTodo, TreeNode } from "./tree";

export type { GoalRow, GoalTicket } from "./answer";

const NONE = "—";
/** 期の割合に対して、これより下なら赤・上なら黄 */
const NEAR = 0.8;

/** 数と単位の字（「10 件」「95%」）。無い数は「—」 */
export function numText(value: number | null, unit: string | null, decimals = 6): string {
  if (value === null) return NONE;
  const n = value.toLocaleString("ja-JP", { maximumFractionDigits: Math.max(0, decimals) });
  if (!unit) return n;
  return unit === "%" || unit === "％" ? `${n}%` : `${n} ${unit}`;
}
const dayText = (d: string): string => d.slice(5).split("-").map(Number).join("/");
const lastDay = (ym: string): string =>
  new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** 期の字：月の頭から終わりまでなら「9月」「7〜9月」、半端なら「7/5〜9/30」。年が今年と違えば年を付ける */
export function termText(from: string | null, to: string | null, today: string): string {
  if (!from && !to) return "";
  const year = (d: string): string => (d.slice(0, 4) === today.slice(0, 4) ? "" : `${d.slice(0, 4)} 年 `);
  if (!from || !to) return from ? `${year(from)}${dayText(from)}〜` : `〜${year(to ?? "")}${dayText(to ?? "")}`;
  const whole = from.endsWith("-01") && lastDay(to) === to;
  if (!whole)
    return `${year(from)}${dayText(from)}〜${from.slice(0, 4) === to.slice(0, 4) ? "" : year(to)}${dayText(to)}`;
  const a = Number(from.slice(5, 7));
  const b = Number(to.slice(5, 7));
  if (from.slice(0, 4) !== to.slice(0, 4)) return `${from.slice(0, 4)} 年 ${a}月〜${to.slice(0, 4)} 年 ${b}月`;
  return a === b ? `${year(from)}${a}月` : `${year(from)}${a}〜${b}月`;
}

const days = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** 期のうち、今日までに過ぎた割合（0〜1）。期が無ければ null */
export function elapsed(row: Pick<GoalRow, "period_start" | "period_end">, today: string): number | null {
  if (!row.period_start || !row.period_end) return null;
  const all = days(row.period_start, row.period_end) + 1;
  return Math.min(1, Math.max(0, (days(row.period_start, today) + 1) / all));
}

/** 積み上げでなく、いまの値を見る目標（入れ直す・下の平均）。期の途中でも目標値そのものと比べる */
const isLevel = (r: GoalRow, kids: readonly GoalRow[]): boolean =>
  r.entry_mode === "latest" || kids.some((k) => k.rollup_kind === "avg");

export interface GoalState {
  label: string;
  tone: BadgeTone;
  num: NodeTone;
  /** タイムラインの棒の色の鍵 */
  color_key: ColorKey;
}
/** 目標の状態のただ 1 つの定め（会社が選ばない決まった 6 つ） */
const STATE = {
  waiting: { label: "合意待ち", tone: "warning", num: "warning", color_key: "orange" },
  declined: { label: "断られた", tone: "danger", num: "danger", color_key: "coral" },
  met: { label: "達成", tone: "success", num: "success", color_key: "green" },
  unmet: { label: "未達", tone: "danger", num: "danger", color_key: "coral" },
  onTrack: { label: "順調", tone: "success", num: "success", color_key: "green" },
  late: { label: "遅れ", tone: "danger", num: "danger", color_key: "red" },
} as const satisfies Record<string, GoalState>;
/** 状態の札。目標値・実績が無い時は出さない（作らない） */
export function goalState(r: GoalRow, today: string, kids: readonly GoalRow[] = []): GoalState | null {
  if (r.agreement === "waiting") return STATE.waiting;
  if (r.agreement === "declined") return STATE.declined;
  if (r.target_value === null || r.pct === null) return null;
  const over = (r.period_end !== null && r.period_end < today) || r.ended_at !== null;
  if (r.pct >= 100) return STATE.met;
  if (over) return STATE.unmet;
  const need = (isLevel(r, kids) ? 1 : (elapsed(r, today) ?? 0)) * 100;
  if (r.pct >= need) return STATE.onTrack;
  return r.pct >= need * NEAR ? { ...STATE.late, num: "warning" } : STATE.late;
}

const NOBODY = "持ち主なし";
export const ownerName = (r: Pick<GoalRow, "owner_name">): string => r.owner_name ?? NOBODY;
export const goalOwner = (r: GoalRow): NodeOwner => ({
  id: r.owner_member_id ?? r.owner_scope_id ?? r.id,
  name: ownerName(r),
  ...(r.owner_kind === "ai" ? { ai: true } : {}),
});
/** 親と同じ持ち主の下の目標（月のゴールなど） */
export const isInner = (r: GoalRow, up: GoalRow | undefined): boolean =>
  up !== undefined &&
  r.owner_kind === up.owner_kind &&
  r.owner_scope_id === up.owner_scope_id &&
  r.owner_member_id === up.owner_member_id;

/** 段の名前：会社の層の名前・月のゴールは期・上につながない人の目標は「自主目標」 */
export function layerText(r: GoalRow, up: GoalRow | undefined, today: string): string {
  if (isInner(r, up)) return termText(r.period_start, r.period_end, today) || "内訳";
  if (r.owner_kind === "member" && r.parent_id === null && r.agreement === null) return "自主目標";
  return r.layer;
}
/** 題名：グループ・ほかの人の目標は持ち主を付け、上の段の目標は期を付ける */
export function goalTitle(r: GoalRow, up: GoalRow | undefined, today: string): string {
  if (isInner(r, up)) return r.title;
  const term = r.parent_id === null ? termText(r.period_start, r.period_end, today) : "";
  const who = r.mine || (r.parent_id === null && r.owner_kind === "scope") ? "" : `${ownerName(r)}：`;
  return `${who}${r.title}${term ? `（${term}）` : ""}`;
}

const kidsOf = (rows: readonly GoalRow[]): ReadonlyMap<string, readonly GoalRow[]> => {
  const m = new Map<string, GoalRow[]>();
  for (const r of rows) if (r.parent_id !== null) m.set(r.parent_id, [...(m.get(r.parent_id) ?? []), r]);
  return m;
};
export const byIdOf = <T extends { id: string }>(rows: readonly T[]): ReadonlyMap<string, T> =>
  new Map(rows.map((r) => [r.id, r] as const));

export function goalNodes(rows: readonly GoalRow[], today: string): TreeNode[] {
  const byId = byIdOf(rows);
  const kids = kidsOf(rows);
  return rows.map((r): TreeNode => {
    const up = r.parent_id === null ? undefined : byId.get(r.parent_id);
    const state = goalState(r, today, kids.get(r.id));
    return {
      id: r.id,
      parentId: up ? up.id : null,
      kind: "goal",
      layer: layerText(r, up, today),
      title: goalTitle(r, up, today),
      owner: goalOwner(r),
      ...(r.mine ? { mine: true } : {}),
      ...(state
        ? { status: { label: state.label, tone: state.tone, color_key: state.color_key }, tone: state.num }
        : {}),
      ...(r.period_end ? { due: dayText(r.period_end) } : {}),
      ...(r.target_value !== null ? { target: numText(r.target_value, r.unit, r.decimals), pct: r.pct ?? 0 } : {}),
      ...(r.actual_value !== null ? { actual: numText(r.actual_value, r.unit, r.decimals) } : {}),
      ...(r.unallocated !== null && r.unallocated > 0
        ? { unallocated: numText(r.unallocated, r.unit, r.decimals) }
        : {}),
      ...(r.can_edit ? {} : { fixed: true }),
    };
  });
}

/** 親へどう積み上がるか */
export function rollupText(r: GoalRow): string {
  const note = r.rollup_spec?.note ? `（${r.rollup_spec.note}）` : "";
  if (r.rollup_kind === "sum") return `そのまま足す${note}`;
  if (r.rollup_kind === "avg") return `平均する${note}`;
  if (r.rollup_kind === "convert") return `変換して足す（× ${numText(r.rollup_spec?.factor ?? null, null)}）${note}`;
  return `足さない${note}`;
}
export const SHOW_TEXT: Readonly<Record<ShowTo, string>> = {
  top: "経営層だけ",
  managers: "グループのマネージャーまで",
  group: "グループの全員",
  owner: "本人とグループのマネージャー",
  all: "会社の全員",
};

export interface DetailExtra {
  tickets?: readonly GoalTicket[];
  shows?: ReadonlyMap<string, ShowTo>;
  acts?: readonly NodeAct[];
}
export const todoOf = (t: GoalTicket): NodeTodo => ({
  id: t.id,
  title: t.title,
  done: t.done,
  href: `/tickets/${t.id}`,
  note: [t.done ? "済" : t.due_on ? dayText(t.due_on) : "", t.owner ?? ""].filter(Boolean).join(" · "),
});

/** 目標 1 本の右の面 */
export function goalDetail(r: GoalRow, rows: readonly GoalRow[], today: string, extra: DetailExtra = {}): NodeDetail {
  const kids = rows.filter((k) => k.parent_id === r.id);
  const state = goalState(r, today, kids);
  const num = (v: number | null): string => numText(v, r.unit, r.decimals);
  const left = r.target_value === null || r.actual_value === null ? null : Math.max(0, r.target_value - r.actual_value);
  const daysLeft = r.period_end && r.period_end >= today ? days(today, r.period_end) : null;
  const show = extra.shows?.get(r.id);
  const mine = extra.tickets?.filter((t) => t.goal_id === r.id) ?? [];
  const linked = [
    kids.length > 0 ? `下の目標 ${kids.length}` : "",
    mine.length > 0 ? `タスク ${mine.length}` : "",
  ].filter(Boolean);
  const facts = [
    left === null ? null : { k: "残り", v: daysLeft === null ? num(left) : `${num(left)}（残り ${daysLeft} 日）` },
    r.target_value === null ? { k: "目標値", v: "決めていない" } : null,
    r.parent_id === null ? null : { k: "積み上げ方", v: rollupText(r) },
    show ? { k: "見せる相手", v: SHOW_TEXT[show] } : null,
    r.unallocated === null
      ? null
      : { k: "未配分", v: r.unallocated > 0 ? num(r.unallocated) : "なし（配り切っています）" },
    { k: "実績の入れ方", v: r.actual_from === "tickets" ? "結んだタスクの完了を数える" : "人が入れる" },
    linked.length > 0 ? { k: "紐づくもの", v: linked.join(" · ") } : null,
  ].filter((f): f is { k: string; v: string } => f !== null);
  return {
    ...(r.why ? { why: r.why } : {}),
    ...(r.target_value === null
      ? {}
      : {
          progress: {
            label:
              r.actual_value === null
                ? `まだ実績がありません ／ ${num(r.target_value)}`
                : `${num(r.actual_value)} ／ ${num(r.target_value)}`,
            value: r.pct ?? 0,
            text: `${r.pct ?? 0}%`,
            ...(state ? { tone: state.num } : {}),
          },
        }),
    facts,
    ...(mine.length > 0 ? { todosTitle: "結んだタスク", todos: mine.map(todoOf) } : {}),
    ...(r.can_edit ? {} : { locked: "見るだけです。直せるのは、持ち主とグループのマネージャー、管理者です。" }),
    ...(extra.acts && extra.acts.length > 0 ? { acts: extra.acts } : {}),
  };
}

/** id の並びの行と、その先祖だけを残す（絞り込み・検索） */
export function keepUp(nodes: readonly TreeNode[], ids: ReadonlySet<string>): TreeNode[] {
  const up = new Map(nodes.map((n) => [n.id, n.parentId] as const));
  const keep = new Set<string>();
  for (const id of ids)
    for (let at: string | null = id; at !== null && !keep.has(at); at = up.get(at) ?? null) keep.add(at);
  return nodes.filter((n) => keep.has(n.id));
}
