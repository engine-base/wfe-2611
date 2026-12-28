// 「今日やること」（チケットの画面の中・K-2037）の、口の答えの形（11_tickets/K-2017.md「前提と制約」）。
export interface TodayStage {
  id: string;
  name: string;
  key: string | null;
  color_key: string | null;
}
export interface TodayChild {
  id: string;
  number: string;
  title: string;
  stage: TodayStage;
  due_on: string | null;
  estimate_minutes: number | null;
  actual_minutes: number | null;
  done: boolean;
  delegated_to_clone: boolean;
}
export interface TodayItem extends TodayChild {
  start_on: string | null;
  overdue: boolean;
  reason: "picked" | "carry" | "overdue" | "due" | "start";
  moved: "tomorrow" | "drop" | null;
  next_move: string | null;
  ai_pick: boolean;
  proposal: "tomorrow" | "handover" | "drop" | null;
  children: readonly TodayChild[];
}
export interface TodayPlan {
  state: "open" | "committed" | "closed";
  capacity_minutes: number | null;
  committed_at: string | null;
  closed_at: string | null;
  estimate_minutes: number;
  unestimated: number;
  over: boolean;
  candidate_count: number | null;
}
export interface TodayDay {
  date: string;
  today: string;
  view: "full" | "member";
  plan: TodayPlan;
  items: readonly TodayItem[];
  candidates: readonly TodayItem[];
  more: boolean;
}
export interface TodayNote<B> {
  state: "none" | "pending" | "ready" | "failed";
  requested_at: string | null;
  done_at: string | null;
  body: B | null;
}
export interface LetterBody {
  lead: string;
  text: string;
  asides?: Readonly<Partial<Record<"blocked" | "pool" | "orphan" | "finished" | "add", string>>>;
}
export interface CandidatesBody {
  ticket_ids: readonly string[];
  text: string;
  suggest_ticket_id: string | null;
  suggest_label: string | null;
}
export interface EveningBody {
  lead: string;
  text: string;
  moves: readonly { ticket_id: string; to: "tomorrow" | "handover" | "drop" }[];
}
export interface DigestLine {
  id: string;
  group: string;
  title: string;
  note: string;
  state: string;
  raise_group_id: string | null;
}
export interface DigestBody {
  from_on: string;
  to_on: string;
  conversations: number;
  decisions: number;
  items: readonly DigestLine[];
}
export interface TodayNotes {
  date: string;
  pc: "live" | "asleep";
  backlog: { days: number; conversations: number };
  letter: TodayNote<LetterBody>;
  candidates: TodayNote<CandidatesBody>;
  evening: TodayNote<EveningBody>;
  digest: TodayNote<DigestBody>;
}
export type QueueKey = "blocked" | "pool" | "orphan";
export interface QueueCounts {
  blocked: number;
  pool: number;
  orphan: number;
}
export interface QueueRow {
  id: string;
  number: string;
  title: string;
  stage: TodayStage;
  owner: { member_id: string; name: string; ai: boolean };
  due_on: string | null;
  estimate_minutes: number | null;
  overdue: boolean;
  next_move: string | null;
  reason: { kind: string; text: string | null } | null;
  since: string;
  goal: { id: string; title: string } | null;
}
export interface TodayQueue {
  view: string;
  counts: QueueCounts;
  rows: readonly QueueRow[];
  more: boolean;
}

/** 画面の中だけで持つ選び：朝に選んだチケット（選んだ順）・夕方の行き先 */
export type Move = "tomorrow" | "drop";
export interface TodayUi {
  picked: readonly string[];
  moves: Readonly<Record<string, Move>>;
}
export type TodayMode = "day" | "morning" | "evening";
/** 押している物：pick＝朝の計画を直している／close＝残りを整理している */
export type TodayEdit = "pick" | "close" | null;
