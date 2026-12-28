"use client";
// 会社の台帳を読む口 listLedgerDefs の呼び方と、答えの置き場（K-2035）。台帳・台帳の 1 件・台帳の形・左のメニューの「台帳」の中が同じ 1 つの答えを使う
//   （鍵が 1 つなので、同時に出ていても口は 1 回）。形を保存した答えもここに書くので、左のメニューと一覧がすぐ新しい形になる
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { isLedgerDef, isLedgerMeta, withFills, type LedgerMetaA } from "@/features/V2/ledger-def/to-view";
import { call } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";
import type { ScreenId } from "@/lib/nav";
import { ledgerOf, type LedgerA } from "@/features/V2/records/answer";

export type Read<T> = { kind: "ok"; data: T } | { kind: "failed"; code: string };
export interface LedgerBoard {
  defs: readonly LedgerA[];
  meta: LedgerMetaA;
}
export const DEFS_KEY = ["k2019", "ledger-defs"] as const;
/** 台帳 1 つの一覧の置き場 */
export const listKey = (ledgerId: string) => ["k2019", "records", ledgerId] as const;
export const failed = (code: string): { kind: "failed"; code: string } => ({ kind: "failed", code });

export async function readDefs(screenId: ScreenId): Promise<Read<LedgerBoard>> {
  try {
    const r = await call("listLedgerDefs", { screenId });
    if (!r.ok) return failed(errorCodeOf(r));
    const rows: unknown = r.data;
    if (!Array.isArray(rows) || !rows.every(isLedgerDef) || !isLedgerMeta(r.meta)) return failed(PAGE_ERROR.loadFailed);
    return { kind: "ok", data: { defs: rows.map((d) => ledgerOf(withFills(d))), meta: r.meta } };
  } catch {
    return failed(PAGE_ERROR.loadFailed); // 網が切れた
  }
}

/** 会社の台帳を読む（開いた時に 1 回・置き場に在ればそれを使う） */
export function useLedgerDefsQuery(screenId: ScreenId, enabled = true): UseQueryResult<Read<LedgerBoard>> {
  return useQuery({ queryKey: DEFS_KEY, queryFn: () => readDefs(screenId), enabled, ...ONCE });
}
