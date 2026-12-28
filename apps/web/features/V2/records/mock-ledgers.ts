// 下見（/dev/mock/v2）で、見本の台帳 ↔ 下絵の状態（?state=）を結ぶ表（K-2035）。左のメニューの中の行・タブ・台帳を選んだ時の道が同じ表を使う。
//   見本の無い組（台帳の「問い合わせ」・台帳の形の「請求」）は載せない
import { mockHref } from "@/features/V2/soon";

export type MockLedgerScreen = "records" | "ledger-def";
/** 台帳の id → 状態（undefined は最初の状態） */
const STATES: Readonly<Record<MockLedgerScreen, Readonly<Record<string, string | undefined>>>> = {
  records: { deals: undefined, invoices: "other", builds: "group-other" },
  "ledger-def": { deals: undefined, builds: "group-other", inquiries: "company-wide" },
};
const FIRST = "deals";

/** その台帳の下絵の道（見本が無ければ undefined） */
export const mockLedgerHref = (screen: MockLedgerScreen, ledgerId: string): string | undefined =>
  ledgerId in STATES[screen] ? mockHref(screen, STATES[screen][ledgerId]) : undefined;
/** いまの状態で見ている台帳の id（台帳を替えない状態は、最初の台帳） */
export const mockLedgerOf = (screen: MockLedgerScreen, state: string | null): string =>
  Object.entries(STATES[screen]).find(([, s]) => s !== undefined && s === state)?.[0] ?? FIRST;
/** 頁の中で台帳を選んだ時：頁は移らず、道だけを合わせる（左のメニューの印とタブが同じ台帳になる） */
export function followLedger(screen: MockLedgerScreen, ledgerId: string): void {
  const href = mockLedgerHref(screen, ledgerId);
  if (href) window.history.replaceState(null, "", href);
}
