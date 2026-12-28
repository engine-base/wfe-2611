"use client";
// 人が止めた後の白い箱（K-734）の［自分で直す］（K-1954・Kaname の中のチケット DEV-84）。
//   前は押せない形の置き物だった。理由ごとの帯（StoppedHandSlot・K-486）と同じ手（確認の小窓 → takeoverActionRun → 読み直し）を使う。
//   押せるのは担当者本人だけ（ほかの人には押せない形で、訳を title に出す）。引き取れない実行（承認の後の実行・もう引き取った）には出さない
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { me } from "@/lib/auth/ext";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { assigneeOf, showsStopBand } from "@/features/F7/stopped/stopped-hand-slot";
import { useStoppedHand } from "@/features/F7/stopped/use-stopped-hand";
import { StopHand, TakeoverConfirm } from "@/features/F7/stopped/views";
import type { RunView } from "./use-run";

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

export interface TakeoverActProps {
  /** 詳細（getTicket）。担当者を読む（無ければ誰も押せない） */
  ticket: SlotTicket;
  run: RunView;
  /** 実行と詳細の読み直し */
  onChanged: () => Promise<void>;
  /** 引き取れない実行のときに出す物（前からの置き物） */
  fallback: ReactNode;
}

export function TakeoverAct({ ticket, run, onChanged, fallback }: TakeoverActProps): ReactNode {
  const shown = showsStopBand(run);
  const who = useQuery({ queryKey: ["me"], queryFn: me, enabled: shown, ...ONCE });
  const hand = useStoppedHand(run.id, onChanged);
  if (!shown) return fallback;
  const assignee = assigneeOf(ticket.detail);
  const canTakeover = !!assignee.id && who.isSuccess && who.data.member_id === assignee.id;
  return (
    <>
      <StopHand
        kind="unknown"
        canAct={false}
        canTakeover={canTakeover}
        assignee={assignee.name}
        onTakeover={hand.start}
      />
      <TakeoverConfirm
        open={hand.open}
        who={`${run.by?.display_name ?? "自分"}のAI`}
        assigneeName={assignee.name}
        notice={hand.notice}
        busy={hand.busy}
        onOpenChange={hand.onOpenChange}
        onConfirm={hand.confirm}
      />
    </>
  );
}
