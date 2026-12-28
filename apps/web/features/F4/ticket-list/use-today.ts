"use client";
// 「今日やること」（K-2037・/tickets?view=today）の読む口。このタブを開いた時だけ読む（チケットの一覧の初めの読みには足さない）。
//   外枠のほかに 4 本を並べて 1 回ずつ：getMyTaskDay・getMyTaskNotes・listMyTaskQueue・getMyClone。空の時だけ listTickets を 1 件。
//   getMyTaskDay が読めない時だけ本文ごと断る（見出しとタブは残る）。ほかは落ちても本文を出す（その欄だけ出さない）。
//   AI が書いている間（pending）だけ 3 秒おきに案を読み、書き終えたら今日の分も読み直す。書く口は use-today-acts.ts
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { OpName } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { ONCE as SHELL_ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import { call, type CallArgs, type CallErr, type CallResult } from "@/lib/api/call";
import { TODAY_KEY } from "@/lib/api/master-keys";
import { HANDOVER_MEMBER_NAMES_KEY, MEMBER_NAMES_FRESH_MS } from "@/lib/api/member-names";
import { USABLE_MEMBERS_QUERY, usablePeople, type MemberRow } from "@/lib/api/usable-members";
import { isQueueKey } from "@/features/V2/today/today-queue";
import type { QueueKey, TodayDay, TodayNotes, TodayQueue } from "@/features/V2/today/today-types";

export const SCREEN = "tickets";
const POLL_MS = 3000;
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
  { kind: "ok"; data: TodayDay } | { kind: "wait" } | { kind: "forbidden" } | { kind: "failed"; code: string };
export interface QueueRead {
  q: TodayQueue;
  /** 読んだ時刻（いつから止まっているかを数える） */
  at: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is TodayDay =>
  isObj(v) &&
  typeof v["date"] === "string" &&
  typeof v["today"] === "string" &&
  isObj(v["plan"]) &&
  Array.isArray(v["items"]) &&
  Array.isArray(v["candidates"]);
const isNotes = (v: unknown): v is TodayNotes =>
  isObj(v) && isObj(v["backlog"]) && NOTE_KINDS.every((k) => isObj(v[k]));
const isQueue = (v: unknown): v is TodayQueue => isObj(v) && isObj(v["counts"]) && Array.isArray(v["rows"]);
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
async function readNotes(date: string | null): Promise<TodayNotes | null> {
  const v = dataOf(await send("getMyTaskNotes", { ...dateQuery(date), screenId: SCREEN }));
  return isNotes(v) ? v : null;
}
async function readQueue(view: QueueKey): Promise<QueueRead | null> {
  const v = dataOf(await send("listMyTaskQueue", { query: { view }, screenId: SCREEN }));
  return isQueue(v) ? { q: v, at: new Date().toISOString() } : null;
}
/** 自分が担当のチケットが 1 本でも在るか。読めなければ在るとみなす（空の画面を出さない） */
async function readAny(me: string): Promise<boolean> {
  const v = dataOf(await send("listTickets", { query: { assignee_id: me, limit: 1 }, screenId: SCREEN }));
  return Array.isArray(v) ? v.length > 0 : true;
}

const dayKey = (date: string | null) => [...TODAY_KEY, "day", date] as const;
const NOTES_KEY = [...TODAY_KEY, "notes"] as const;
const notesKey = (date: string | null) => [...NOTES_KEY, date] as const;
const QUEUE_KEY = [...TODAY_KEY, "queue"] as const;
const ANY_KEY = [...TODAY_KEY, "any"] as const;

const pendingOf = (n: TodayNotes | null | undefined): string[] => NOTE_KINDS.filter((k) => n?.[k].state === "pending");

/** 案（申し送り・候補・夕方・まとめ）：作っている間だけ 3 秒おきに読む。読めなかった回は前の答えを残す。作り終えたら done を呼ぶ */
function useNotes(date: string | null, done: () => void) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: notesKey(date),
    queryFn: async () => (await readNotes(date)) ?? qc.getQueryData<TodayNotes | null>(notesKey(date)) ?? null,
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
  const q = useQuery({
    queryKey: dayKey(date),
    queryFn: async () => {
      const r = await readDay(date);
      const old = qc.getQueryData<DayRead>(dayKey(date));
      if (r.kind !== "failed" || old?.kind !== "ok") return r;
      notify(CATALOG[r.code]?.message ?? "", { type: "error" });
      return old;
    },
    ...ONCE,
  });
  const reload = useCallback(async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: dayKey(date) }), qc.invalidateQueries({ queryKey: ANY_KEY })]);
  }, [qc, date]);
  /** 書いた口の答え（今日の分）をそのまま置く。形が違えば読み直す */
  const put = useCallback(
    async (data: unknown): Promise<void> => {
      if (!isDay(data)) return reload();
      await qc.cancelQueries({ queryKey: dayKey(date) }); // 先に始めた読みの答えで上書きしない
      qc.setQueryData(dayKey(date), { kind: "ok", data } satisfies DayRead);
    },
    [qc, date, reload],
  );
  return { read: q.data, reload, put };
}

export interface TodayArgs {
  /** 道の ?date=（形が違えば null） */
  date: string | null;
  /** 道の ?part=（blocked・pool・orphan・digest。ほかはいつもの形） */
  part: string | null;
}

export function useToday({ date, part }: TodayArgs) {
  const qc = useQueryClient();
  const day = useDay(date);
  const { reload: reloadDay } = day;
  const notes = useNotes(
    date,
    useCallback(() => void reloadDay(), [reloadDay]),
  );
  // いつもの形では「詰まっている」を読み、答えの counts で例外へのリンクを出す
  const queueKey: QueueKey = isQueueKey(part) ? part : "blocked";
  const queue = useQuery({
    queryKey: [...QUEUE_KEY, queueKey],
    queryFn: () => readQueue(queueKey),
    enabled: part !== "digest",
    ...ONCE,
  });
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

  return {
    day: day.read,
    /** チケットが 1 本でも在るか（まだ分からない間は undefined） */
    any: !bare || shell.isError || (shell.isSuccess && me === null) ? true : any.data,
    notes: notes.data ?? null,
    notesRead: notes.data !== undefined,
    /** undefined＝読んでいる・null＝読めなかった */
    queue: queue.data,
    shell: shell.data ?? null,
    /** AI の名前（「高本のAI」）。読めなければ null */
    aiName: clone.data?.name ? roomName(clone.data) : null,
    reloadDay,
    putDay: day.put,
    /** 今日やることの読みを全部読み直す（窓で直した後） */
    reloadAll: useCallback(() => qc.invalidateQueries({ queryKey: TODAY_KEY }), [qc]),
    reloadNotes: useCallback(() => qc.invalidateQueries({ queryKey: NOTES_KEY }), [qc]),
    reloadQueue: useCallback(() => qc.invalidateQueries({ queryKey: QUEUE_KEY }), [qc]),
  };
}
export type TodayApi = ReturnType<typeof useToday>;

/** 引き継ぎの相手に選べる人（小窓を開いている間だけ読む。undefined＝読んでいる・null＝読めなかった） */
export function useHandoverPeople(enabled: boolean): readonly MemberRow[] | null | undefined {
  return useQuery({
    queryKey: HANDOVER_MEMBER_NAMES_KEY,
    queryFn: async () => {
      const v = dataOf(await send("listMembers", { query: USABLE_MEMBERS_QUERY, screenId: SCREEN }));
      return Array.isArray(v) ? usablePeople(v) : null;
    },
    enabled,
    ...ONCE,
    staleTime: MEMBER_NAMES_FRESH_MS,
  }).data;
}
