// タスク /tasks（K-2017）の決まりの関数・その 2：字の決まり（分・期限・時刻）と、一覧のほかの見え方
//   （道しるべ・詰まっている・引き継げる仕事・行き先のないタスク・会話のまとめ・どの形で出すか・カンバン・ガント）。
//   口を呼ばない・React を描かない。今日は口の答えの today で決まる（自分の時計を読まない）。時刻の字は日本時間。
//   task-data.ts がここを読み、同じ名前で出し直す（画面と試験は task-data.ts から読む）
import { colorOf } from "@/components/k/color-of";
import type { GanttRow, LegendStage } from "@/features/F7/gantt/views";
import type { KanbanCardData, KanbanLaneData } from "@/features/V2/kanban";
import type { TaskPickData } from "./filter";
import type { TasksNavData } from "./nav";
import type { DigestGroupData, TasksDigestViewProps, TasksQueueViewProps } from "./others";
import type { ActData, TaskColData, TaskRowData } from "./rows";
import type { TasksBoardData, TasksGanttData } from "./views";

// ---- 口の答えの形（11_tickets/K-2017.md「前提と制約」） ----
export interface TaskStage {
  id: string;
  name: string;
  key: string | null;
  color_key: string | null;
}
export interface TaskChild {
  id: string;
  number: string;
  title: string;
  stage: TaskStage;
  due_on: string | null;
  estimate_minutes: number | null;
  actual_minutes: number | null;
  done: boolean;
  delegated_to_clone: boolean;
}
export interface TaskDayItem extends TaskChild {
  start_on: string | null;
  overdue: boolean;
  reason: "picked" | "carry" | "overdue" | "due" | "start";
  moved: "tomorrow" | "drop" | null;
  next_move: string | null;
  ai_pick: boolean;
  proposal: "tomorrow" | "handover" | "drop" | null;
  children: readonly TaskChild[];
}
export interface TaskPlan {
  state: "open" | "committed" | "closed";
  capacity_minutes: number | null;
  committed_at: string | null;
  closed_at: string | null;
  estimate_minutes: number;
  unestimated: number;
  over: boolean;
  candidate_count: number | null;
}
export interface TaskDay {
  date: string;
  today: string;
  view: "full" | "member";
  plan: TaskPlan;
  items: readonly TaskDayItem[];
  candidates: readonly TaskDayItem[];
  more: boolean;
}
export interface TaskNote<B> {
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
export interface DigestItem {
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
  items: readonly DigestItem[];
}
export interface TaskNotes {
  date: string;
  pc: "live" | "asleep";
  backlog: { days: number; conversations: number };
  letter: TaskNote<LetterBody>;
  candidates: TaskNote<CandidatesBody>;
  evening: TaskNote<EveningBody>;
  digest: TaskNote<DigestBody>;
}
export type QueueViewKey = "blocked" | "pool" | "orphan";
export interface QueueCounts {
  blocked: number;
  pool: number;
  orphan: number;
}
export interface QueueRow {
  id: string;
  number: string;
  title: string;
  stage: TaskStage;
  owner: { member_id: string; name: string; ai: boolean };
  due_on: string | null;
  estimate_minutes: number | null;
  overdue: boolean;
  next_move: string | null;
  reason: { kind: string; text: string | null } | null;
  since: string;
  goal: { id: string; title: string } | null;
}
export interface TaskQueue {
  view: string;
  counts: QueueCounts;
  rows: readonly QueueRow[];
  more: boolean;
}

// ---- 字の決まり ----
const JST_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"] as const;
const pad2 = (n: number): string => String(n).padStart(2, "0");
/** 時刻（ISO）を日本時間の暦に直す（getUTC… で読む） */
const jst = (iso: string): Date => new Date(new Date(iso).getTime() + JST_MS);
const ymdDate = (ymd: string): Date => new Date(`${ymd}T00:00:00Z`);

/** 分の字：60 分より短ければ「20分」・60 分からは「1h35」 */
export const minutesText = (n: number): string => (n < 60 ? `${n}分` : `${Math.floor(n / 60)}h${pad2(n % 60)}`);
/** 次の日（YYYY-MM-DD） */
export const nextDay = (ymd: string): string => new Date(ymdDate(ymd).getTime() + DAY_MS).toISOString().slice(0, 10);
/** ［明日へ］で書く開始日（from の次の日）。期限がその日より前のチケットには書けない（開始日は期限より後に出来ない）ので null。
 *   その時は今日の分から外すだけにする（次の日に「今日が期限」「期限切れ」の候補として出る） */
export function startTomorrow(t: { due_on: string | null } | undefined, from: string): string | null {
  const next = nextDay(from);
  return t?.due_on && t.due_on < next ? null : next;
}
/** 「12/31」（頭の 0 は付けない） */
export const mdText = (ymd: string): string => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
/** 期限の字：今日・明日・ほかは「12/31」。無ければ出さない */
export function dueText(due: string | null, today: string): string | undefined {
  if (!due) return undefined;
  if (due === today) return "今日";
  return due === nextDay(today) ? "明日" : mdText(due);
}
/** 「12月30日（水）」 */
export const dayTitle = (ymd: string): string =>
  `${Number(ymd.slice(5, 7))}月${Number(ymd.slice(8, 10))}日（${WEEK[ymdDate(ymd).getUTCDay()]}）`;
/** 時刻の字「7:42」（日本時間） */
export function hmText(iso: string): string {
  const d = jst(iso);
  return `${d.getUTCHours()}:${pad2(d.getUTCMinutes())}`;
}
/** 日付と時刻の字「12/28（月）7:30」（日本時間） */
export function atText(iso: string): string {
  const d = jst(iso);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WEEK[d.getUTCDay()]}）${hmText(iso)}`;
}
/** 状態を、色のタグと列の形に直す */
export const laneOf = (s: TaskStage): KanbanLaneData => ({
  id: s.id,
  name: s.name,
  color: colorOf({ color_key: s.color_key }),
  ...(s.key === "done" ? { done: true } : {}),
});
const noteOf = (nextMove: string | null): { note?: string } => (nextMove ? { note: `次の一手：${nextMove}` } : {});

// ---- 道しるべ・どの形で出すか ----
export const navOf = (counts: QueueCounts, current: TasksNavData["current"]): TasksNavData => ({ current, ...counts });

export type TaskScreen = "noaccess" | "setup" | "empty" | "member" | "full";
/** どの形で出すか：読めない（403）→ 見られない／チケットが 1 本も無い → 設定前か空／会社の役がメンバー → 配られた分だけ */
export function screenOf(a: { forbidden: boolean; view: string | null; setupLeft: number; any: boolean }): TaskScreen {
  if (a.forbidden) return "noaccess";
  if (!a.any) return a.setupLeft > 0 ? "setup" : "empty";
  return a.view === "member" ? "member" : "full";
}

// ---- 詰まっている・引き継げる仕事・行き先のないタスク ----
export type QueueView = Pick<
  TasksQueueViewProps,
  "title" | "sub" | "rows" | "cols" | "search" | "picks" | "note" | "ai"
>;
export const BLOCKED_COLS: readonly TaskColData[] = [
  { key: "title", label: "やること" },
  { key: "owner", label: "担当" },
  { key: "reason", label: "理由" },
  { key: "since", label: "いつから" },
  { key: "act", label: "一手" },
];
/** 引き継げる仕事・行き先のないタスクの列：担当を出し、行の中で操作できる */
export const QUEUE_COLS: readonly TaskColData[] = [
  { key: "title", label: "題名" },
  { key: "owner", label: "担当" },
  { key: "due", label: "期限" },
  { key: "time", label: "見込み" },
  { key: "act", label: "操作" },
];
const ORPHAN_PICKS: readonly TaskPickData[] = [
  { key: "all", label: "すべて" },
  { key: "late", label: "期限切れ" },
  { key: "ai", label: "AIの分" },
];
type Why = Pick<TaskRowData, "tag" | "note">;
/** 詰まっている理由の札と補足（保留の補足は、チケットに書いた保留の理由） */
const WHY: Readonly<Record<string, (text: string | null) => Why>> = {
  hold: (text) => ({ tag: { label: "保留", tone: "warning" }, ...(text ? { note: text } : {}) }),
  approval: () => ({ tag: { label: "承認待ち", tone: "warning" }, note: "あなたの承認で止まっている" }),
  stopped: () => ({ tag: { label: "スキルが止まった", tone: "danger" }, note: "運営が直しています" }),
  pc: () => ({ tag: { label: "PC が閉じている", tone: "neutral" }, note: "あなたの PC が起きたら続きから" }),
};
const OPEN_APPROVALS: readonly ActData[] = [{ label: "承認待ちを開く", variant: "primary", href: "/approvals" }];
const TAKE: readonly ActData[] = [{ label: "引き継ぐ", variant: "outlined" }];
const PICK_GOAL: readonly ActData[] = [{ label: "目標を選ぶ", variant: "outlined" }];
const MORE_NOTE = "多いので、先の 50 件だけ出しています。";

/** いつから止まっているか：「12日」・1 日より短ければ「14時間」 */
function sinceText(since: string, now: string): string {
  const ms = Math.max(0, new Date(now).getTime() - new Date(since).getTime());
  const days = Math.floor(ms / DAY_MS);
  return days >= 1 ? `${days}日` : `${Math.max(1, Math.floor(ms / (60 * 60 * 1000)))}時間`;
}
const queueBase = (r: QueueRow): TaskRowData => ({
  id: r.id,
  number: r.number,
  title: r.title,
  level: "single",
  stage: laneOf(r.stage),
  owner: r.owner.name,
  ...(r.owner.ai ? { ai: true } : {}),
});
function blockedRow(r: QueueRow, now: string): TaskRowData {
  const kind = r.reason?.kind ?? "";
  const open: readonly ActData[] = [{ label: "チケットを開く", variant: "ghost", href: `/tickets/${r.id}` }];
  return {
    ...queueBase(r),
    ...(WHY[kind]?.(r.reason?.text ?? null) ?? {}),
    since: sinceText(r.since, now),
    acts: kind === "approval" ? OPEN_APPROVALS : open,
  };
}
function listRow(r: QueueRow, today: string, orphan: boolean): TaskRowData {
  const due = dueText(r.due_on, today);
  return {
    ...queueBase(r),
    ...(due ? { due } : {}),
    ...(r.estimate_minutes !== null ? { time: minutesText(r.estimate_minutes) } : {}),
    ...noteOf(r.next_move),
    ...(orphan ? { tag: { label: "行き先がない", tone: "danger" } as const } : {}),
    ...(r.overdue ? { tone: "danger" as const } : {}),
    ...(orphan ? { acts: PICK_GOAL } : r.owner.ai ? {} : { acts: TAKE }),
  };
}

/** 道しるべの 3 つの見え方（表の題・列・行・絞り込み）。AI の文（aside）は在る時だけ出す */
export function queueOf(
  view: QueueViewKey,
  q: TaskQueue,
  x: { aiName: string | null; today: string; now: string; aside: string | null },
): QueueView {
  const tail = {
    ...(q.more ? { note: MORE_NOTE } : {}),
    ...(x.aside ? { ai: { text: x.aside, acts: [] } } : {}),
  };
  if (view === "blocked")
    return {
      title: "詰まっている",
      sub: "詰まっている物には必ず理由が付き、理由ごとに次の一手が出ます",
      cols: BLOCKED_COLS,
      search: "やること・担当・理由で探す",
      rows: q.rows.map((r) => blockedRow(r, x.now)),
      ...tail,
    };
  if (view === "pool")
    return {
      title: "引き継げる仕事",
      sub: "同じグループで、ほかの人が担当している仕事です",
      cols: QUEUE_COLS,
      search: "題名・担当・次の一手で探す",
      rows: q.rows.map((r) => listRow(r, x.today, false)),
      ...tail,
    };
  return {
    title: "行き先のないタスク",
    sub: "どの目標にも紐づいていないタスクです。目標を選ぶまで赤で残ります",
    cols: QUEUE_COLS,
    search: "題名・担当・理由で探す",
    picks: ORPHAN_PICKS,
    rows: q.rows.map((r) => listRow(r, x.today, true)),
    ...tail,
  };
}

// ---- 昨日の会話をまとめた ----
interface DigestRule {
  key: string;
  title: string;
  /** 出す行の state（消した・戻した・送った行は出さない。捨てた行は消した形で持つ） */
  shown: readonly string[];
  acts: readonly ActData[];
}
const DIGEST_RULES: readonly DigestRule[] = [
  {
    key: "learned",
    title: "覚えた（あなたの記憶）",
    shown: ["kept"],
    acts: [
      { label: "直す", variant: "ghost" },
      { label: "消す", variant: "ghost" },
    ],
  },
  {
    key: "merged",
    title: "まとめた（前と後を残しています）",
    shown: ["kept"],
    acts: [{ label: "戻す", variant: "ghost" }],
  },
  {
    key: "raise",
    title: "上のグループに上げる候補（送るまで上がりません）",
    shown: ["kept"],
    acts: [
      { label: "上げ先を変える", variant: "ghost" },
      { label: "送る", variant: "outlined" },
    ],
  },
  {
    key: "dropped",
    title: "捨てた（今回だけの話）",
    shown: ["removed"],
    acts: [{ label: "拾い直す", variant: "ghost" }],
  },
  { key: "upper", title: "上のグループで変わったこと", shown: ["kept", "removed", "sent"], acts: [] },
];

/** 会話のまとめ：範囲の 1 行と、区画ごとの行（行の無い区画は出さない） */
export function digestOf(body: DigestBody, doneAt: string | null): TasksDigestViewProps {
  const at = doneAt ? ` · ${hmText(doneAt)} にまとめた（あなたの PC で読みました）` : "";
  const groups: DigestGroupData[] = DIGEST_RULES.map((g) => ({
    key: g.key,
    title: g.title,
    items: body.items
      .filter((i) => i.group === g.key && g.shown.includes(i.state))
      .map((i) => ({ id: i.id, title: i.title, note: i.note, acts: g.acts })),
  })).filter((g) => g.items.length > 0);
  return {
    range: `${mdText(body.from_on)}〜${mdText(body.to_on)} · 会話 ${body.conversations} · 承認・差し戻し ${body.decisions}${at}`,
    groups,
  };
}

// ---- カンバン・ガント ----
const BOARD_NOTE = "列は会社の状態の一覧のとおりに並びます。";
const local = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
const shift = (d: Date, days: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const slash = (d: Date): string => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
const timeOf = (t: TaskChild): string | undefined => {
  if (t.done && t.actual_minutes !== null) return `実 ${minutesText(t.actual_minutes)}`;
  return t.estimate_minutes !== null ? minutesText(t.estimate_minutes) : undefined;
};

export interface BoardWho {
  me: string;
  aiName: string;
  hrefOf: (id: string) => string;
  open: string | null;
}
/** カンバン：列は会社の状態の並び・カードは今日の分と候補 */
export function boardOf(d: TaskDay, stages: readonly TaskStage[], x: BoardWho): TasksBoardData {
  const cards: KanbanCardData[] = [...d.items, ...d.candidates].map((t) => {
    const due = dueText(t.due_on, d.today);
    const time = timeOf(t);
    const kids = t.children.length;
    return {
      id: t.id,
      laneId: t.stage.id,
      number: t.number,
      title: t.title,
      href: x.hrefOf(t.id),
      ...(due
        ? {
            due: {
              label: due,
              ...(t.overdue && !t.done ? { late: true } : {}),
              ...(t.due_on === d.today ? { today: true } : {}),
            },
          }
        : {}),
      owner: t.delegated_to_clone ? { id: x.aiName, name: x.aiName, ai: true } : { id: x.me, name: x.me },
      ...(kids > 0 ? { progress: { done: t.children.filter((c) => c.done).length, total: kids } } : {}),
      ...(time ? { estimate: time } : {}),
      ...(t.id === x.open ? { selected: true } : {}),
    };
  });
  return { lanes: stages.map(laneOf), cards, note: BOARD_NOTE };
}

/** ガント：開始日か期限の在る今日の分と候補（期限なしの件数は別に数える） */
export function ganttOf(d: TaskDay, stages: readonly TaskStage[], x: Pick<BoardWho, "me" | "aiName">): TasksGanttData {
  const all = [...d.items, ...d.candidates];
  const dated = all.filter((t) => t.due_on !== null || t.start_on !== null);
  const rows: GanttRow[] = dated.map((t) => {
    const start = local(t.start_on ?? t.due_on ?? d.today);
    const end = local(t.due_on ?? t.start_on ?? d.today);
    return {
      id: t.id,
      number: t.number,
      title: `${t.number} ${t.title}`,
      owner: t.delegated_to_clone ? x.aiName : x.me,
      stage: t.stage.name,
      color: colorOf({ color_key: t.stage.color_key }),
      ...(t.done ? { done: true } : {}),
      kind: "task",
      start: start <= end ? start : end,
      end,
      ...(t.overdue && !t.done ? { late: true } : {}),
    };
  });
  const today = local(d.today);
  const times = rows.flatMap((r) => [r.start.getTime(), (r.end ?? r.start).getTime()]);
  const min = times.length > 0 ? new Date(Math.min(...times)) : today;
  const max = times.length > 0 ? new Date(Math.max(...times)) : today;
  const legend: LegendStage[] = stages.map((s) => ({ id: s.id, name: s.name, key: s.key, color_key: s.color_key }));
  return {
    rows,
    stages: legend,
    range: { start: shift(min < today ? min : today, -4), end: shift(max > today ? max : today, 16) },
    today,
    noDateCount: all.filter((t) => t.due_on === null).length,
    summary: rows.length > 0 ? `${rows.length} 件・${slash(min)}〜${slash(max)}` : "0 件",
  };
}
