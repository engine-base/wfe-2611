// 台帳の 2 つの頁（/records と /settings/ledgers）の枠の置き場（K-2035）。題「台帳」とタブをここで 1 回だけ描き、頁は中身だけを描く。
//   Next の layout は中の頁が替わっても作り直されないので、タブを替えても題とタブは消えない・動かない。
//   台帳の 1 件 /records/:id は自分の題を持つので、この枠に入れない（app/(work)/records/[id]）
import type { ReactNode } from "react";
import { LedgerPages } from "./ledger-pages";

export default function LedgerLayout({ children }: { children: ReactNode }) {
  return <LedgerPages>{children}</LedgerPages>;
}
