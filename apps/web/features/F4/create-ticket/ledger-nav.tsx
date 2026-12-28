"use client";
// 左のメニューの「台帳」の中（K-2035）：この会社の台帳の名前。押すと /records?ledger=<id>。
//   開いている間だけ描かれる（components/k/nav-link.tsx の NavGroup）ので、口 listLedgerDefs は中を開いた時と台帳の頁にいる時だけ読む。
//   いま見ている台帳の決め方は頁と同じ：道の ?ledger、無ければ先頭の台帳
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { GatedSuspense } from "@/components/k/hydration-gate";
import { NavSubs, type NavSubRow, type OnHere } from "@/components/k/nav-link";
import { pickLedger } from "@/features/V2/ledger-def/to-view";
import type { LedgerA } from "@/features/V2/records/answer";
import { listKey, useLedgerDefsQuery } from "./ledger-defs";
import { setName } from "@/features/V2/records/ledgers";

export const LEDGER_INSIDE = "台帳の中";
export const LEDGER_NONE = "まだ台帳がありません";
const RECORDS = "/records";
const DEFS = "/settings/ledgers";

/** 今の道で見ている台帳の id（台帳の 2 つの頁でなければ無し） */
export function ledgerHere(path: string, want: string | null, defs: readonly LedgerA[]): string | undefined {
  if (path === DEFS) return pickLedger(defs, want)?.id;
  if (path !== RECORDS) return undefined;
  return want ? defs.find((d) => d.id === want)?.id : defs[0]?.id;
}
/** 行の字：台帳の名前。同じ名前が 2 つ以上在る時だけ、グループの名前を添える */
export function ledgerRowName(d: Pick<LedgerA, "name" | "group">, defs: readonly Pick<LedgerA, "name">[]): string {
  if (defs.filter((x) => x.name === d.name).length < 2) return d.name;
  return `${d.name}（${setName(d.group ? { id: d.group.id, name: d.group.name, color: "gray" } : undefined)}）`;
}

const none = { label: LEDGER_NONE, href: RECORDS };

function LedgerRows({ onHere }: { onHere: OnHere }) {
  const path = usePathname() ?? "";
  const want = useSearchParams().get("ledger");
  const qc = useQueryClient();
  const q = useLedgerDefsQuery("records");
  const read = q.data;
  // 読み直している間は、失敗の行でなく棒に戻す
  if (!read || (read.kind === "failed" && q.isFetching))
    return <NavSubs label={LEDGER_INSIDE} rows={null} none={none} onHere={onHere} />;
  if (read.kind === "failed")
    return <NavSubs label={LEDGER_INSIDE} rows={[]} none={none} onHere={onHere} onRetry={() => void q.refetch()} />;
  const { defs } = read.data;
  const here = ledgerHere(path, want, defs);
  const rows = defs.map((d): NavSubRow => ({
    key: d.id,
    label: ledgerRowName(d, defs),
    href: `${RECORDS}?ledger=${encodeURIComponent(d.id)}`,
    current: d.id === here,
    // 別の台帳へ移る時は、前に読んだ一覧を使わずに読み直す（頁の「台帳を切り替える」と同じ）
    onPick: () => (path === RECORDS && d.id === here ? undefined : qc.removeQueries({ queryKey: listKey(d.id) })),
  }));
  return <NavSubs label={LEDGER_INSIDE} rows={rows} none={none} onHere={onHere} />;
}

/** 外枠の口 navInside に渡す物 */
export const ledgerInside = (onHere: OnHere): ReactNode => (
  <GatedSuspense fallback={<NavSubs label={LEDGER_INSIDE} rows={null} none={none} />}>
    <LedgerRows onHere={onHere} />
  </GatedSuspense>
);
