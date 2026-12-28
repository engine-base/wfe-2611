"use client";
// 運営：運営の記録（/ops/audit・K-2033）の口 listOpsAudit を読む。
//   最初は 3 つの区画を 1 回で読む（retry しない）。続きは区画（part）と印（cursor）で読む。401 は顧客のログインへ送らない（移すのは画面）
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import { read } from "@/features/F12/ops2/use-ops-plans";
import { isAudit, type AuditPart, type OpsAudit } from "@/features/V2/ops-audit/audit-shape";

const opts = { screenId: "ops-audit", keepOn401: true } as const;
export const OPS_AUDIT_KEY = ["k2033", "ops-audit"] as const;

export const fetchOpsAudit = (more?: { part: AuditPart; cursor: string }) =>
  read<OpsAudit>(() => call("listOpsAudit", { ...opts, ...(more ? { query: more as never } : {}) }), isAudit);

export const useOpsAudit = () =>
  useQuery({
    queryKey: OPS_AUDIT_KEY,
    queryFn: () => fetchOpsAudit(),
    retry: false,
    refetchOnWindowFocus: false,
  });
