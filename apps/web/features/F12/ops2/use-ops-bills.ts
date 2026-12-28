"use client";
// 運営の請求の口を読む・書く（K-984）。一覧は listOpsInvoices（K-983）を月と状態ごとの 1 つの鍵で 1 回（StrictMode でも 1 回・retry しない）。
//   既定でない month・state だけを問い合わせに付ける。外枠の答え（caps と請求の数）は入れ物（K-946）と同じ鍵で、ここからは読み直さない。
//   書く口は issueOpsInvoices（K-981・K-1013・K-1109）と recordPayment（K-982）。印は顧客の画面と同じ Bearer（call）。
//   401 は顧客のログインへ送らない（keepOn401・運営のログインへ移すのは画面）
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { call, type CallErr } from "@/lib/api/call";
export { useOpsShellData } from "@/features/F12/ops/use-ops-workspaces";
import {
  isBillAnswer,
  isBillDraft,
  totalsOfAnswer,
  type BillAnswer,
  type BillDraft,
  type BillState,
  type BillTotals,
} from "./bills-shape";

const SCREEN = "ops-billing";
const opts = { screenId: SCREEN, keepOn401: true } as const;
export const BILLS_KEY = ["k984", "list"] as const;
export const billsKey = (month: string, state: string) => [...BILLS_KEY, month, state] as const;

/** 一覧の口の結果：読めた／入り直し／権限が無い（403）／それ以外の失敗（503・網の切れ・形が違う）。
 *  件数と合計（totals）は口が全部の行から数えた値（K-1676・行は上限で切れているので画面で数えない） */
export type BillsRead =
  | { kind: "ok"; rows: BillAnswer[]; totals: BillTotals }
  | { kind: "login" }
  | { kind: "forbidden" }
  | { kind: "failed" };

/** month は選んだ月（query の month は既定の月なら無い） */
export async function fetchBills(query: { month?: string; state?: BillState }, month: string): Promise<BillsRead> {
  let r: Awaited<ReturnType<typeof call<"listOpsInvoices">>>;
  try {
    r = await call("listOpsInvoices", { ...opts, query });
  } catch {
    return { kind: "failed" }; // 網が切れた
  }
  if (r.ok) {
    const d = r.data as unknown;
    if (!Array.isArray(d) || !d.every(isBillAnswer)) return { kind: "failed" };
    const totals = totalsOfAnswer(r.meta, d, month);
    return totals ? { kind: "ok", rows: d, totals } : { kind: "failed" };
  }
  if (r.status === 401) return { kind: "login" };
  if (r.status === 403) return { kind: "forbidden" };
  return { kind: "failed" };
}

const once = { retry: false, refetchOnWindowFocus: false } as const;

/** 一覧（enabled は caps に money があるときだけ）。月・札を替えて待つ間は前の並びを持つ（K-2038） */
export function useOpsBills(
  key: { month: string; state: string },
  query: { month?: string; state?: BillState },
  enabled: boolean,
) {
  return useQuery({
    queryKey: billsKey(key.month, key.state),
    queryFn: () => fetchBills(query, key.month),
    enabled,
    placeholderData: keepPreviousData,
    ...once,
  });
}

/** 外枠の答えの operator.caps（読めなければ空＝できることが無い） */
export function capsOf(data: unknown): string[] {
  const d = data as { kind?: string; data?: { operator?: { caps?: unknown } } } | undefined;
  const caps = d?.kind === "ok" ? d.data?.operator?.caps : undefined;
  return Array.isArray(caps) ? caps.filter((c): c is string => typeof c === "string") : [];
}

/** 書く口の結果：できた（data と meta）／断られた */
export type BillWrite<T> = { ok: true; data: T; meta: Record<string, unknown> } | { ok: false; err: CallErr };

type Raw = { ok: true; data: unknown; meta: Record<string, unknown> } | CallErr;
async function write<T>(job: () => Promise<Raw>, shape: (d: unknown) => d is T): Promise<BillWrite<T>> {
  const r = await job();
  if (!r.ok) return { ok: false, err: r };
  if (!shape(r.data)) throw new Error("ops invoices: unexpected answer shape"); // 形が違う＝読めない扱い（画面が赤い箱を出す）
  return { ok: true, data: r.data, meta: r.meta };
}

/** まとめて出す（dry_run なら下書きだけ） */
export const issueInvoices = (body: { month: string; dry_run?: true }) =>
  write<BillDraft>(() => call("issueOpsInvoices", { ...opts, body: body as never }), isBillDraft);

/** 入金を記録する・取り消す（答えは 1 行） */
export const recordPayment = (id: string, body: object) =>
  write<BillAnswer>(() => call("recordPayment", { ...opts, params: { id }, body: body as never }), isBillAnswer);

/** 引き落としを始めた数・始められず待ちに戻した数・まだ待っている数（K-2043） */
export interface ChargeCount {
  started: number;
  failed: number;
  left: number;
}
const isCharge = (d: unknown): d is ChargeCount => {
  const c = d as Partial<Record<keyof ChargeCount, unknown>> | null;
  return [c?.started, c?.failed, c?.left].every((n) => typeof n === "number");
};
/** カードの引き落としを始める。口は 1 回に始める数に上限があるので、進んでいる間は残りが無くなるまで続ける。
 *  途中で断られたら、それまでの数と残りを返す（始めた物を無かった事にしない） */
export async function startCharges(): Promise<BillWrite<ChargeCount>> {
  let sum: ChargeCount = { started: 0, failed: 0, left: 0 };
  for (;;) {
    const w = await write<ChargeCount>(() => call("chargeOpsCardInvoices", { ...opts }), isCharge);
    if (!w.ok) return sum.started > 0 ? { ok: true, data: sum, meta: {} } : w;
    sum = { started: sum.started + w.data.started, failed: sum.failed + w.data.failed, left: w.data.left };
    // 落ちた物は待ちに戻っているので、落ちた回で止める（同じ物を何度も頼まない）
    if (w.data.left === 0 || w.data.failed > 0 || w.data.started === 0) return { ...w, data: sum };
  }
}
