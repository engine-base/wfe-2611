"use client";
// 運営：運営の記録（/ops/audit・K-2033）の入れ物。listOpsAudit を 1 回読み → 下見と同じ部品 OpsAuditView に値と押したときの関数を渡す。
//   前の分は「もっと前を読む」を押した時だけ読み、後ろに足す。読めなかったら知らせて、いま出ている行は残す
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { PageLoading, notify } from "@/components/k";
import { PlansFallback, useRelogin } from "@/features/F12/ops2/plans-screen";
import { addLogs, addSecurity, toAuditProps, type AuditPart, type OpsAudit } from "@/features/V2/ops-audit/audit-shape";
import { OpsAuditView, type MoreProps, type OpsAuditTab } from "@/features/V2/ops-audit/views";
import { OPS_AUDIT_KEY, fetchOpsAudit, useOpsAudit } from "./use-ops-audit";

const TITLE = "運営の記録";
const MORE_FAILED = "前の分を読めませんでした。もう一度押してください";

export function OpsAuditScreen() {
  const q = useOpsAudit();
  useRelogin(q.data?.kind === "login");
  if (q.data?.kind === "login") return null;
  if (q.isPending) return <PageLoading />;
  if (q.data?.kind === "forbidden") return <PlansFallback title={TITLE} kind="forbidden" />;
  if (q.data?.kind !== "ok") return <PlansFallback title={TITLE} kind="failed" retry={() => void q.refetch()} />;
  return <OpsAuditLoaded data={q.data.data} />;
}

function OpsAuditLoaded({ data }: { data: OpsAudit }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<OpsAuditTab>("log");
  const [now] = useState(() => new Date());
  const [busy, setBusy] = useState<AuditPart | null>(null);
  const [relogin, setRelogin] = useState(false);
  const reading = useRef(false);
  useRelogin(relogin);

  const readMore = async (part: AuditPart, cursor: string) => {
    if (reading.current) return;
    reading.current = true;
    setBusy(part);
    try {
      const r = await fetchOpsAudit({ part, cursor });
      if (r.kind === "login") return setRelogin(true);
      if (r.kind !== "ok") {
        notify(MORE_FAILED);
        return;
      }
      const add = part === "log" ? addLogs : addSecurity;
      qc.setQueryData(OPS_AUDIT_KEY, { kind: "ok", data: add(data, r.data) });
    } finally {
      reading.current = false;
      setBusy(null);
    }
  };
  const moreOf = (part: AuditPart, cursor: string | null): MoreProps | undefined =>
    cursor === null ? undefined : { busy: busy === part, onMore: () => void readMore(part, cursor) };
  const moreLogs = moreOf("log", data.logs_next);
  const moreSecurity = moreOf("security", data.security_next);

  return (
    <OpsAuditView
      {...toAuditProps(data, now)}
      tab={tab}
      onTab={setTab}
      {...(moreLogs ? { moreLogs } : {})}
      {...(moreSecurity ? { moreSecurity } : {})}
    />
  );
}
