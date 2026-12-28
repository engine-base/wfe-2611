"use client";
// 「カンバン」（K-2050）の読み。口は一覧の listTickets だけ（view=all・グループ・帯の欄・言葉・50 件ずつ・並びは一覧の既定）。
//   続きは「もっと見る」を押した時だけ読む。読む間に動いた行が次の頁にも出たら、先に出た方だけ残す。
//   条件を替えた時は、同じグループなら前の並びを薄く残して待つ（別のグループの行は残さない）。古い条件の読みは signal で止める。
//   答えは 30 秒使い回す（ガントの棒と同じ）。チケットを書いた後は lib/api/master-keys.ts の rowsChanged と一覧の頁が、鍵の頭 BOARD_KEY で読み直す。
//   失敗は番号と、送りすぎ（429）で待つ秒を持つ。続きの鍵が読めない（E-LST-001）時は、次に押した時に最初の分から読み直す
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { call } from "@/lib/api/call";
import { BOARD_KEY } from "@/lib/api/master-keys";
import { LIST_RESTART, PAGE_SIZE, type ListItem, type ReadError } from "./use-ticket-list";

const STALE_MS = 30_000;
/** 429 で口が秒を返さない時の待つ秒 */
const WAIT_SEC = 60;

export interface BoardAsk {
  scopeId: string | null;
  /** 検索条件の帯の欄（BAND_KEYS だけ・値は URL の字のまま） */
  band: Readonly<Record<string, string>>;
  /** 帯の言葉 */
  q: string;
}
interface BoardPage {
  rows: readonly ListItem[];
  next: string | null;
}
class BoardReadError extends Error {
  constructor(readonly read: ReadError) {
    super(read.code);
  }
}
const errorOf = (e: unknown): ReadError =>
  e instanceof BoardReadError ? e.read : { code: PAGE_ERROR.loadFailed, waitSec: null };

const boardKey = (a: BoardAsk) =>
  [...BOARD_KEY, a.scopeId, new URLSearchParams(Object.entries(a.band).sort()).toString(), a.q.trim()] as const;

async function readPage(a: BoardAsk, cursor: string | null, signal: AbortSignal): Promise<BoardPage> {
  const word = a.q.trim();
  const r = await call("listTickets", {
    query: {
      view: "all",
      ...(a.scopeId ? { scope_id: a.scopeId } : {}),
      ...a.band,
      ...(word ? { q: word } : {}),
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    },
    screenId: "tickets",
    signal,
  });
  if (!r.ok)
    throw new BoardReadError({
      code: errorCodeOf(r),
      waitSec: r.kind === "rate_limited" ? (r.retryAfterSec ?? WAIT_SEC) : null,
    });
  const next = r.meta["next_cursor"];
  return {
    rows: Array.isArray(r.data) ? (r.data as unknown as ListItem[]) : [],
    next: typeof next === "string" && next ? next : null,
  };
}

function uniqueRows(pages: readonly BoardPage[]): ListItem[] {
  const first = new Map<string, ListItem>();
  for (const r of pages.flatMap((p) => p.rows)) if (!first.has(r.id)) first.set(r.id, r);
  return [...first.values()];
}

export type BoardRead =
  | { state: "loading" }
  | { state: "error"; error: ReadError }
  | {
      state: "ok";
      rows: readonly ListItem[];
      hasMore: boolean;
      loadingMore: boolean;
      /** 前の条件の並びを出して、新しい答えを待っている */
      stale: boolean;
      /** 最初の分からの読み直しの間（続きは受けない） */
      reloading: boolean;
      moreError: ReadError | null;
      reloadError: ReadError | null;
    };
export interface Board {
  read: BoardRead;
  /** 最初の分から、読んである頁の分を読み直す */
  reload: () => void;
  /** 続きを読む */
  more: () => void;
}

export function useBoard(a: BoardAsk): Board {
  const r = useInfiniteQuery({
    queryKey: boardKey(a),
    queryFn: ({ pageParam, signal }) => readPage(a, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    placeholderData: (prev, was) => (was?.queryKey[BOARD_KEY.length] === a.scopeId ? prev : undefined),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: STALE_MS,
  });
  const pages = r.data?.pages;
  const rows = useMemo(() => uniqueRows(pages ?? []), [pages]);
  const reload = (): void => void r.refetch();
  const error = r.isError ? errorOf(r.error) : null;
  const more = (): void => {
    if (r.isFetching) return;
    if (error?.code === LIST_RESTART) reload();
    else void r.fetchNextPage();
  };
  if (!pages) return { read: error ? { state: "error", error } : { state: "loading" }, reload, more };
  return {
    read: {
      state: "ok",
      rows,
      hasMore: r.hasNextPage,
      loadingMore: r.isFetchingNextPage,
      stale: r.isPlaceholderData,
      reloading: r.isFetching && !r.isFetchingNextPage,
      moreError: r.isFetchNextPageError ? error : null,
      reloadError: r.isFetchNextPageError ? null : error,
    },
    reload,
    more,
  };
}
