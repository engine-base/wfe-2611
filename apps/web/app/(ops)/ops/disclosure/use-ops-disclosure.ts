"use client";
// 運営：開示資料（/ops/disclosure・K-2026）の口 4 本を読む・書く。
//   読む口は 1 つの鍵で 1 回（retry しない）。401 は顧客のログインへ送らない（keepOn401・運営のログインへ移すのは画面）
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import { read } from "@/features/F12/ops2/use-ops-plans";
import { isDisclosure, type OpsDisclosure, type SubprocessorBody } from "@/features/V2/ops-disclosure/disclosure-shape";

const opts = { screenId: "ops-disclosure", keepOn401: true } as const;
export const DISCLOSURE_KEY = ["k2026", "disclosure"] as const;

export const fetchDisclosure = () => read<OpsDisclosure>(() => call("getOpsDisclosure", opts), isDisclosure);
export const useDisclosure = () =>
  useQuery({ queryKey: DISCLOSURE_KEY, queryFn: fetchDisclosure, retry: false, refetchOnWindowFocus: false });

/** 下書きを新しい版として出す（見ていた中身のハッシュを送る） */
export const publishVersion = (contentHash: string) =>
  call("publishOpsDisclosure", { ...opts, body: { content_hash: contentHash } as never });

/** 前の版の中身を、新しい版として出す（体は欄を持たない {}） */
export const revertVersion = (id: string) => call("revertOpsDisclosure", { ...opts, params: { id }, body: {} });

/** サブプロセッサを足す（まだ知らせていない同じ名前の行は入れ直す） */
export const addSubprocessor = (body: SubprocessorBody) => call("addOpsSubprocessor", { ...opts, body: body as never });
