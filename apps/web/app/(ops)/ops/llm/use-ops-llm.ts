"use client";
// 運営：AI の動かし方と使用量（/ops/llm・K-2025）の口 4 本を読む・書く。
//   読む口は 1 つの鍵で 1 回（retry しない）。401 は顧客のログインへ送らない（keepOn401・運営のログインへ移すのは画面）
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import { read } from "@/features/F12/ops2/use-ops-plans";
import {
  isLimitDetail,
  isOpsLlm,
  type LimitBody,
  type OpsLlmData,
  type OpsLlmLimitDetail,
} from "@/features/V2/ops-llm/ops-llm-shape";

const opts = { screenId: "ops-llm", keepOn401: true } as const;
export const LLM_KEY = ["k2025", "llm"] as const;

export const fetchLlm = () => read<OpsLlmData>(() => call("getOpsLlm", opts), isOpsLlm);
export const useOpsLlm = () =>
  useQuery({ queryKey: LLM_KEY, queryFn: fetchLlm, retry: false, refetchOnWindowFocus: false });

/** 1 社の上限（今の値・プランの値・変更の履歴） */
export const fetchLimit = (id: string) =>
  read<OpsLlmLimitDetail>(() => call("getOpsLlmLimit", { ...opts, params: { id } }), isLimitDetail);

/** 1 社の上限を変える・プランの値に戻す（本人確認の取り直しの後に呼ぶ） */
export const saveLimit = (id: string, body: LimitBody) =>
  call("updateOpsLlmLimit", { ...opts, params: { id }, body: body as never });

/** 運営のキーを許可する（true）・止める（false） */
export const savePermit = (id: string, allowed: boolean) =>
  call("updateOpsLlmPermit", { ...opts, params: { id }, body: { allowed } as never });
