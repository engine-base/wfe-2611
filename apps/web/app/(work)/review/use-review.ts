"use client";
// ふりかえり /review（K-2054）の口を呼ぶ。読むのは getReview 1 本。書くのは、自分のAI に読みを頼む requestReviewReading と、管理者の「見せる相手」の setReviewShares
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { notify } from "@/components/k";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import type { Read } from "@/features/F4/create-ticket/ledger-defs";
import { isReview, shareItems, type ReviewA } from "@/features/V2/review/review-shape";
import type { ReviewTab, ShareChoice } from "@/features/V2/review/views";
import { call } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";
import { BUSY, STALE, readOne, refusedText, useAiStopped, usePoll, useWrite } from "../hypotheses/goal-api";

export const SCREEN = "review";
const KEY = ["k2054", "review"] as const;

export interface ReviewApi {
  read: Read<ReviewA> | undefined;
  aiName: string;
  aiStopped: boolean;
  repairHref: string | undefined;
  busy: boolean;
  onAsk: (tab: ReviewTab) => void;
  saveShares: (choice: ShareChoice) => Promise<boolean>;
  shareError: string | undefined;
}

export function useReview(): ReviewApi {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => readOne(() => call("getReview", { screenId: SCREEN }), isReview),
    ...ONCE,
    gcTime: 0,
  });
  const ai = useAiStopped(SCREEN);
  const me = useCloneMe();
  const { busy, write } = useWrite();
  const [shareError, setShareError] = useState<string>();
  const { refetch } = q;
  const data = q.data?.kind === "ok" ? q.data.data : undefined;
  usePoll(data?.periods.some((p) => p.reading?.state === "pending") ?? false, refetch);

  const onAsk = (key: ReviewTab): void => {
    void write(() => call("requestReviewReading", { body: { key } as never, screenId: SCREEN })).then((w) => {
      if (!w) return;
      if (w.ok) notify("読みを頼みました。書き終わるとここに出ます");
      else notify(refusedText(w), { type: "error" });
      if (w.ok || w.code === BUSY) void refetch();
    });
  };
  const saveShares = async (choice: ShareChoice): Promise<boolean> => {
    if (!data?.shares) return false;
    const body = { version: data.shares.version, items: shareItems(choice) } as never;
    setShareError(undefined);
    const w = await write(() => call("setReviewShares", { body, screenId: SCREEN }));
    if (!w) return false;
    if (!w.ok) {
      setShareError(refusedText(w));
      if (w.code === STALE) void refetch();
      return false;
    }
    const shares = w.data as ReviewA["shares"];
    client.setQueryData<Read<ReviewA>>(KEY, (old) =>
      old?.kind === "ok" ? { ...old, data: { ...old.data, shares } } : old,
    );
    notify("見せる相手を保存しました");
    return true;
  };
  return {
    read: ai.pending || me.isLoading ? undefined : q.data,
    aiName: roomName(me.isSuccess ? me.data : undefined),
    aiStopped: ai.stopped,
    repairHref: ai.repairHref,
    busy,
    onAsk,
    saveShares,
    shareError,
  };
}
