"use client";
// 退会する（/settings/close・K-2027）の口 3 本を呼ぶ。読む口は 1 つの鍵で 1 回（retry しない）。
//   申し込む・取り消すの答えは、ワークスペースを消す手続き（K-832）と同じ分け方（settle・outcomeOf）で分ける
import { useQuery } from "@tanstack/react-query";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { settle, type DeletionOutcome } from "@/features/F10/ws/use-deletion";
import { isClosureAnswer, type ClosureAnswer } from "@/features/V2/account-close/close-shape";
import { call } from "@/lib/api/call";

export const SCREEN = "account-close";
export const CLOSURE_KEY = ["k2027", "closure"] as const;

export type ClosureRead = { kind: "ok"; data: ClosureAnswer } | { kind: "denied" } | { kind: "failed"; code: string };

/** 退会の今を読む。権限が無い（403）は denied・ほかの読めないは誤りの番号つきの failed */
export async function readClosure(): Promise<ClosureRead> {
  try {
    const r = await call("getWorkspaceClosure", { screenId: SCREEN });
    if (r.ok)
      return isClosureAnswer(r.data) ? { kind: "ok", data: r.data } : { kind: "failed", code: PAGE_ERROR.loadFailed };
    return r.kind === "forbidden" ? { kind: "denied" } : { kind: "failed", code: errorCodeOf(r) };
  } catch {
    return { kind: "failed", code: PAGE_ERROR.loadFailed }; // 網が切れた
  }
}
export const useClosure = () =>
  useQuery({ queryKey: CLOSURE_KEY, queryFn: readClosure, retry: false, refetchOnWindowFocus: false });

/** 退会を申し込む（打った名前をそのまま送る。比べ方は口と同じ完全一致） */
export const startClosure = (confirmName: string): Promise<DeletionOutcome> =>
  settle(() => call("requestWorkspaceClosure", { body: { confirm_name: confirmName }, screenId: SCREEN }));

/** 退会の手続きを取り消す */
export const cancelClosure = (): Promise<DeletionOutcome> =>
  settle(() => call("cancelWorkspaceClosure", { screenId: SCREEN }));
