"use client";
// 詳細の頭の「…」（K-458・D-150.25）。見た目の部品 MoreMenu（views.tsx・K-431）に開く・移る関数を渡してつなぐだけ。
//   「複製する」は複製の小窓（K-446 の DuplicateFlow）・「版と差分を見る」は版と差分の頁（K-449・/tickets/:id/versions）。
//   K-2064：「リンクをコピー」はこのチケットの頁の道を写す・「実行の記録を見る」は右のパネルと同じ板（RunLogDialog・同じ覚えを読む）・
//   「ひな形にする」は確かめてから種別のひな形を置き換える（template-dialog.tsx。できないときは押せない形と訳）。
//   小窓はメニューの外に並べて置く（メニューが閉じても小窓が残る）。閉じたら焦点を「…」へ戻す
//   （開いた時点の焦点は消えていくメニューの項目なので、Base UI の戻し先が決まらない）。onDelete は段 8 の K-590（消す）の差し込み口
import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { DuplicateFlow, sourceOf } from "@/features/F4/duplicate/duplicate-button";
import { versionsHref } from "@/features/F4/versions/versions-href";
import { useNotify } from "@/components/k";
import { RunLogDialog } from "@/features/F5/delegate/run-log";
import { useRunLog } from "@/features/F5/delegate/use-run";
import { ONCE } from "@/lib/api/once";
import { me } from "@/lib/auth/ext";
import { rolesOfRoleId } from "@/lib/auth/role";
import { templateState } from "./template";
import { TemplateDialog } from "./template-dialog";
import { MoreMenu } from "./views";

export interface DetailMoreProps {
  ticket: SlotTicket;
  onDelete?: () => void;
}

/** 題名の行の「…」と、窓の頭の「…」（K-1415）。無ければ何もしない：頁が替わった後など */
const MORE_BTN = "header.k-page-head .k-f4-more-btn, .k-peek-head .k-f4-more-btn";
function focusMore(): void {
  document.querySelector<HTMLButtonElement>(MORE_BTN)?.focus();
}

/** 閉じた直後と、次の描画のあと（Base UI が先に別の所へ戻しても、こちらが勝つ） */
function backToMore(): void {
  focusMore();
  requestAnimationFrame(() => requestAnimationFrame(focusMore));
}

type Win = "duplicate" | "runs" | "template";

export function DetailMore({ ticket, onDelete }: DetailMoreProps) {
  const router = useRouter();
  const notify = useNotify();
  // 役は、並びの複製の小窓・外枠と同じ鍵 ["me"] から決める。session の口（/api/auth/get-session）は読まない：詳細の口の台帳に無い口を増やさない（K235・K237）
  const who = useQuery({ queryKey: ["me"], queryFn: me, ...ONCE });
  const admin = who.isSuccess && rolesOfRoleId(who.data?.role_id).includes("R1");
  const [win, setWin] = useState<Win | null>(null);
  const log = useRunLog(ticket.id, win === "runs");
  const template = templateState(ticket.detail, admin);
  const onWin = (w: Win) => (open: boolean) => {
    setWin(open ? w : null);
    if (!open) backToMore();
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tickets/${ticket.id}`);
      notify("リンクをコピーしました");
    } catch {
      notify("コピーできませんでした。アドレスの欄から写してください", { type: "error" });
    }
  };
  return (
    <>
      <MoreMenu
        onDuplicate={() => setWin("duplicate")}
        onVersions={() => router.push(versionsHref(ticket.id) as Route)}
        onLink={() => void copyLink()}
        onRuns={() => setWin("runs")}
        {...(template.ok ? { onTemplate: () => setWin("template") } : { templateOff: template.reason })}
        {...(onDelete ? { onDelete } : {})}
      />
      <DuplicateFlow source={sourceOf(ticket.detail)} open={win === "duplicate"} onOpenChange={onWin("duplicate")} />
      <RunLogDialog runs={log.runs} failed={log.failed} open={win === "runs"} onOpenChange={onWin("runs")} />
      {template.ok ? (
        <TemplateDialog source={template.source} open={win === "template"} onOpenChange={onWin("template")} />
      ) : null}
    </>
  );
}
