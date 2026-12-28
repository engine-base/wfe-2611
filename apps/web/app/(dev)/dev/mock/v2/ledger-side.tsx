"use client";
// 下見の台帳の 2 つの画面（v2-records・v2-ledger-def）の枠と、左のメニューの「台帳」の中（K-2035）。
//   部品は本体と同じ物（NavSubs・LedgerFrame・LedgerTabs）。口の代わりに見本の台帳の名前を渡すだけ
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { NavSubs, type OnHere } from "@/components/k/nav-link";
import { LedgerFrame, LedgerTabs } from "@/features/V2/records/ledger-frame";
import { LEDGER_INSIDE, LEDGER_NONE } from "@/features/F4/create-ticket/ledger-nav";
import { mockLedgerHref, mockLedgerOf, type MockLedgerScreen } from "@/features/V2/records/mock-ledgers";
import { LEDGER_SETS } from "@/features/V2/records/sample";
import { mockHref } from "@/features/V2/soon";

/** 「台帳の形」のタブを出さない人の状態（メンバー・閲覧のみの人） */
const NO_DEF: readonly (string | null)[] = ["member", "guest"];
const NAMES = LEDGER_SETS.flatMap((s) => s.ledgers);

export const isLedgerScreen = (id: string): id is MockLedgerScreen => id === "records" || id === "ledger-def";

function Rows({ screen, onHere }: { screen: string; onHere: OnHere }) {
  const state = useSearchParams().get("state");
  const here = isLedgerScreen(screen) ? mockLedgerOf(screen, state) : undefined;
  const zero = screen === "ledger-def" && state === "empty";
  return (
    <NavSubs
      label={LEDGER_INSIDE}
      rows={
        zero
          ? []
          : NAMES.map((l) => {
              const href = mockLedgerHref("records", l.id);
              return {
                key: l.id,
                label: l.name,
                href: href ?? "",
                current: l.id === here,
                pending: href === undefined,
              };
            })
      }
      none={{ label: LEDGER_NONE, href: mockHref("records") }}
      onHere={onHere}
    />
  );
}
/** 外枠の口 navInside に渡す物 */
export const mockLedgerInside = (screen: string) => ({
  records: (onHere: OnHere): ReactNode => <Rows screen={screen} onHere={onHere} />,
});

/** 題「台帳」とタブの枠 */
export function MockLedgerFrame({ screen, children }: { screen: MockLedgerScreen; children: ReactNode }) {
  const state = useSearchParams().get("state");
  const ledger = mockLedgerOf(screen, state);
  const to = (s: MockLedgerScreen): string => mockLedgerHref(s, ledger) ?? mockHref(s);
  return (
    <LedgerFrame
      tabs={
        <LedgerTabs
          tab={screen}
          recordsHref={to("records")}
          defHref={screen === "records" && NO_DEF.includes(state) ? null : to("ledger-def")}
        />
      }
    >
      {children}
    </LedgerFrame>
  );
}
