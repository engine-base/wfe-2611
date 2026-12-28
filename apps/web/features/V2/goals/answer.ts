// 目標の口（K-2053）の答えの形。契約 05_flow/screen_api.d/K-2053.py と app.goal_rows の列に合わせる。
//   読めたかの確かめは形の要の鍵だけ（中の値の欠けは、字にする関数が「無い」として出す）

/** 木の 1 行（app.goal_rows の列） */
export interface GoalRow {
  id: string;
  parent_id: string | null;
  depth: number;
  owner_kind: "scope" | "member" | "ai";
  owner_scope_id: string | null;
  owner_member_id: string | null;
  owner_name: string | null;
  layer: string;
  title: string;
  why: string | null;
  unit: string | null;
  decimals: number;
  target_value: number | null;
  actual_value: number | null;
  pct: number | null;
  period_start: string | null;
  period_end: string | null;
  ended_at: string | null;
  version: number;
  revised_at: string | null;
  rollup_kind: "sum" | "avg" | "convert" | "none" | null;
  rollup_spec: { factor?: number; note?: string } | null;
  actual_from: "manual" | "tickets";
  allocated: number | null;
  unallocated: number | null;
  agreement: "agreed" | "waiting" | "declined" | null;
  mine: boolean;
  can_edit: boolean;
  entry_mode?: "add" | "latest";
}
/** 目標に結んだチケット */
export interface GoalTicket {
  id: string;
  number: string;
  title: string;
  goal_id: string;
  owner_id: string | null;
  owner: string | null;
  ai: boolean;
  done: boolean;
  due_on: string | null;
  minutes: number | null;
  start_on: string;
}
/** 課題・仮説・施策の行（app.goal_plan_rows） */
export interface PlanRow {
  id: string;
  parent_id: string | null;
  goal_id: string;
  kind: "need" | "hypothesis" | "measure";
  title: string;
  owner_member_id: string | null;
  owner_ai: boolean;
  owner_name: string | null;
  status_label: string | null;
  status_tone: "success" | "warning" | "danger" | "progress" | "neutral" | null;
  start_on: string | null;
  end_on: string | null;
  note: string | null;
}
export interface SpendRow {
  id: string;
  title: string;
  budget: number | null;
  cost: number | null;
  minutes: number | null;
  outcome: string | null;
  verdict_label: string | null;
  verdict_tone: "success" | "warning" | "danger" | "progress" | "neutral" | null;
}
export interface LooseA {
  id: string;
  number: string;
  title: string;
  owner: string | null;
  why: "ended" | "undecided" | "unset";
  can_move: boolean;
}
export interface GroupA {
  id: string;
  parent_id: string | null;
  name: string;
  can_edit: boolean;
}
/** 自分のAI の案（app.goal_ai_notes_of の 1 行） */
export interface GoalNote<B = Record<string, unknown>> {
  state: "pending" | "ready" | "failed";
  body: (B & { text: string }) | null;
  requested_at?: string;
}
export type ShowTo = "top" | "managers" | "group" | "owner" | "all";
export interface GoalBoard {
  today: string;
  pc: boolean;
  member_id: string;
  ai_name: string;
  role: string;
  layers: readonly string[];
  groups: readonly GroupA[];
  units: readonly string[];
  shows: readonly { goal_id: string; show_to: ShowTo | null; rule: ShowTo }[];
  tickets: readonly GoalTicket[];
  loose_count: number;
  loose: readonly LooseA[];
  rows: readonly GoalRow[];
  plan: readonly PlanRow[];
  spend: readonly SpendRow[];
  landing: GoalNote | null;
}
export interface GoalEntry {
  id: string;
  occurred_on: string;
  value: number;
  note: string | null;
  by: string | null;
  can_remove: boolean;
}
export interface GoalTrend {
  goal_id: string;
  today: string;
  landing: number | null;
  points: readonly { on: string; total: number | null }[];
  months: readonly { month: string; before: number | null; total: number | null; target: number | null }[];
  entries: readonly GoalEntry[];
}

export interface ReceiverA {
  key: string;
  owner_kind: GoalRow["owner_kind"];
  name: string | null;
  layer: string;
  me: boolean;
  mode: HandMode;
  child_goal_id: string | null;
  value: number | null;
  agreed_value: number | null;
  agreement: GoalRow["agreement"];
  actual: number | null;
  unit: string | null;
  rollup_kind: GoalRow["rollup_kind"];
}
export type HandMode = "agree" | "direct";
export type DownTo = "all" | "groups" | "members" | "ai" | "none";
export type SideTo = "show" | "hide";
export interface VisibilityA {
  key: string;
  label: string;
  show_to: ShowTo;
  down: DownTo | null;
  side: SideTo | null;
  version: number;
  can_edit: boolean;
}
export interface ModeA {
  key: string;
  path: string;
  base: HandMode;
  version: number;
  can_edit: boolean;
}
export interface UnitA {
  label: string;
  symbol: string;
  decimals: number;
}
export interface GoalAllocation {
  goal_id: string;
  version: number;
  alloc_version: number;
  hand_mode: HandMode | null;
  can_edit: boolean;
  pc: boolean;
  can_layers: boolean;
  receivers: readonly ReceiverA[];
  visibility: readonly VisibilityA[];
  modes: readonly ModeA[];
  units: readonly UnitA[];
  goal: GoalRow;
  children: readonly GoalRow[];
  linkable: readonly GoalRow[];
}

export interface GoalVersionA {
  version: number;
  title: string | null;
  target_value: number | null;
  unit: string | null;
  period_start: string | null;
  period_end: string | null;
  reason: string | null;
  changed_at: string;
  by: string | null;
  marked: number;
  looked: number;
}
export interface LinkedTicketA {
  id: string;
  number: string;
  title: string;
  owner: string | null;
  done: boolean;
  goal_id: string | null;
  from_goal_id: string | null;
  changed: boolean;
  can_move: boolean;
}
export type LinkTo = "retarget" | "self" | "stop";
export interface GoalRevision {
  goal_id: string;
  version: number;
  can_edit: boolean;
  ended_at: string | null;
  pc: boolean;
  ai_name: string;
  versions: readonly GoalVersionA[];
  tickets: readonly LinkedTicketA[];
  goal: GoalRow;
  rows: readonly GoalRow[];
  target: number | null;
  cascade: readonly { goal_id: string; parent_id: string; from: number; to: number }[];
  cascade_note: GoalNote | null;
  settle_note: GoalNote<{
    items: readonly { ticket_id: string; to: LinkTo; goal_id: string | null }[];
  }> | null;
  plan: readonly PlanRow[];
  targets: readonly { id: string; label: string }[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const has = (v: unknown, lists: readonly string[], objs: readonly string[] = []): boolean =>
  isObj(v) && lists.every((k) => Array.isArray(v[k])) && objs.every((k) => isObj(v[k]));

export const isBoard = (v: unknown): v is GoalBoard =>
  has(v, ["layers", "groups", "units", "shows", "tickets", "loose", "rows", "plan", "spend"]);
export const isTrend = (v: unknown): v is GoalTrend => has(v, ["points", "months", "entries"]);
export const isAllocation = (v: unknown): v is GoalAllocation =>
  has(v, ["receivers", "visibility", "modes", "units", "children", "linkable"], ["goal"]);
export const isRevision = (v: unknown): v is GoalRevision =>
  has(v, ["versions", "tickets", "rows", "cascade", "plan", "targets"], ["goal"]);
