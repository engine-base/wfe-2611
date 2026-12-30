"use client";
// 会話（スレッド）/ai/thread の形（K-2015）：チケットから始まった会話（talk_kind "ticket"）を、スレッドの行・始まりの知らせ・
//   チケットの AI に伝える口（sendTicketAgentMessage）で出す。AI が止まっている間（稼働状況 runs が down）は帯を出して書く欄を閉じる。
//   一覧の行の印が「あなたの答え待ち」の間は、書く欄の上に答えを促す帯を出す（K-2031）。
//   稼働状況は外枠と同じ鍵で読む（口は増えない）。チケットの番号と題は 1 回だけ読む（読めなくても箱にしない＝会話の題で出す）
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Ops } from "@kaname/contracts";
import { ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import type { TalkShape } from "@/features/F5/room/room-talk";
import { roomName } from "@/features/F5/room/room-words";
import { TalkNotice } from "@/features/F5/room/talk";
import { jstDay, type ConversationRow, type ConversationView } from "@/features/F5/room/talk-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import { reached, type SayResult } from "@/features/F5/room/use-talk";
import {
  STOPPED,
  runsDown,
  startLine,
  threadPlaceholder,
  threadRow,
  waitingNotice,
  withStart,
  withThreadRow,
  type ThreadTicket,
} from "@/features/V2/clone-thread/thread-words";
import { call } from "@/lib/api/call";
import { getToken } from "@/lib/api/client";

const SCREEN = "clone-chat";
const NO_RIGHT = "このチケットを直す権限が無いので、AI と話せません";
const NOT_FOUND = "このチケットは見られません";

async function readTicket(id: string): Promise<ThreadTicket | null> {
  try {
    const r = await call("getTicket", { screenId: SCREEN, params: { id } });
    if (!r.ok) return null;
    const t = (r.data as unknown as { ticket?: { number?: unknown; title?: unknown } }).ticket;
    return typeof t?.number === "string" && typeof t.title === "string" ? { number: t.number, title: t.title } : null;
  } catch {
    return null;
  }
}

export function useThreadShape(
  view: ConversationView | undefined,
  hasMore: boolean,
  rows: readonly ConversationRow[] = [],
): TalkShape {
  const me = useCloneMe();
  const name = roomName(me.isSuccess ? me.data : undefined);
  const shell = useQuery({
    queryKey: SHELL_KEY,
    queryFn: () => readShell(SCREEN),
    enabled: typeof window !== "undefined" && getToken() !== null,
    ...ONCE,
  });
  const conv = view?.conversation;
  const ticketId = conv?.talk_kind === "ticket" ? conv.ticket_id : null;
  const ticket = useQuery({
    queryKey: ["k2015", "ticket", ticketId],
    queryFn: () => readTicket(ticketId ?? ""),
    enabled: ticketId !== null,
    ...ONCE,
  });
  const say = useMutation({
    mutationFn: async ({ text, files }: { text: string; files: readonly string[] }): Promise<SayResult> => {
      // 体は { text }（K-763 の口の入力）と、付けたファイルが在る時だけ attachment_ids（K-2066）
      const body = {
        text,
        ...(files.length ? { attachment_ids: files } : {}),
      } as unknown as Ops["sendTicketAgentMessage"]["body"];
      const r = await reached(
        call("sendTicketAgentMessage", { screenId: SCREEN, params: { id: ticketId ?? "" }, body }),
      );
      return r.ok ? { ok: true, id: conv?.id ?? "", created: false } : { ok: false, err: r };
    },
  });

  const down: TalkShape = runsDown(shell.data?.service_status)
    ? {
        notice: (
          <TalkNotice tone="warn" title={STOPPED.title}>
            {STOPPED.text}
          </TalkNotice>
        ),
        off: STOPPED.off,
      }
    : {};
  if (!conv || ticketId === null) return down;
  const today = jstDay(new Date().toISOString());
  const t = ticket.data ?? null;
  // AI があなたの答えを待っている（一覧の行の印）：止まっている帯が無い時だけ、答えを促す帯と案内を出す
  const listed = rows.find((r) => r.id === conv.id);
  const waiting = listed?.thread?.mark === "waiting_answer";
  const wait = waitingNotice(name);
  const asking: TalkShape =
    waiting && !down.notice
      ? {
          notice: (
            <TalkNotice tone="info" title={wait.title}>
              {wait.text}
            </TalkNotice>
          ),
        }
      : {};
  return {
    ...down,
    ...asking,
    // 一覧の答えに開いているスレッドの行が在れば、その行（印つき）のまま出す。無い時だけ先頭に 1 行足す
    convs: (items) => (listed ? items : withThreadRow(items, threadRow(conv, t, today))),
    entries: (e) => withStart(e, startLine(t), hasMore),
    say: { run: (text, files) => say.mutateAsync({ text, files }), pending: say.isPending },
    sayText: (e) => (e.status === 403 ? NO_RIGHT : e.status === 404 ? NOT_FOUND : null),
    placeholder: asking.notice ? wait.placeholder : threadPlaceholder(name),
  };
}
