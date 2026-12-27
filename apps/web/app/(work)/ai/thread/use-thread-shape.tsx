"use client";
// 会話（スレッド）/ai/thread の形（K-2015）：チケットから始まった会話（talk_kind "ticket"）を、スレッドの行・始まりの知らせ・
//   チケットの AI に伝える口（sendTicketAgentMessage）で出す。AI が止まっている間（稼働状況 runs が down）は帯を出して書く欄を閉じる。
//   稼働状況は外枠と同じ鍵で読む（口は増えない）。チケットの番号と題は 1 回だけ読む（読めなくても箱にしない＝会話の題で出す）
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Ops } from "@kaname/contracts";
import { ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import type { TalkShape } from "@/features/F5/room/room-talk";
import { roomName } from "@/features/F5/room/room-words";
import { TalkNotice } from "@/features/F5/room/talk";
import { jstDay, type ConversationView } from "@/features/F5/room/talk-words";
import { NOT_FOUND, NO_RIGHT } from "@/features/F5/room/ticket-talk-panel";
import { useCloneMe } from "@/features/F5/room/use-clone";
import type { SayResult } from "@/features/F5/room/use-talk";
import {
  STOPPED,
  runsDown,
  startLine,
  threadPlaceholder,
  threadRow,
  withStart,
  withThreadRow,
  type ThreadTicket,
} from "@/features/V2/clone-thread/thread-words";
import { call } from "@/lib/api/call";
import { getToken } from "@/lib/api/client";

const SCREEN = "clone-chat";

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

export function useThreadShape(view: ConversationView | undefined, hasMore: boolean): TalkShape {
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
    mutationFn: async (text: string): Promise<SayResult> => {
      // 体は { text } だけ（K-763 の口の入力。右のパネルの use-ticket-talk.ts と同じ形）
      const body = { text } as unknown as Ops["sendTicketAgentMessage"]["body"];
      const r = await call("sendTicketAgentMessage", { screenId: SCREEN, params: { id: ticketId ?? "" }, body });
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
  return {
    ...down,
    convs: (items) => withThreadRow(items, threadRow(conv, t, today)),
    entries: (e) => withStart(e, startLine(t), hasMore),
    say: { run: (text) => say.mutateAsync(text), pending: say.isPending },
    sayText: (e) => (e.status === 403 ? NO_RIGHT : e.status === 404 ? NOT_FOUND : null),
    placeholder: threadPlaceholder(name),
  };
}
