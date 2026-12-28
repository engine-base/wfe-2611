"use client";
// タスク /tasks（K-2017）の読む口。外枠のほかに 6 本を並べて 1 回ずつ：
//   getMyTaskDay・getMyTaskNotes・listMyTaskQueue・listApprovalQueue・getMyClone・listTicketStages。
//   getMyTaskDay が読めない時だけ頁ごと断る。ほかは落ちても頁を出す（その欄だけ空か、読めなかった字）。
//   1 件を開いた時だけ 動き・実行（承認待ちの 1 件は getApproval）を読む。小窓を開いた時だけ人の一覧を読む。
//   AI が書いている間（pending）だけ 3 秒おきに案を読み、書き終えたら今日の分も読み直す。書く口は use-task-acts.ts
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { OpName } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { ONCE as SHELL_ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import { stage5ChangeText } from "@/features/F4/thread-lines/change-text";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import { actorView } from "@/features/F6/thread/actor";
import type { TimelineItem } from "@/features/F6/thread/to-items";
import type {
  QueueViewKey,
  TaskDay,
  TaskNotes,
  TaskQueue,
  TaskRun,
  TaskStage,
  WaitRow,
} from "@/features/V2/tasks/task-data";
import { call, type CallArgs, type CallErr, type CallResult } from "@/lib/api/call";
import { MEMBER_NAMES_FRESH_MS, TASK_MEMBER_NAMES_KEY } from "@/lib/api/member-names";
import { USABLE_MEMBERS_QUERY, usablePeople, type MemberRow } from "@/lib/api/usable-members";

export const SCREEN = "tasks";
const POLL_MS = 3000;
const TIMELINE_LIMIT = 20;
const POST_CHARS = 60;
const ONCE = { ...SHELL_ONCE, gcTime: 0 } as const;
const NOTE_KINDS = ["letter", "candidates", "evening", "digest"] as const;
/** 権限が無い時の正本の文の番号（403 はどの口でも同じ文） */
const FORBIDDEN = "E-SEC-006";
const NET: CallErr = {
  ok: false,
  status: 0,
  kind: "failed",
  code: PAGE_ERROR.loadFailed,
  message: null,
  fields: {},
  retryAfterSec: null,
  body: {},
};

/** 口を 1 回呼ぶ。網が切れた時も断りの形で返す（投げない） */
export async function send<K extends OpName>(op: K, args: CallArgs<K>): Promise<CallResult<K>> {
  try {
    return await call(op, args);
  } catch {
    return NET;
  }
}
/** 断りの文：403 は操作の断り → 正本の文 → 口が返した文 → 答えの種類の共通の文 */
export function refusalText(r: CallErr): string {
  if (r.status === 403) return CATALOG[FORBIDDEN]?.message ?? "";
  return CATALOG[r.code]?.message ?? r.message ?? CATALOG[errorCodeOf(r)]?.message ?? "";
}

export type DayRead =
  { kind: "ok"; data: TaskDay } | { kind: "wait" } | { kind: "forbidden" } | { kind: "failed"; code: string };
/** 引き継ぎ・足すの相手に選べる人（読めなければ null） */
export type People = readonly MemberRow[] | null;
/** 承認待ちの 1 行。irreversible＝取り消せない承認（押す前に確かめる） */
export type Waiting = WaitRow & { irreversible?: boolean; ticket_number?: string };
export interface QueueRead {
  q: TaskQueue;
  /** 読んだ時刻（いつから止まっているかを数える） */
  at: string;
}
export interface ApprovalText {
  text: string | null;
  to: string | null;
  subject: string | null;
}
export interface LogLine {
  at: string;
  who: string;
  what: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strOf = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const isDay = (v: unknown): v is TaskDay =>
  isObj(v) &&
  typeof v["date"] === "string" &&
  typeof v["today"] === "string" &&
  isObj(v["plan"]) &&
  Array.isArray(v["items"]) &&
  Array.isArray(v["candidates"]);
const isNotes = (v: unknown): v is TaskNotes => isObj(v) && isObj(v["backlog"]) && NOTE_KINDS.every((k) => isObj(v[k]));
const isQueue = (v: unknown): v is TaskQueue => isObj(v) && isObj(v["counts"]) && Array.isArray(v["rows"]);
const isRows = (v: unknown): v is readonly Record<string, unknown>[] => Array.isArray(v) && v.every(isObj);
/** 答えの中身（断りは null） */
const dataOf = (r: { ok: true; data: unknown } | CallErr): unknown => (r.ok ? r.data : null);

function toDayRead(r: { ok: true; data: unknown } | CallErr): DayRead {
  if (r.ok) return isDay(r.data) ? { kind: "ok", data: r.data } : { kind: "failed", code: PAGE_ERROR.loadFailed };
  if (r.kind === "unauthenticated") return { kind: "wait" }; // 入り直しへ移る
  return r.kind === "forbidden" ? { kind: "forbidden" } : { kind: "failed", code: errorCodeOf(r) };
}
const dateQuery = (date: string | null): { query?: { date: string } } => (date ? { query: { date } } : {});

const readDay = async (date: string | null): Promise<DayRead> =>
  toDayRead(await send("getMyTaskDay", { ...dateQuery(date), screenId: SCREEN }));
async function readNotes(date: string | null): Promise<TaskNotes | null> {
  const v = dataOf(await send("getMyTaskNotes", { ...dateQuery(date), screenId: SCREEN }));
  return isNotes(v) ? v : null;
}
async function readQueue(view: QueueViewKey): Promise<QueueRead | null> {
  const v = dataOf(await send("listMyTaskQueue", { query: { view }, screenId: SCREEN }));
  return isQueue(v) ? { q: v, at: new Date().toISOString() } : null;
}
async function readWait(): Promise<readonly Waiting[] | null> {
  const v = dataOf(await send("listApprovalQueue", { screenId: SCREEN }));
  return isRows(v) ? (v as unknown as readonly Waiting[]) : null;
}
async function readStages(): Promise<readonly TaskStage[]> {
  const v = dataOf(await send("listTicketStages", { screenId: SCREEN }));
  return isRows(v) ? (v as unknown as readonly TaskStage[]) : [];
}
/** 自分が担当のチケットが 1 本でも在るか。読めなければ在るとみなす（空の画面を出さない） */
async function readAny(me: string): Promise<boolean> {
  const v = dataOf(await send("listTickets", { query: { assignee_id: me, limit: 1 }, screenId: SCREEN }));
  return Array.isArray(v) ? v.length > 0 : true;
}
async function readPeople(): Promise<People> {
  const v = dataOf(await send("listMembers", { query: USABLE_MEMBERS_QUERY, screenId: SCREEN }));
  return Array.isArray(v) ? usablePeople(v) : null;
}
const NO_FIELD = { fieldName: () => null };
function lineOf(it: TimelineItem): string {
  const text = it.message?.body ?? "";
  const short = [...text].length > POST_CHARS ? `${[...text].slice(0, POST_CHARS).join("")}…` : text;
  if (it.kind === "deleted") return "書き込みを消した";
  if (it.kind === "run") return it.run?.summary ?? "AI が実行した";
  if (it.kind === "change")
    return (it.changes ?? []).map((c) => stage5ChangeText(c, NO_FIELD) ?? "項目を変更しました").join("・");
  return it.kind === "post" ? `書き込み：${short}` : short;
}
/** この件の動き（新しい順）。口は古い順で返す。読めなければ何も出さない */
async function readTimeline(id: string): Promise<readonly LogLine[]> {
  const v = dataOf(
    await send("listTicketTimeline", { params: { id }, query: { limit: TIMELINE_LIMIT }, screenId: SCREEN }),
  );
  if (!isRows(v)) return [];
  return (v as unknown as readonly TimelineItem[])
    .map((it) => ({ at: it.at, who: actorView(it.actor, (w) => w.display_name).name, what: lineOf(it) }))
    .reverse();
}
/** 最新の実行。読めなければ null（止まっている知らせを出さない） */
async function readRun(id: string): Promise<TaskRun | null> {
  const v = dataOf(await send("listTicketRuns", { params: { id }, query: { limit: 1 }, screenId: SCREEN }));
  const r = isRows(v) ? v[0] : undefined;
  if (!r) return null;
  const h = r["hook"];
  const why = isObj(h) ? strOf(h["why"]) : null;
  const next = isObj(h) ? strOf(h["next"]) : null;
  return {
    status: strOf(r["status"]) ?? "",
    reason_kind: strOf(r["reason_kind"]),
    stopped_reason: strOf(r["stopped_reason"]),
    hook: why && next ? { why, next } : null,
  };
}
/** 承認待ちの 1 件の文面（送る文が無ければ成果物の文） */
async function readApproval(id: string): Promise<ApprovalText | null> {
  const v = dataOf(await send("getApproval", { params: { id }, screenId: SCREEN }));
  if (!isObj(v)) return null;
  const op = isObj(v["operation"]) ? v["operation"] : {};
  const made = isObj(v["artifact_version"]) ? v["artifact_version"] : {};
  return { text: strOf(v["message_text"]) ?? strOf(made["text"]), to: strOf(op["to"]), subject: strOf(op["subject"]) };
}

const dayKey = (date: string | null) => ["k2017", "day", date] as const;
const notesKey = (date: string | null) => ["k2017", "notes", date] as const;
const QUEUE_KEY = ["k2017", "queue"] as const;
const WAIT_KEY = ["k2017", "wait"] as const;
const ANY_KEY = ["k2017", "any"] as const;
const OPEN_KEY = ["k2017", "open"] as const;

const pendingOf = (n: TaskNotes | null | undefined): string[] => NOTE_KINDS.filter((k) => n?.[k].state === "pending");

/** 案（申し送り・候補・夕方・まとめ）：作っている間だけ 3 秒おきに読む。読めなかった回は前の答えを残す。作り終えたら done を呼ぶ */
function useNotes(date: string | null, done: () => void) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: notesKey(date),
    queryFn: async () => (await readNotes(date)) ?? qc.getQueryData<TaskNotes | null>(notesKey(date)) ?? null,
    refetchInterval: (s) => (pendingOf(s.state.data).length > 0 ? POLL_MS : false),
    ...ONCE,
  });
  const waiting = pendingOf(q.data).join(",");
  const before = useRef({ date, waiting });
  useEffect(() => {
    const was = before.current;
    before.current = { date, waiting };
    if (was.date !== date) return;
    const now = waiting.split(",");
    if (was.waiting.split(",").some((k) => k !== "" && !now.includes(k))) done();
  }, [date, waiting, done]);
  return q;
}

/** 今日の分。読み直しに失敗しても、出ている表は残して知らせだけを出す */
function useDay(date: string | null) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: dayKey(date), queryFn: () => readDay(date), ...ONCE });
  const turn = useRef(0);
  const reload = useCallback(async (): Promise<void> => {
    turn.current += 1;
    const mine = turn.current;
    const r = await readDay(date);
    if (mine !== turn.current) return; // 後から始めた読みか、書いた口の答えが在る
    if (r.kind === "failed" && qc.getQueryData<DayRead>(dayKey(date))?.kind === "ok") {
      notify(CATALOG[r.code]?.message ?? "", { type: "error" });
      return;
    }
    qc.setQueryData<DayRead>(dayKey(date), r);
    void qc.invalidateQueries({ queryKey: ANY_KEY });
    void qc.invalidateQueries({ queryKey: OPEN_KEY });
  }, [qc, date]);
  /** 書いた口の答え（TaskDay）をそのまま置く。形が違えば読み直す */
  const put = useCallback(
    async (data: unknown): Promise<void> => {
      if (!isDay(data)) return reload();
      turn.current += 1;
      qc.setQueryData(dayKey(date), { kind: "ok", data } satisfies DayRead);
    },
    [qc, date, reload],
  );
  return { read: q.data, reload, put };
}

export interface TasksArgs {
  /** 道の ?date=（形が違えば null） */
  date: string | null;
  view: string | null;
  open: string | null;
}
const isQueueView = (v: string | null): v is QueueViewKey => v === "blocked" || v === "pool" || v === "orphan";

export function useTasks({ date, view, open }: TasksArgs) {
  const qc = useQueryClient();
  const day = useDay(date);
  const { reload: reloadDay } = day;
  const notes = useNotes(
    date,
    useCallback(() => void reloadDay(), [reloadDay]),
  );
  const queueView: QueueViewKey = isQueueView(view) ? view : "blocked";
  const queue = useQuery({ queryKey: [...QUEUE_KEY, queueView], queryFn: () => readQueue(queueView), ...ONCE });
  const wait = useQuery({ queryKey: WAIT_KEY, queryFn: readWait, ...ONCE });
  const stages = useQuery({ queryKey: ["k2017", "stages"], queryFn: readStages, ...ONCE });
  const clone = useCloneMe();
  // 外枠と同じ問い合わせ（口は 1 回）
  const shell = useQuery({ queryKey: SHELL_KEY, queryFn: () => readShell(SCREEN), ...SHELL_ONCE });

  const d = day.read?.kind === "ok" ? day.read.data : null;
  const me = shell.data?.member.id ?? null;
  const bare = d !== null && d.items.length + d.candidates.length === 0;
  const any = useQuery({
    queryKey: [...ANY_KEY, me],
    queryFn: () => readAny(me ?? ""),
    enabled: bare && me !== null,
    ...ONCE,
  });

  const waiting = open ? wait.data?.find((w) => w.id === open) : undefined;
  const ticket = open && d && wait.data !== undefined && !waiting ? open : null;
  const timeline = useQuery({
    queryKey: [...OPEN_KEY, "timeline", ticket],
    queryFn: () => readTimeline(ticket ?? ""),
    enabled: ticket !== null,
    ...ONCE,
  });
  const run = useQuery({
    queryKey: [...OPEN_KEY, "run", ticket],
    queryFn: () => readRun(ticket ?? ""),
    enabled: ticket !== null,
    ...ONCE,
  });
  const approval = useQuery({
    queryKey: [...OPEN_KEY, "approval", waiting?.id ?? null],
    queryFn: () => readApproval(waiting?.id ?? ""),
    enabled: waiting !== undefined,
    ...ONCE,
  });

  return {
    day: day.read,
    /** チケットが 1 本でも在るか（まだ分からない間は undefined） */
    any: !bare || shell.isError || (shell.isSuccess && me === null) ? true : any.data,
    notes: notes.data ?? null,
    notesRead: notes.data !== undefined,
    queueView,
    /** undefined＝読んでいる・null＝読めなかった */
    queue: queue.data,
    wait: wait.data,
    stages: stages.data ?? [],
    shell: shell.data ?? null,
    /** AI の名前（「高本のAI」）。読めなければ null */
    aiName: clone.data?.name ? roomName(clone.data) : null,
    timeline: timeline.data ?? [],
    run: run.data ?? null,
    approval: approval.data ?? null,
    reloadDay,
    putDay: day.put,
    reloadNotes: useCallback(() => qc.invalidateQueries({ queryKey: ["k2017", "notes"] }), [qc]),
    reloadQueue: useCallback(() => qc.invalidateQueries({ queryKey: QUEUE_KEY }), [qc]),
    reloadWait: useCallback(() => qc.invalidateQueries({ queryKey: WAIT_KEY }), [qc]),
  };
}
export type TasksApi = ReturnType<typeof useTasks>;

/** 相手に選べる人（小窓を開いている間だけ読む。undefined＝読んでいる） */
export function usePeople(enabled: boolean): People | undefined {
  return useQuery({
    queryKey: TASK_MEMBER_NAMES_KEY,
    queryFn: readPeople,
    enabled,
    ...ONCE,
    staleTime: MEMBER_NAMES_FRESH_MS,
  }).data;
}
