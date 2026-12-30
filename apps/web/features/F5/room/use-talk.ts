"use client";
// 分身の部屋「話す」の読みと書き（K-762）：会話の口（K-757・K-758・K-73）を呼ぶだけ。DB・外・PC に直に触らない。
//   一覧は listConversations（30 件・続きは読まない。星と言葉で絞った一覧は use-conv-tools.tsx）・会話は getConversation。古い行は人が上の端まで巻いたときだけ listConversationMessages。
//   言う：今の会話が無ければ createConversation（体 {}）で作ってから sendConversationMessage（体 { text }）。答えを待つ間の二度押しは 1 回にする。
//   止める：stopConversation（体なし）1 回。答えの形は 11_tickets/K-757.md の「画面が使う答えの形」
import { useMutation, useQuery, type QueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { OpName, Ops } from "@kaname/contracts";
import { call, type CallErr, type CallResult } from "@/lib/api/call";
import { getToken } from "@/lib/api/client";
import { olderCursor, type ConversationRow, type ConversationView, type MessageView } from "./talk-words";

export const SCREEN = "clone-chat";
export const LIST_LIMIT = 30;
/** 流れが使えない間、作業中なら見に行く間隔 */
export const POLL_MS = 5_000;

export const CONVS_KEY = ["k762", "convs"] as const;
/** 会話の一覧と会話の、両方の鍵の頭 */
export const TALK_KEY = ["k762"] as const;
export const convKey = (id: string) => ["k762", "conv", id] as const;

/** 口が断った（code と状態）。読みの失敗を画面で出し分けるために持つ */
export class TalkError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
/** また読めば読めるかもしれない失敗（権限が無い 403・もう無い 404 は読み直さない） */
const retryable = (e: unknown): boolean => e !== null && !(e instanceof TalkError && [403, 404].includes(e.status));
const fail = (r: CallErr): never => {
  throw new TalkError(r.status, r.code);
};
const UNREACHED: CallErr = {
  ok: false,
  status: 0,
  kind: "failed",
  code: "",
  message: null,
  fields: {},
  retryAfterSec: null,
  body: {},
};
/** 言う・止める口：通信が切れて届かなかった（fetch が投げる TypeError）時も、断りと同じ形で返す。黙らず画面が知らせを出せる */
export async function reached<K extends OpName>(answer: Promise<CallResult<K>>): Promise<CallResult<K>> {
  try {
    return await answer;
  } catch (e: unknown) {
    if (e instanceof TypeError) return UNREACHED;
    throw e;
  }
}
const signedIn = (): boolean => typeof window !== "undefined" && Boolean(getToken());

/** 会話の一覧。kinds（例 "clone,ticket"）を渡した頁だけ、スレッドも印つきで読む（K-2031）。渡さなければ今までどおり */
export function useConvs(kinds?: string, active = true) {
  return useQuery({
    queryKey: kinds ? [...CONVS_KEY, kinds] : CONVS_KEY,
    enabled: signedIn() && active,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async (): Promise<ConversationRow[]> => {
      const r = await call("listConversations", {
        screenId: SCREEN,
        query: { limit: LIST_LIMIT, ...(kinds ? { kinds } : {}) },
      });
      return r.ok ? (r.data as unknown as ConversationRow[]) : fail(r);
    },
  });
}

export function useConv(id: string | null, poll: boolean, active = true) {
  return useQuery({
    queryKey: convKey(id ?? ""),
    enabled: signedIn() && active && id !== null,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
    // 流れが使えない間だけ、作業中（work か running_job_id が在る）なら 5 秒ごとに見に行く（G-16）
    //   読み直しだけが落ちた時は、手元の会話が古く作業中かどうかが分からない。流れに関わらず、読めるまで見に行く（K-2072）
    refetchInterval: (q) => {
      const v = q.state.data;
      if (!v) return false;
      const working = v.work !== null || v.running_job_id !== null;
      return retryable(q.state.error) || (poll && working) ? POLL_MS : false;
    },
    queryFn: async (): Promise<ConversationView> => {
      const r = await call("getConversation", { screenId: SCREEN, params: { id: id ?? "" } });
      return r.ok ? (r.data as unknown as ConversationView) : fail(r);
    },
  });
}

interface OlderState {
  id: string | null;
  rows: MessageView[];
  more: boolean | null;
  busy: boolean;
  failed: boolean;
}
const noOlder = (id: string | null): OlderState => ({ id, rows: [], more: null, busy: false, failed: false });

/** 古い行（上に足す分）。会話を替えたら空に戻す。読めなければ failed（もう一度 load で読み直す） */
export function useOlder(id: string | null) {
  const [state, setState] = useState<OlderState>(() => noOlder(id));
  const reading = useRef<string | null>(null);
  const cur = state.id === id ? state : noOlder(id);
  const load = useCallback(
    async (oldest: MessageView | undefined) => {
      if (!id || !oldest || reading.current === id) return;
      reading.current = id;
      // 読んでいる間に別の会話へ移っていたら、答えを捨てる
      const put = (next: (s: OlderState) => Partial<OlderState>) =>
        setState((s) => (s.id === id ? { ...s, ...next(s) } : s));
      setState((s) => ({ ...(s.id === id ? s : noOlder(id)), busy: true, failed: false }));
      try {
        const r = await call("listConversationMessages", {
          screenId: SCREEN,
          params: { id },
          query: { cursor: olderCursor(oldest) },
        });
        if (!r.ok) return put(() => ({ busy: false, failed: true }));
        const rows = r.data as unknown as MessageView[];
        put((s) => ({ rows: [...rows, ...s.rows], more: Boolean(r.meta.cursor), busy: false }));
      } catch {
        put(() => ({ busy: false, failed: true }));
      } finally {
        if (reading.current === id) reading.current = null;
      }
    },
    [id],
  );
  return { rows: cur.rows, more: cur.more, busy: cur.busy, failed: cur.failed, load };
}

/** 話した時に見ている物（K-2062）。中身はサーバーが、話した人の権限の中で組む */
export interface Seeing {
  label: string;
  ticket_id?: string;
  page_id?: string;
}

export type SayResult = { ok: true; id: string; created: boolean } | { ok: false; err: CallErr };

/** 言う。current が null なら会話を作ってから言う。待つ間の二度押しは無視する（言う口は 1 回） */
export function useSay() {
  const m = useMutation({
    mutationFn: async ({
      current,
      text,
      provider,
      seeing,
      files = [],
    }: {
      current: string | null;
      text: string;
      provider?: "claude" | "chatgpt";
      seeing?: Seeing;
      /** 付けたファイルの id（K-2066） */
      files?: readonly string[];
    }): Promise<SayResult> => {
      let id = current;
      if (id === null) {
        const c = await reached(call("createConversation", { screenId: SCREEN, body: {} }));
        if (!c.ok) return { ok: false, err: c };
        id = (c.data as unknown as { id: string }).id;
      }
      // 体は { text }（K-758 の口の入力。契約の生成型が置き場の列の形のままなので、ここで形を合わせる）。
      //   ChatGPT を選んだ時だけ provider を足す（K-1952。無ければ今までどおり Claude＝PC で動く）
      const body = {
        text,
        ...(provider === "chatgpt" ? { provider } : {}),
        ...(seeing ? { seeing } : {}),
        ...(files.length ? { attachment_ids: files } : {}),
      } as unknown as Ops["sendConversationMessage"]["body"];
      const r = await reached(call("sendConversationMessage", { screenId: SCREEN, params: { id }, body }));
      return r.ok ? { ok: true, id, created: current === null } : { ok: false, err: r };
    },
  });
  return m;
}

export function useStop() {
  return useMutation({
    mutationFn: async (id: string) => reached(call("stopConversation", { body: {}, screenId: SCREEN, params: { id } })),
  });
}

export async function refreshConv(qc: QueryClient, id: string): Promise<void> {
  await qc.refetchQueries({ queryKey: convKey(id), exact: true });
}
