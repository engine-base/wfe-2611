"use client";
// 会話の一覧の星と探す（K-2057・D-213）の読みと書き。見た目は conv-tools.tsx（下見と同じ部品）。
//   絞るのは口 listConversations（starred・q）：画面に出ている 30 件の中だけで済ませない。1 回に 30 件・在れば「続きを見る」。
//   探す言葉は、打つのをやめて LIVE_QUERY_WAIT_MS たってから 1 回だけ送る。欄を閉じると言葉も消える。
//   星は口 updateConversation（starred_at に時刻か null）。押した時に先に替え、書けなければ元に戻して知らせる。答えを待つ間の二度押しは 1 回にする
import { keepPreviousData, useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { Button, LIVE_QUERY_WAIT_MS, PAGE_ERROR, errorCodeOf, errorText, useNotify } from "@/components/k";
import { useDebounced } from "@/features/F7/search/use-search";
import { call } from "@/lib/api/call";
import { getToken } from "@/lib/api/client";
import type { ConvFind, ConvStar } from "./conv-tools";
import type { ConvItem } from "./talk";
import { toConvItems, type ConversationRow, type ConversationView } from "./talk-words";
import { CONVS_KEY, LIST_LIMIT, SCREEN, TalkError, convKey } from "./use-talk";

interface Page {
  rows: ConversationRow[];
  cursor: string | null;
}

/** 星か言葉で絞った一覧。どちらも無い間は読まない */
function useFound(kinds: string | undefined, only: boolean, word: string) {
  return useInfiniteQuery({
    queryKey: [...CONVS_KEY, "find", kinds ?? "", only, word] as const,
    enabled: typeof window !== "undefined" && Boolean(getToken()) && (only || word !== ""),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    placeholderData: keepPreviousData, // 言葉を打ち替える間は前の答えを残す（一覧がちらつかない）
    initialPageParam: "",
    queryFn: async ({ pageParam }): Promise<Page> => {
      const r = await call("listConversations", {
        screenId: SCREEN,
        query: {
          limit: LIST_LIMIT,
          ...(kinds ? { kinds } : {}),
          ...(only ? { starred: "true" } : {}),
          ...(word ? { q: word } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      });
      if (!r.ok) throw new TalkError(r.status, errorCodeOf(r));
      const cursor = r.meta["cursor"];
      return { rows: r.data as unknown as ConversationRow[], cursor: typeof cursor === "string" ? cursor : null };
    },
    getNextPageParam: (last) => last.cursor ?? undefined,
  });
}

/** 星の有無：一覧 → 絞った一覧 → 開いている会話 の順に新しい方で上書きし、最後にいま押した分を重ねる */
function starredIds(
  rows: readonly ConversationRow[],
  view: ConversationView | undefined,
  pressed: ReadonlyMap<string, boolean>,
): ReadonlySet<string> {
  const on = new Map<string, boolean>();
  const conv = view?.conversation;
  if (conv) on.set(conv.id, conv.starred === true);
  for (const r of rows) on.set(r.id, r.starred === true);
  for (const [id, v] of pressed) on.set(id, v);
  return new Set([...on].filter(([, v]) => v).map(([id]) => id));
}

/** 読んだ一覧（ふつうの並び・絞った並び）の 1 行の星を替えた写しを返す */
function withStar<T extends ConversationRow[] | InfiniteData<Page>>(old: T | undefined, id: string, on: boolean) {
  if (!old) return old;
  const flag = (r: ConversationRow): ConversationRow => (r.id === id ? { ...r, starred: on } : r);
  return Array.isArray(old)
    ? old.map(flag)
    : { ...old, pages: old.pages.map((p) => ({ ...p, rows: p.rows.map(flag) })) };
}

/** 星を付ける・外す。pressed は、口の答えを待つ間だけ持つ。書けたら読んだ一覧と会話の値を替える（読み直さない） */
function useStar() {
  const qc = useQueryClient();
  const notify = useNotify();
  const [pressed, setPressed] = useState<ReadonlyMap<string, boolean>>(new Map());
  const busy = useRef(new Set<string>());
  const press = async (id: string, on: boolean): Promise<void> => {
    if (busy.current.has(id)) return;
    busy.current.add(id);
    setPressed((m) => new Map(m).set(id, on));
    let failed: string | null = null;
    try {
      const r = await call("updateConversation", {
        screenId: SCREEN,
        params: { id },
        body: { starred_at: on ? new Date().toISOString() : null },
      });
      if (!r.ok) failed = r.status === 404 ? PAGE_ERROR.notFound : errorCodeOf(r);
      else {
        qc.setQueriesData<ConversationRow[] | InfiniteData<Page>>({ queryKey: CONVS_KEY }, (old) =>
          withStar(old, id, on),
        );
        qc.setQueryData<ConversationView>(convKey(id), (v) =>
          v ? { ...v, conversation: { ...v.conversation, starred: on } } : v,
        );
      }
    } catch {
      failed = PAGE_ERROR.offline; // 網が切れた（口に届かない）
    } finally {
      busy.current.delete(id);
      setPressed((m) => new Map([...m].filter(([k]) => k !== id)));
    }
    if (failed)
      notify(on ? "星を付けられませんでした" : "星を外せませんでした", {
        type: "error",
        description: errorText(failed).entry.message,
      });
  };
  return { pressed, press };
}

export interface ConvTools {
  star: ConvStar;
  find: ConvFind;
  /** 絞った一覧（絞っていない・まだ答えが無い間は無い） */
  shown?: readonly ConvItem[];
  convNote?: ReactNode;
}

export function useConvTools(o: {
  kinds: string | undefined;
  rows: readonly ConversationRow[];
  view: ConversationView | undefined;
  today: string;
  name: string;
}): ConvTools {
  const [only, setOnly] = useState(false);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const typed = open ? q.trim() : "";
  const waited = useDebounced(typed, LIVE_QUERY_WAIT_MS);
  const word = typed === "" ? "" : waited;
  const active = only || typed !== "";
  const found = useFound(o.kinds, only, word);
  const { pressed, press } = useStar();

  // 打ち終わって、いまの言葉の答えが届いているか（届くまでは前の答えを並べ、「探しています…」を添える）
  const settled = typed === word && !found.isPlaceholderData;
  const rows = active ? found.data?.pages.flatMap((p) => p.rows) : undefined;
  const failed = active && settled && found.isError;
  const ids = starredIds([...o.rows, ...(rows ?? [])], o.view, pressed);

  const star: ConvStar = { ids, only, onOnly: setOnly, onStar: (id, on) => void press(id, on) };
  const find: ConvFind = {
    open,
    onOpen: (v) => {
      setOpen(v);
      if (!v) setQ("");
    },
    q,
    onQ: setQ,
    hits: rows && typed !== "" ? new Map(rows.map((r) => [r.id, r.hit ?? ""] as const)) : null,
  };

  let convNote: ReactNode;
  if (failed) {
    const code = found.error instanceof TalkError ? found.error.code : PAGE_ERROR.loadFailed;
    convNote = (
      <div className="k-room-conv-none" role="alert">
        <p>{errorText(code).entry.message}</p>
        <Button size="sm" variant="outlined" onClick={() => void found.refetch()}>
          もう一度読む
        </Button>
      </div>
    );
  } else if (active && (!rows || !settled))
    convNote = (
      <p className="k-room-conv-none" role="status">
        探しています…
      </p>
    );
  else if (active && found.hasNextPage)
    convNote = (
      <Button size="sm" variant="ghost" loading={found.isFetchingNextPage} onClick={() => void found.fetchNextPage()}>
        続きを見る
      </Button>
    );

  // 絞っている間は、口が答えた会話だけを並べる（答えを待つ間・読めない時は並べない＝絞っていない一覧を当たりに見せない）
  const shown = active ? toConvItems(rows ?? [], o.today, o.name) : undefined;
  return { star, find, ...(shown ? { shown } : {}), ...(convNote ? { convNote } : {}) };
}
