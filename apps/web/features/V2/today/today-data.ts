// 「今日やること」（K-2037・チケットの画面の中のタブ）の決まりの関数：口の答え（getMyTaskDay・getMyTaskNotes）を、画面の部品の props に直す。
//   口を呼ばない・React を描かない。行はチケット（別のデータは持たない）。例外の見え方（詰まっている ほか）と会話のまとめは today-queue.ts
import type { BadgeTone, ColorKey } from "@/components/k";
import { colorOf } from "@/components/k/color-of";
import { atText, dayTitle, dueText, hmText, minutesText } from "./today-text";
import type { CandidatesBody, Move, TodayChild, TodayDay, TodayEdit, TodayItem } from "./today-types";
import type { TodayMode, TodayNotes, TodayStage, TodayUi } from "./today-types";

export interface TodayTag {
  label: string;
  tone: BadgeTone;
}
/** 表の 1 行（チケット 1 件。子は親のすぐ下） */
export interface TodayRow {
  id: string;
  number: string;
  title: string;
  level: "parent" | "child" | "single";
  /** 親の子の進み（例「1/2」） */
  progress?: string;
  done: boolean;
  /** AI に任せた物（頭の印が顔になる） */
  ai: boolean;
  stage: { name: string; color: ColorKey };
  tags: readonly TodayTag[];
  note?: string;
  due?: string;
  late: boolean;
  time?: string;
  /** 残りを整理する時の行き先 */
  move?: Move;
}
/** 行の頭の印：pick＝今日やるかを選ぶ／done＝終わりの印／none＝無し */
export type TodayLead = "pick" | "done" | "none";
export interface TodaySection {
  key: "pick" | "today" | "ai" | "done" | "left" | "day";
  title: string;
  /** 見出しに添える件数（選んでいる間は出さない） */
  count: number;
  rows: readonly TodayRow[];
  lead: TodayLead;
  /** 行の右の押す物 */
  act?: "tomorrow" | "move";
  /** 行が無い時の字 */
  empty: string;
}
const AI_FALLBACK = "AI";
export const aiNameOf = (name: string | null): string => name ?? AI_FALLBACK;

export const stageOf = (s: TodayStage): TodayRow["stage"] => ({
  name: s.name,
  color: colorOf({ color_key: s.color_key }),
});

/** 朝・日中・夕方のどれで出すか */
export function modeOf(d: TodayDay, edit: TodayEdit): TodayMode {
  if (d.view === "member" || d.plan.state === "closed" || d.date < d.today) return "day";
  if (d.plan.state === "open" || edit === "pick") return "morning";
  return edit === "close" && d.date === d.today ? "evening" : "day";
}
/** 今日の分の残り（終えていない・締めで動かしていない物） */
export const leftOf = (d: TodayDay): TodayItem[] => d.items.filter((t) => !t.done && t.moved === null);

// ---- 行 ----
function timeOf(t: TodayChild): string | undefined {
  if (t.done && t.actual_minutes !== null) return `実 ${minutesText(t.actual_minutes)}`;
  return t.estimate_minutes !== null ? minutesText(t.estimate_minutes) : undefined;
}
function baseRow(t: TodayChild, level: TodayRow["level"], today: string): TodayRow {
  const due = dueText(t.due_on, today);
  const time = timeOf(t);
  return {
    id: t.id,
    number: t.number,
    title: t.title,
    level,
    done: t.done,
    ai: t.delegated_to_clone,
    stage: stageOf(t.stage),
    tags: [],
    late: false,
    ...(due ? { due } : {}),
    ...(time ? { time } : {}),
  };
}
interface RowOpts {
  today: string;
  tagsOf?: (t: TodayItem) => readonly TodayTag[];
  moveOf?: (t: TodayItem) => Move;
}
/** チケットを表の行に直す（子の在る物は、親の行の下に子の行） */
export function rowsOf(items: readonly TodayItem[], o: RowOpts): TodayRow[] {
  return items.flatMap((t) => {
    const kids = t.children.length;
    const head: TodayRow = {
      ...baseRow(t, kids > 0 ? "parent" : "single", o.today),
      late: t.overdue && !t.done,
      tags: o.tagsOf?.(t) ?? [],
      ...(kids > 0 ? { progress: `${t.children.filter((c) => c.done).length}/${kids}` } : {}),
      ...(t.next_move ? { note: `次の一手：${t.next_move}` } : {}),
      ...(o.moveOf ? { move: o.moveOf(t) } : {}),
    };
    return [head, ...t.children.map((c) => baseRow(c, "child", o.today))];
  });
}

// ---- 区画 ----
/** 残りの行き先：自分で選んだ行き先 → AI の案（今日から外す）→ ほかは明日へ */
const moveOf = (t: TodayItem, ui: TodayUi): Move => ui.moves[t.id] ?? (t.proposal === "drop" ? "drop" : "tomorrow");
const PROPOSAL: Readonly<Record<NonNullable<TodayItem["proposal"]>, string>> = {
  tomorrow: "明日へ",
  handover: "引き継ぐ",
  drop: "今日から外す",
};

function morning(d: TodayDay, ui: TodayUi, aiName: string): TodaySection {
  const tagsOf = (t: TodayItem): TodayTag[] => [
    ...(t.ai_pick ? [{ label: `${aiName}の案`, tone: "ai" as const }] : []),
    ...(t.reason === "carry" ? [{ label: "持ち越し", tone: "warning" as const }] : []),
  ];
  const items = [...leftOf(d), ...d.candidates];
  return {
    key: "pick",
    title: d.date === d.today ? "今日やるチケットを選ぶ" : `${dayTitle(d.date)}にやるチケットを選ぶ`,
    count: ui.picked.length,
    rows: rowsOf(items, { today: d.today, tagsOf }),
    lead: "pick",
    empty: "選べるチケットはまだありません。期限か開始日が来たチケットが、ここに出ます。",
  };
}
function evening(d: TodayDay, ui: TodayUi, aiName: string): TodaySection {
  const items = leftOf(d);
  const tagsOf = (t: TodayItem): TodayTag[] =>
    t.proposal ? [{ label: `${aiName}の案：${PROPOSAL[t.proposal]}`, tone: "ai" }] : [];
  return {
    key: "left",
    title: "残ったチケット",
    count: items.length,
    rows: rowsOf(items, { today: d.today, tagsOf, moveOf: (t) => moveOf(t, ui) }),
    lead: "none",
    act: "move",
    empty: "残ったチケットはありません。",
  };
}
function daytime(d: TodayDay, aiName: string): TodaySection[] {
  const make = (s: Omit<TodaySection, "rows" | "count">, items: readonly TodayItem[]): TodaySection => ({
    ...s,
    count: items.length,
    rows: rowsOf(items, { today: d.today }),
  });
  // 会社の役がメンバーの人は、朝に選ばない。配られた分（確定する前は候補）をそのまま出す
  const member = d.view === "member";
  const mine = member && d.plan.state === "open" ? d.candidates : leftOf(d);
  const ai = [...d.items, ...d.candidates].filter((t) => t.delegated_to_clone && !t.done);
  const done = d.items.filter((t) => t.done);
  const today = make(
    {
      key: "today",
      title: "今日やること",
      lead: "done",
      ...(member ? {} : { act: "tomorrow" as const }),
      empty: done.length > 0 ? "今日の分は全部終わりました。" : "今日やるチケットはありません。",
    },
    mine.filter((t) => !t.delegated_to_clone),
  );
  return [
    ...(d.plan.state === "closed" ? [] : [today]),
    ...(ai.length > 0 && d.plan.state !== "closed"
      ? [make({ key: "ai", title: `${aiName}が進めている`, lead: "none", empty: "" }, ai)]
      : []),
    ...(done.length > 0
      ? [make({ key: "done", title: "完了", lead: d.plan.state === "closed" ? "none" : "done", empty: "" }, done)]
      : []),
  ];
}
/** 出す区画（朝＝選ぶ表／夕方＝残ったチケット／日中＝今日やること・AI が進めている・完了／別の日＝その日の分）。AI と完了は在る時だけ */
export function sectionsOf(d: TodayDay, mode: TodayMode, ui: TodayUi, aiName: string): TodaySection[] {
  if (mode === "morning") return [morning(d, ui, aiName)];
  if (mode === "evening") return [evening(d, ui, aiName)];
  if (d.date === d.today) return daytime(d, aiName);
  return [
    {
      key: "day",
      title: `${dayTitle(d.date)}にやること`,
      count: d.items.length,
      rows: rowsOf(d.items, { today: d.today }),
      lead: "none",
      empty: "この日の分はありません。",
    },
  ];
}

// ---- 朝・夕方・申し送り ----
export interface LetterData {
  at: string;
  /** 畳んだ時に見える 1 行（まず何をするか） */
  lead: string;
  text: string;
}
/** 朝：選んだ件数・見込みと使える時間 */
export interface LoadData {
  text: string;
  /** 使える時間を超えた・見込みの無い物が在る・AI の一言（在る時だけ） */
  notes: readonly string[];
  /** AI が付けた押す物（1 件を今日の分に足す） */
  suggest?: { label: string; ticketId: string };
}
/** 見出しの上と表の下に足す物（どれも在る時だけ出す） */
export interface TodayParts {
  letter?: LetterData;
  plan?: string;
  load?: LoadData;
  digest?: string;
  summary?: string;
  more?: string;
  /** 朝の計画を直せる・残りを整理できる */
  fixable: boolean;
  tidy: boolean;
}
const MORE_CANDIDATES = "多いので、先の 50 件だけ出しています。残りは「一覧」のタブで見られます。";

export function loadOf(d: TodayDay, picked: readonly string[], ai: CandidatesBody | null): LoadData {
  const ids = new Set(picked);
  const rows = [...d.items, ...d.candidates].filter((t) => ids.has(t.id) && !t.done);
  const estimate = rows.reduce((a, t) => a + (t.estimate_minutes ?? 0), 0);
  const unestimated = rows.filter((t) => t.estimate_minutes === null).length;
  const room = d.plan.capacity_minutes;
  const over = room === null ? 0 : estimate - room;
  const id = ai?.suggest_ticket_id;
  return {
    text: `選んだ ${rows.length} 件 · 見込み ${minutesText(estimate)} / 使える時間 ${room === null ? "まだ決めていません" : minutesText(room)}`,
    notes: [
      ...(over > 0 ? [`見込みが使える時間を ${minutesText(over)} 超えています。このまま確定もできます。`] : []),
      ...(unestimated > 0 ? [`見込みの無いチケットが ${unestimated} 件あります（合計に入っていません）。`] : []),
      ...(ai?.text ? [ai.text] : []),
    ],
    ...(id && ai.suggest_label && !ids.has(id) ? { suggest: { label: ai.suggest_label, ticketId: id } } : {}),
  };
}
function letterOf(n: TodayNotes | null, mode: TodayMode): LetterData | undefined {
  const note = mode === "evening" ? n?.evening : n?.letter;
  if (note?.state !== "ready" || !note.body) return undefined;
  return { at: note.done_at ? atText(note.done_at) : "", lead: note.body.lead, text: note.body.text };
}
function digestLine(n: TodayNotes | null): string | undefined {
  if (!n) return undefined;
  const { days, conversations } = n.backlog;
  if (days >= 1 || conversations >= 1) return `${days} 日分・会話 ${conversations}（記憶に使わない会話は読みません）`;
  if (n.digest.state === "pending") return "いま、あなたの PC でまとめています。";
  return n.digest.state === "ready" ? "まとめが出来ています。" : undefined;
}
function summaryOf(d: TodayDay): string {
  const done = d.items.filter((t) => t.done);
  const sum = (pick: (t: TodayItem) => number | null): number => done.reduce((a, t) => a + (pick(t) ?? 0), 0);
  return `終えたのは ${done.length} 件 · 実時間 ${minutesText(sum((t) => t.actual_minutes))}（見込み ${minutesText(sum((t) => t.estimate_minutes))}）。明日へ送ったチケットは、明日の朝に先頭に出ます。`;
}
export function partsOf(d: TodayDay, n: TodayNotes | null, mode: TodayMode, ui: TodayUi): TodayParts {
  const isToday = d.date === d.today;
  const planned = d.view === "full" && d.plan.state === "committed" && d.date >= d.today && mode === "day";
  const letter = isToday ? letterOf(n, mode) : undefined;
  const digest = isToday && mode !== "evening" ? digestLine(n) : undefined;
  const count = d.plan.candidate_count === null ? "" : `（候補 ${d.plan.candidate_count} → ${d.items.length}）`;
  const ai = n?.candidates.state === "ready" ? n.candidates.body : null;
  return {
    fixable: planned,
    tidy: planned && isToday && leftOf(d).length > 0,
    ...(letter ? { letter } : {}),
    ...(d.plan.committed_at && mode === "day"
      ? { plan: `朝の計画 ${hmText(d.plan.committed_at)} に確定${count}` }
      : {}),
    ...(mode === "morning" ? { load: loadOf(d, ui.picked, ai) } : {}),
    ...(digest ? { digest } : {}),
    ...(d.plan.state === "closed" && isToday ? { summary: summaryOf(d) } : {}),
    ...(d.more && mode === "morning" ? { more: MORE_CANDIDATES } : {}),
  };
}

// ---- 1 件・締め・どの形で出すか ----
/** 今日の分と候補から 1 件を探す（子のチケットも） */
export function findItem(d: TodayDay, id: string): TodayChild | undefined {
  const all = [...d.items, ...d.candidates];
  return all.find((t) => t.id === id) ?? all.flatMap((t) => t.children).find((c) => c.id === id);
}
/** 締める時に送る行き先（残り全部） */
export const closeMovesOf = (d: TodayDay, ui: TodayUi): { ticket_id: string; to: Move }[] =>
  leftOf(d).map((t) => ({ ticket_id: t.id, to: moveOf(t, ui) }));

/** チケットが 1 本も無い時だけ、設定の前か空の形。ほかはいつもの形 */
export function screenOf(a: { setupLeft: number; any: boolean }): "setup" | "empty" | "full" {
  if (a.any) return "full";
  return a.setupLeft > 0 ? "setup" : "empty";
}
