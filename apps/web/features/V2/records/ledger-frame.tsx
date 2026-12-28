// 台帳の頁の枠（K-2035）：題「台帳」と、題の下のタブ「台帳」「台帳の形」。本体は app/(work)/(ledger)/layout.tsx が、下見は下見の外枠が使う。
//   枠は頁の外に 1 つだけ置く：タブを替えても（道は /records と /settings/ledgers）題とタブは作り直されず、下の中身だけが替わる。
//   押す物は題の帯に置かず、中身の頭の道具の行（.k-v2lg-bar）に置く：題とタブの位置が、押す物の数で動かない
import Link from "next/link";
import type { ReactNode } from "react";
import { PageBody, PageHeader } from "@/components/k";
import { routeOf } from "@/components/k/route-of";
import "./ledger-frame.css";

export type LedgerTab = "records" | "ledger-def";
export const LEDGER_LABEL = "台帳";
export const LEDGER_DEF_LABEL = "台帳の形";
const TITLE_ID = "ledger-title";
const SUB = "グループ（部署）ごとの台帳を工程で追い、止まっているものを見つけて次の一手を配る所です";

/** タブ 2 本。defHref が無い人（台帳の形に入れない役）には「台帳の形」を出さない */
export function LedgerTabs(p: { tab: LedgerTab; recordsHref: string; defHref: string | null }) {
  const one = (tab: LedgerTab, label: string, href: string) => (
    <Link className="k-v2lg-tab" href={routeOf(href)} aria-current={p.tab === tab ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <>
      {one("records", LEDGER_LABEL, p.recordsHref)}
      {p.defHref === null ? null : one("ledger-def", LEDGER_DEF_LABEL, p.defHref)}
    </>
  );
}

export function LedgerFrame({ tabs, children }: { tabs: ReactNode; children: ReactNode }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={LEDGER_LABEL} sub={SUB} />
      <nav className="k-v2lg-tabs" aria-label="台帳のタブ">
        {tabs}
      </nav>
      <div className="k-v2lg-main">{children}</div>
    </PageBody>
  );
}

/** 中身の頭の道具の行：左に lead（いま見ている台帳か説明の字）・右に押す物 */
export function LedgerBar({ lead, children }: { lead: ReactNode; children?: ReactNode }) {
  return (
    <div className="k-v2lg-bar">
      {lead}
      {children ? <div className="k-v2lg-acts">{children}</div> : null}
    </div>
  );
}
