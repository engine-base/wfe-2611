"use client";
// 台帳の 2 つの頁の枠（K-2035）：上の帯のいまの場所・題・タブ。いまどちらのタブかは道が決める。
//   タブは見ている台帳（?ledger）を持ち回る。「台帳の形」のタブは、その頁に入れる役（lib/nav.ts の byRole）にだけ出す
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { Crumb } from "@/components/k";
import { GatedSuspense } from "@/components/k/hydration-gate";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { useShellRole } from "@/features/F4/create-ticket/shell-role";
import {
  LEDGER_DEF_LABEL,
  LEDGER_LABEL,
  LedgerFrame,
  LedgerTabs,
  type LedgerTab,
} from "@/features/V2/records/ledger-frame";
import { NAV } from "@/lib/nav";

const HREF: Readonly<Record<LedgerTab, string>> = { records: "/records", "ledger-def": "/settings/ledgers" };
const CRUMBS: Readonly<Record<LedgerTab, Crumb[]>> = {
  records: [{ label: LEDGER_LABEL }],
  "ledger-def": [{ label: LEDGER_LABEL, href: HREF.records }, { label: LEDGER_DEF_LABEL }],
};

function Tabs({ tab, ledger }: { tab: LedgerTab; ledger: string | null }) {
  const role = useShellRole();
  const canDef = role !== null && (NAV.byRole[role] ?? []).some((id) => id === "ledger-def");
  const q = ledger ? `?ledger=${encodeURIComponent(ledger)}` : "";
  return <LedgerTabs tab={tab} recordsHref={HREF.records + q} defHref={canDef ? HREF["ledger-def"] + q : null} />;
}
function TabsHere({ tab }: { tab: LedgerTab }) {
  return <Tabs tab={tab} ledger={useSearchParams().get("ledger")} />;
}

export function LedgerPages({ children }: { children: ReactNode }) {
  const tab: LedgerTab = usePathname() === HREF["ledger-def"] ? "ledger-def" : "records";
  return (
    <ShellFrame screen={tab} crumbs={CRUMBS[tab]}>
      <LedgerFrame
        tabs={
          <GatedSuspense fallback={<Tabs tab={tab} ledger={null} />}>
            <TabsHere tab={tab} />
          </GatedSuspense>
        }
      >
        {children}
      </LedgerFrame>
    </ShellFrame>
  );
}
