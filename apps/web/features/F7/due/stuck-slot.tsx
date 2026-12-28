"use client";
// 詳細の帯の区画の「詰まっています」（K-1965・D-125.97）。値は詳細の答えの stuck（口が条件と日数で決める）だけを読む。
//   詰まっている：印と理由の 1 行。手で上げた物なら、書ける人に「外す」。詰まっていない：書ける人に「「詰まっています」と上げる」→ 理由の小窓。
//   答えに stuck の鍵が無い（前の形の答え）・完了のチケットには何も出さない。口と読み直しは F6 の use-progress（同じ口 updateTicket・同じ知らせの箱）
import { useState, type ReactNode } from "react";
import { Button, Dialog, TextArea } from "@/components/k";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { progressOf } from "@/features/F6/progress/progress-detail";
import { useProgress } from "@/features/F6/progress/use-progress";
import "./due.css";
import { StuckMark, StuckUpButton } from "./due-mark";
import { stuckOf, stuckText } from "./stuck";

export const STUCK_MAX = 200;

export interface StuckDialogProps {
  open: boolean;
  target?: string | undefined;
  busy?: boolean;
  error?: string | undefined;
  onCancel?: () => void;
  onSubmit?: (reason: string) => void;
}

/** 上げる小窓（何に詰まっているかは必須） */
export function StuckDialog({ open, target, busy = false, error, onCancel, onSubmit }: StuckDialogProps) {
  const [reason, setReason] = useState("");
  const clean = reason.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !busy) onCancel?.();
      }}
      title="「詰まっています」と上げます"
      {...(target ? { target } : {})}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={() => onCancel?.()}>
            やめる
          </Button>
          <Button loading={busy} disabled={clean === ""} onClick={() => onSubmit?.(clean)}>
            上げる
          </Button>
        </>
      }
    >
      <TextArea
        label="何に詰まっているか"
        name="stuck_reason"
        required
        maxLength={STUCK_MAX}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        error={error}
      />
      <p className="k-desc">一覧とこの画面に印が出ます。やり取りにも残ります</p>
    </Dialog>
  );
}

export function StuckSlot({ ticket }: { ticket: SlotTicket }): ReactNode {
  const v = progressOf(ticket.detail);
  const { busy, send } = useProgress(ticket);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const raw = ticket.detail["stuck"];
  if (raw === undefined || v.stageKey === "done") return null;
  const stuck = stuckOf(raw);
  const submit = async (reason: string) => {
    setError(undefined);
    const sent = await send({ stuck_reason: reason });
    if (sent.skipped) return;
    if (sent.ok || sent.close) setOpen(false);
    else setError(sent.details.find((d) => d.field === "stuck_reason")?.message);
  };
  if (stuck)
    return (
      <div className="k-f7-due-stuckup">
        <StuckMark reason={stuckText(stuck)} />
        {stuck.by === "hand" && v.canActual ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void send({ stuck_reason: null })}>
            外す
          </Button>
        ) : null}
      </div>
    );
  if (!v.canActual) return null;
  return (
    <div className="k-f7-due-stuckup">
      <StuckUpButton
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      />
      {open ? (
        <StuckDialog
          open
          target={[v.number, v.title].filter(Boolean).join(" ") || undefined}
          busy={busy}
          error={error}
          onCancel={() => setOpen(false)}
          onSubmit={(reason) => void submit(reason)}
        />
      ) : null}
    </div>
  );
}
