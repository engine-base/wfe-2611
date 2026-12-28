// 台帳 /records と 1 件 /records/:id（K-2019）が共に使う、読む口の呼び方と断りの文。
//   読む口は開いた時に 1 回（retry しない・窓に戻っても読み直さない）
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { isLedgerDef, isLedgerMeta, withFills, type LedgerMetaA } from "@/features/V2/ledger-def/to-view";
import { isDetail, isListMeta, isRecord, ledgerOf } from "@/features/V2/records/answer";
import type { DetailA, LedgerA, RecordList } from "@/features/V2/records/answer";
import { call, type CallErr } from "@/lib/api/call";

export const DEFS_KEY = ["k2019", "ledger-defs"] as const;
export const listKey = (ledgerId: string) => ["k2019", "records", ledgerId] as const;
export const recordKey = (id: string) => ["k2019", "record", id] as const;
/** 読む口は 1 回だけ（押して読み直す時だけ読み直す） */
export const ONCE = {
  retry: false,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

export type Read<T> = { kind: "ok"; data: T } | { kind: "failed"; code: string };
export interface LedgerBoard {
  defs: readonly LedgerA[];
  meta: LedgerMetaA;
}
const failed = (code: string): { kind: "failed"; code: string } => ({ kind: "failed", code });
/** 権限が無い時の正本の文の番号 */
const NO_RIGHT = "E-SEC-006";

/** 断りの文：正本の文（番号が正本に在る時）→ 口が返した文 → 状態から決まる正本の文 */
export function refusalText(r: CallErr): string {
  const own = CATALOG[r.code]?.message ?? r.message;
  if (own) return own;
  const code = r.status === 403 ? NO_RIGHT : r.status === 503 ? PAGE_ERROR.down : errorCodeOf(r);
  return CATALOG[code]?.message ?? "";
}
/** 網が切れた時の文 */
export const downText = (): string => CATALOG[PAGE_ERROR.down]?.message ?? "";
/** 画面の全部を替える文（見つからない・読めない） */
export const pageText = (code: string): string => CATALOG[code]?.message ?? downText();

export async function readDefs(screenId: string): Promise<Read<LedgerBoard>> {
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

export async function readList(ledgerId: string, screenId: string): Promise<Read<RecordList>> {
  try {
    const r = await call("listLedgerRecords", { query: { ledger_id: ledgerId }, screenId });
    if (!r.ok) return failed(errorCodeOf(r));
    const rows: unknown = r.data;
    if (!Array.isArray(rows) || !rows.every(isRecord) || !isListMeta(r.meta)) return failed(PAGE_ERROR.loadFailed);
    return { kind: "ok", data: { rows, meta: r.meta } };
  } catch {
    return failed(PAGE_ERROR.loadFailed);
  }
}

export async function readRecord(id: string, screenId: string): Promise<Read<DetailA>> {
  try {
    const r = await call("getLedgerRecord", { params: { id }, screenId });
    if (!r.ok) return failed(errorCodeOf(r));
    const one: unknown = r.data;
    return isDetail(one) ? { kind: "ok", data: one } : failed(PAGE_ERROR.loadFailed);
  } catch {
    return failed(PAGE_ERROR.loadFailed);
  }
}
