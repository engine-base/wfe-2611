// タスク /tasks（K-2017）の決まりの関数：口の答え（getMyTaskDay・getMyTaskNotes ほか）を、下絵の部品（TasksView・TasksQueueView・TasksDigestView）の props に直す。
//   口を呼ばない・React を描かない。今日は口の答えの today で決まる（自分の時計を読まない）。時刻の字は日本時間。
//   字の決まりと、一覧のほかの見え方（道しるべ・詰まっている ほか・会話のまとめ・カンバン・ガント）は task-data-more.ts（ここから同じ名前で出し直す）
import type { CapacityData, LetterData, TaskDayParts } from "./day";
import type { ActData, TagData, TaskColData, TaskDetailData } from "./rows";
import type { TaskFactData, TaskGroupData, TaskLogData, TaskRowData } from "./rows";
import { atText, dayTitle, dueText, hmText, laneOf, minutesText } from "./task-data-more";
import type { CandidatesBody, TaskChild, TaskDay, TaskDayItem, TaskNotes, TaskStage } from "./task-data-more";

export { atText, boardOf, dayTitle, digestOf, dueText, ganttOf, hmText, laneOf } from "./task-data-more";
export { mdText, minutesText, navOf, nextDay, queueOf, screenOf, startTomorrow } from "./task-data-more";
export { BLOCKED_COLS, QUEUE_COLS } from "./task-data-more";
export type { BoardWho, CandidatesBody, DigestBody, DigestLine, EveningBody, LetterBody } from "./task-data-more";
export type { QueueCounts, QueueRow, QueueView, QueueViewKey, TaskChild, TaskDay, TaskDayItem } from "./task-data-more";
export type { TaskNote, TaskNotes, TaskPlan, TaskQueue, TaskScreen, TaskStage } from "./task-data-more";

/** 画面の中だけで持つ選び：朝に選んだチケット（選んだ順）・夕方の行き先・開いている 1 件 */
export interface TaskUi {
  picked: readonly string[];
  moves: Readonly<Record<string, "tomorrow" | "drop">>;
  open: string | null;
}
export type TaskMode = "day" | "morning" | "evening";
/** 押している物：pick＝朝の計画を直している／close＝夕方の整理をしている */
export type TaskEdit = "pick" | "close" | null;
/** 承認待ちの 1 行（口 listApprovalQueue の行のうち、この画面が使う欄） */
export interface WaitRow {
  id: string;
  title: string;
  from_name: string;
  due_on: string | null;
  kind: string;
  decide_inline: boolean;
  created_at: string;
}
/** AI が進めている 1 行 */
export interface AiRow {
  id: string;
  number: string;
  title: string;
  stage: TaskStage;
}
/** 最新の実行（口 listTicketRuns の先頭の行のうち、この画面が使う欄） */
export interface TaskRun {
  status: string;
  reason_kind: string | null;
  stopped_reason: string | null;
  hook: { why: string; next: string } | null;
}
type HrefOf = (id: string) => string;

const AI_FALLBACK = "AI";
const WAIT_COLS: readonly TaskColData[] = [
  { key: "title", label: "内容" },
  { key: "due", label: "期限・待ち" },
  { key: "act", label: "操作" },
];
// 列（自分の分は担当を出さない・AI の分は担当を出す）。下絵の仮の値 sample.ts も同じ物を読む
export const AI_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "owner", label: "担当者" },
];
export const DONE_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "time", label: "実績" },
];
export const SUB_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "time", label: "見込み" },
];
const SEND: readonly ActData[] = [{ label: "送る", variant: "outlined" }];
const PICKED: TagData = { label: "今日の分", tone: "progress" };
const CARRY: TagData = { label: "持ち越し", tone: "warning" };
const MOVE_TAG: Readonly<Record<"tomorrow" | "drop", TagData>> = {
  tomorrow: { label: "明日へ", tone: "neutral" },
  drop: { label: "消す", tone: "neutral" },
};

/** 朝・日中・夕方のどれで出すか */
export function modeOf(d: TaskDay, edit: TaskEdit): TaskMode {
  if (d.plan.state === "closed" || d.date < d.today) return "day";
  if (d.plan.state === "open") return "morning";
  if (edit === "pick") return "morning";
  return edit === "close" && d.date === d.today ? "evening" : "day";
}

// ---- 行 ----
interface RowOpts {
  today: string;
  open?: string | null;
  hrefOf?: HrefOf;
  tagOf?: (t: TaskDayItem) => TagData | undefined;
}
function timeOf(t: TaskChild): string | undefined {
  if (t.done && t.actual_minutes !== null) return `実 ${minutesText(t.actual_minutes)}`;
  return t.estimate_minutes !== null ? minutesText(t.estimate_minutes) : undefined;
}
function baseRow(t: TaskChild, level: TaskRowData["level"], o: RowOpts): TaskRowData {
  const due = dueText(t.due_on, o.today);
  const time = timeOf(t);
  return {
    id: t.id,
    number: t.number,
    title: t.title,
    level,
    stage: laneOf(t.stage),
    ...(t.done ? { done: true } : {}),
    ...(t.delegated_to_clone ? { ai: true } : {}),
    ...(due ? { due } : {}),
    ...(time ? { time } : {}),
    ...(o.open === t.id ? { selected: true } : {}),
    ...(o.hrefOf ? { href: o.hrefOf(t.id) } : {}),
  };
}
/** チケットを一覧の行に直す（子の在る物は、親の行の下に子の行） */
export function rowsOf(items: readonly TaskDayItem[], o: RowOpts): TaskRowData[] {
  return items.flatMap((t) => {
    const kids = t.children.length;
    const tag = o.tagOf?.(t);
    const head: TaskRowData = {
      ...baseRow(t, kids > 0 ? "parent" : "single", o),
      ...(kids > 0 ? { progress: `${t.children.filter((c) => c.done).length}/${kids}` } : {}),
      ...(t.overdue && !t.done ? { tone: "danger" as const } : {}),
      ...(t.next_move ? { note: `次の一手：${t.next_move}` } : {}),
      ...(tag ? { tag } : {}),
    };
    return [head, ...t.children.map((c) => baseRow(c, "child", o))];
  });
}

// ---- 区画 ----
export interface GroupCtx {
  aiName: string | null;
  wait: readonly WaitRow[];
  ai: readonly AiRow[];
  hrefOf?: HrefOf;
}
function waitGroup(d: TaskDay, ui: TaskUi, x: GroupCtx): TaskGroupData {
  const rows: TaskRowData[] = x.wait.map((w) => {
    const due = dueText(w.due_on, d.today);
    return {
      id: w.id,
      title: w.title,
      level: "single",
      icon: "mail",
      owner: w.from_name,
      ...(due ? { due } : {}),
      ...(w.decide_inline ? { acts: SEND } : {}),
      ...(ui.open === w.id ? { selected: true } : {}),
      ...(x.hrefOf ? { href: x.hrefOf(w.id) } : {}),
    };
  });
  return {
    key: "wait",
    title: "承認待ち",
    count: rows.length,
    rows,
    cols: WAIT_COLS,
    link: { label: "承認待ちへ", href: "/approvals" },
  };
}
function aiGroup(ui: TaskUi, x: GroupCtx): TaskGroupData {
  const name = x.aiName ?? AI_FALLBACK;
  const rows: TaskRowData[] = x.ai.map((a) => ({
    id: a.id,
    number: a.number,
    title: a.title,
    level: "single",
    stage: laneOf(a.stage),
    owner: name,
    ai: true,
    ...(ui.open === a.id ? { selected: true } : {}),
    ...(x.hrefOf ? { href: x.hrefOf(a.id) } : {}),
  }));
  return {
    key: "ai",
    title: `${name}が進めている`,
    count: rows.length,
    rows,
    cols: AI_COLS,
    link: { label: "動きを見る", href: "/ai" },
  };
}
function eveningTag(t: TaskDayItem, ui: TaskUi, aiName: string): TagData | undefined {
  const mine = ui.moves[t.id];
  if (mine) return MOVE_TAG[mine];
  if (t.proposal === "tomorrow") return { label: "案：明日へ", tone: "ai" };
  if (t.proposal === "handover") return { label: `案：${aiName}に引き継ぐ`, tone: "ai" };
  return t.proposal === "drop" ? { label: "案：消す", tone: "ai" } : undefined;
}
/** 今日の分の残り（終えていない・締めで動かしていない物） */
export const leftOf = (d: TaskDay): TaskDayItem[] => d.items.filter((t) => !t.done && t.moved === null);

/** 一覧の区画（朝＝候補と承認待ち／日中＝今日のタスク・承認待ち・AI が進めている・完了／夕方＝残ったもの／別の日＝その日のタスク） */
export function groupsOf(d: TaskDay, mode: TaskMode, ui: TaskUi, x: GroupCtx): TaskGroupData[] {
  const o: RowOpts = { today: d.today, open: ui.open, ...(x.hrefOf ? { hrefOf: x.hrefOf } : {}) };
  const group = (
    key: string,
    title: string,
    items: readonly TaskDayItem[],
    more: Partial<RowOpts> = {},
  ): TaskGroupData => ({
    key,
    title,
    count: items.length,
    rows: rowsOf(items, { ...o, ...more }),
  });
  if (mode === "morning") {
    const picked = new Set(ui.picked);
    const tagOf = (t: TaskDayItem): TagData | undefined => {
      if (picked.has(t.id)) return PICKED;
      return t.reason === "carry" ? CARRY : undefined;
    };
    const title = x.aiName ? `${x.aiName}の候補` : "今日の候補";
    return [group("cand", title, [...leftOf(d), ...d.candidates], { tagOf }), waitGroup(d, ui, x)];
  }
  if (mode === "evening") {
    const name = x.aiName ?? AI_FALLBACK;
    return [group("left", "残ったもの", leftOf(d), { tagOf: (t) => eveningTag(t, ui, name) })];
  }
  if (d.date !== d.today) return [group("day", `${dayTitle(d.date)}のタスク`, [...d.items, ...d.candidates])];
  return [
    group("today", "今日のタスク", leftOf(d)),
    waitGroup(d, ui, x),
    aiGroup(ui, x),
    {
      ...group(
        "done",
        "完了",
        d.items.filter((t) => t.done),
      ),
      cols: DONE_COLS,
    },
  ];
}

// ---- 一日の流れの部品 ----
const CAPACITY_NOTE = "見込みの合計が使える時間を超えても、確定できます。";
const CAPACITY_ACT = "使える時間を変える";
const MORE_CANDIDATES = "候補が多いので、先の 50 本だけ出しています。残りはチケットの一覧で見られます";

/** 朝の「見込みと使える時間」：数 3 つ（見込み・使える時間・空き）と文。AI の候補の文が在ればその文と、AI が付けた押す物 */
export function capacityOf(
  estimate: number,
  unestimated: number,
  capacity: number | null,
  ai: CandidatesBody | null,
): CapacityData {
  const free = capacity === null ? null : capacity - estimate;
  const own = (): string => {
    if (free === null) return "使える時間を入れると、見込みと比べられます。";
    return free >= 0
      ? `まだ ${minutesText(free)} 空いています。`
      : `見込みが使える時間を ${minutesText(-free)} 超えています。`;
  };
  const suggest = ai?.suggest_ticket_id && ai.suggest_label ? ai.suggest_label : null;
  return {
    stats: [
      { label: "見込み", value: minutesText(estimate) },
      { label: "使える時間", value: capacity === null ? "—" : minutesText(capacity) },
      { label: "空き", value: free === null ? "—" : minutesText(Math.max(0, free)) },
    ],
    note:
      unestimated > 0
        ? `${CAPACITY_NOTE}見込みの無いチケットが ${unestimated} 件あります（合計に入っていません）。`
        : CAPACITY_NOTE,
    ai: ai?.text ? ai.text : own(),
    act: suggest ?? CAPACITY_ACT,
    ...(suggest ? { more: CAPACITY_ACT } : {}),
  };
}
const ready = <B>(n: { state: string; body: B | null } | undefined): B | null => (n?.state === "ready" ? n.body : null);

function letterOf(n: TaskNotes | null, mode: TaskMode, aiName: string): LetterData | undefined {
  if (mode === "evening") {
    const e = ready(n?.evening);
    return e
      ? { at: n?.evening.done_at ? atText(n.evening.done_at) : "", lead: e.lead, text: e.text, links: [] }
      : undefined;
  }
  const l = ready(n?.letter);
  if (!l) return undefined;
  const at = n?.letter.done_at ? atText(n.letter.done_at) : "";
  return { at, lead: l.lead, text: l.text, links: [{ label: `${aiName}の動きを見る`, href: "/ai" }] };
}
function digestLine(n: TaskNotes | null): string | undefined {
  if (!n) return undefined;
  const { days, conversations } = n.backlog;
  if (days >= 1 || conversations >= 1)
    return `溜まっている分：${days} 日分・会話 ${conversations}（記憶に使わない会話は読みません）`;
  if (n.digest.state === "pending") return "いま、あなたの PC でまとめています。";
  return n.digest.state === "ready" ? "まとめが出来ています。" : undefined;
}
function summaryOf(d: TaskDay): string {
  const done = d.items.filter((t) => t.done);
  const sum = (pick: (t: TaskDayItem) => number | null): number => done.reduce((a, t) => a + (pick(t) ?? 0), 0);
  return `今日終えたのは ${done.length} 件 · 実時間 ${sum((t) => t.actual_minutes)} 分（見込み ${sum((t) => t.estimate_minutes)} 分）。明日の候補は朝に出し直します。`;
}
/** 朝に選んだチケットの見込みの合計と、見込みの無い件数 */
export function pickedLoad(d: TaskDay, picked: readonly string[]): { estimate: number; unestimated: number } {
  const ids = new Set(picked);
  const rows = [...d.items, ...d.candidates].filter((t) => ids.has(t.id) && !t.done);
  return {
    estimate: rows.reduce((a, t) => a + (t.estimate_minutes ?? 0), 0),
    unestimated: rows.filter((t) => t.estimate_minutes === null).length,
  };
}

/** 一日の流れで一覧に足す物（申し送り・朝の計画・溜まった会話・見込みと使える時間・夕方の予告・今日のまとめ）。どれも在る時だけ */
export function partsOf(d: TaskDay, n: TaskNotes | null, mode: TaskMode, ui: TaskUi, aiName: string): TaskDayParts {
  const isToday = d.date === d.today;
  const letter = letterOf(n, mode, aiName);
  const digest = isToday ? digestLine(n) : undefined;
  const count = d.plan.candidate_count === null ? "" : `（候補 ${d.plan.candidate_count} → ${d.items.length}）`;
  const load = pickedLoad(d, ui.picked);
  return {
    ...(letter ? { letter } : {}),
    ...(d.plan.committed_at && mode !== "morning"
      ? { plan: `朝の計画 ${hmText(d.plan.committed_at)} に確定${count}` }
      : {}),
    ...(digest ? { digest } : {}),
    ...(mode === "morning"
      ? { capacity: capacityOf(load.estimate, load.unestimated, d.plan.capacity_minutes, ready(n?.candidates)) }
      : {}),
    ...(d.plan.state === "closed" && isToday ? { summary: summaryOf(d) } : {}),
    ...(d.plan.state === "committed" && isToday && mode === "day"
      ? { evening: { at: "", text: `${aiName}が残りの振り分け案（消す／明日へ／引き継いでもらう）を出します。` } }
      : {}),
    ...(d.more ? { more: MORE_CANDIDATES } : {}),
  };
}

// ---- 選んだ 1 件 ----
export interface DetailCtx {
  aiName: string | null;
  today: string;
  /** 自分の名前（担当の欄） */
  me: string;
  /** この件の動き（新しい順） */
  timeline: readonly { at: string; who: string; what: string }[];
  run: TaskRun | null;
}
const ACTS: Readonly<Record<TaskMode, readonly ActData[]>> = {
  day: [
    { label: "終わりにする", variant: "primary" },
    { label: "引き継いでもらう", variant: "outlined" },
    { label: "明日へ", variant: "ghost" },
  ],
  morning: [
    { label: "今日に入れる", variant: "outlined" },
    { label: "明日へ", variant: "ghost" },
    { label: "今日はやらない", variant: "ghost" },
  ],
  evening: [
    { label: "明日へ", variant: "outlined" },
    { label: "引き継いでもらう", variant: "outlined" },
    { label: "消す", variant: "ghost" },
  ],
};
const UNDO: readonly ActData[] = [{ label: "取り消す", variant: "ghost" }];
const MODE_TAG: Readonly<Record<TaskMode, TagData | null>> = {
  day: null,
  morning: { label: "今日の候補", tone: "ai" },
  evening: { label: "残った", tone: "warning" },
};
const STOPPED_TEXT = "運営が直しています。";

function stateOf(
  t: TaskDayItem,
  mode: TaskMode,
  x: DetailCtx,
): Pick<TaskDetailData, "acts" | "stopped" | "hooked"> & { tag: TagData | null } {
  const watch: readonly ActData[] = [
    { label: `${x.aiName ?? AI_FALLBACK}の動きを見る`, variant: "outlined", href: "/ai" },
  ];
  if (t.done) return { tag: { label: "完了", tone: "success" }, acts: UNDO };
  if (x.run?.status === "stopped" && x.run.reason_kind === "ops_hook" && x.run.hook)
    return { tag: { label: "運営の決まりで待っている", tone: "warning" }, acts: watch, hooked: x.run.hook };
  if (x.run?.status === "stopped")
    return { tag: { label: "止まっている", tone: "danger" }, acts: watch, stopped: STOPPED_TEXT };
  return { tag: MODE_TAG[mode], acts: ACTS[mode] };
}
function factsOf(t: TaskDayItem, x: DetailCtx): TaskFactData[] {
  const due = dueText(t.due_on, x.today);
  const who = t.delegated_to_clone ? (x.aiName ?? AI_FALLBACK) : x.me;
  return [
    { k: "状態", v: t.stage.name, stage: laneOf(t.stage) },
    { k: "担当", v: who, person: who },
    ...(due ? [{ k: "期限", v: due, ...(t.overdue && !t.done ? { late: true } : {}) }] : []),
  ];
}
function timeMeter(t: TaskDayItem): TaskDetailData["time"] {
  if (t.estimate_minutes === null) return undefined;
  const actual = t.actual_minutes;
  const plan = `見込み ${minutesText(t.estimate_minutes)}`;
  return {
    value: actual ?? 0,
    max: t.estimate_minutes,
    text: actual === null ? plan : `実 ${minutesText(actual)} / ${plan}`,
  };
}

/** 選んだ 1 件の中身（札・次の一手・状態と担当と期限・見込みと実績・子タスク・この件の動き・下の押す物） */
export function detailOf(t: TaskDayItem, mode: TaskMode, _ui: TaskUi, x: DetailCtx): TaskDetailData {
  const s = stateOf(t, mode, x);
  const time = timeMeter(t);
  const kids = t.children.length;
  const log: TaskLogData[] = [...x.timeline].reverse().map((l) => ({ at: hmText(l.at), who: l.who, what: l.what }));
  return {
    number: t.number,
    tags: [{ label: "タスク", tone: "neutral" }, ...(s.tag ? [s.tag] : [])],
    title: t.title,
    ...(t.next_move ? { ask: `次の一手：${t.next_move}` } : {}),
    ...(s.stopped ? { stopped: s.stopped } : {}),
    ...(s.hooked ? { hooked: s.hooked } : {}),
    factsTitle: "状態と担当",
    facts: factsOf(t, x),
    ...(time ? { time } : {}),
    ...(kids > 0
      ? {
          sub: {
            title: `子タスク ${t.children.filter((c) => c.done).length}/${kids}`,
            cols: SUB_COLS,
            rows: t.children.map((c) => baseRow(c, "single", { today: x.today })),
            acts: [
              { label: "足す", variant: "ghost" },
              { label: `${x.aiName ?? AI_FALLBACK}に分けてもらう`, variant: "ghost" },
            ],
          },
        }
      : {}),
    acts: s.acts,
    log,
  };
}

/** 一覧から 1 件を探す（子のチケットは、子の欄だけを持つ 1 件として返す） */
export function findItem(d: TaskDay, id: string | null): TaskDayItem | undefined {
  if (!id) return undefined;
  const all = [...d.items, ...d.candidates];
  const hit = all.find((t) => t.id === id);
  if (hit) return hit;
  const child = all.flatMap((t) => t.children).find((c) => c.id === id);
  return child
    ? {
        ...child,
        start_on: null,
        overdue: false,
        reason: "picked",
        moved: null,
        next_move: null,
        ai_pick: false,
        proposal: null,
        children: [],
      }
    : undefined;
}

/** 承認待ちの 1 件の中身（文面・宛先・件名は口 getApproval の値。読めなければ行の値だけ） */
export function approvalDetailOf(
  w: WaitRow,
  a: { text: string | null; to: string | null; subject: string | null } | null,
  x: { aiName: string | null; today: string },
): TaskDetailData {
  const due = dueText(w.due_on, x.today);
  return {
    tags: [{ label: "承認待ち", tone: "warning" }],
    title: w.title,
    factsTitle: "作った人と期限",
    facts: [{ k: "作った人", v: w.from_name, person: w.from_name }, ...(due ? [{ k: "期限", v: due }] : [])],
    ...(a?.text ? { body: a.text, bodyTitle: "送る文面（全文）" } : {}),
    ...(a?.to && a.subject ? { mail: { to: a.to, subject: a.subject } } : {}),
    acts: [
      ...(w.decide_inline ? [{ label: "承認して送る", variant: "primary" as const }] : []),
      ...(w.decide_inline ? [{ label: "直してから送る", variant: "outlined" as const }] : []),
      // 戻すは理由を書く小窓を開く（頁の入れ物が受ける）。その場で決められない物は承認待ちの画面で決める
      w.decide_inline
        ? { label: `${x.aiName ?? AI_FALLBACK}に戻す`, variant: "ghost" as const }
        : { label: "承認待ちで決める", variant: "ghost" as const, href: "/approvals" },
    ],
    now: "あなた · 承認待ち",
    log: [],
  };
}

/** 締める時の行き先：自分で選んだ行き先 → AI の案（明日へ・消す）→ ほかは明日へ */
export function closeMovesOf(d: TaskDay, ui: TaskUi): { ticket_id: string; to: "tomorrow" | "drop" }[] {
  return leftOf(d).map((t) => ({
    ticket_id: t.id,
    to: ui.moves[t.id] ?? (t.proposal === "drop" ? "drop" : "tomorrow"),
  }));
}
