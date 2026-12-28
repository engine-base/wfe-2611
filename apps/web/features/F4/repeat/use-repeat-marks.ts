"use client";
// チケットの一覧の印（K-2022）：見えるチケットのくり返しの決まり（listTicketRepeats）を 1 回読み、チケットの id → 印の字の表にする。
//   読めない・0 行は空の表（一覧は今までどおり：列も絞り込みも出さない・知らせも出さない）
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { isRepeatRow, markText } from "@/features/V2/ticket-repeat/api-shape";
import { call } from "@/lib/api/call";
import { REPEAT_SCREEN } from "./use-ticket-repeat";

const KEY = ["ticket-repeats"] as const;
const NONE: ReadonlyMap<string, string> = new Map();

async function readMarks(): Promise<[string, string][]> {
  try {
    const r = await call("listTicketRepeats", { screenId: REPEAT_SCREEN });
    const rows: unknown = r.ok ? r.data : null;
    return Array.isArray(rows) ? rows.filter(isRepeatRow).map((row) => [row.ticket_id, markText(row)]) : [];
  } catch {
    return [];
  }
}

/** enabled が偽の所（下絵・カレンダー・ガントの帯）では口を呼ばず、空の表を返す */
export function useRepeatMarks(enabled = true): ReadonlyMap<string, string> {
  const q = useQuery({
    queryKey: KEY,
    queryFn: readMarks,
    enabled,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const pairs = q.data;
  return useMemo(() => (pairs && pairs.length > 0 ? new Map(pairs) : NONE), [pairs]);
}
