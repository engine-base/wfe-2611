"use client";
// 上位の承認（K-2070 の下絵・D-128.87）：担当者が承認した後に、上位の人が認める・差し戻す。本体にはまだつながない。
//   帯は今の承認の帯と同じ部品（Band）。1 問だけ聞く：「これを認めるか」。上に回った理由と担当者の承認は帯の中の 2 行
import { useEffect, useState, type ReactNode } from "react";
import { Band, BandCaution, BandLine, Button, Confirm, Dialog, TextArea } from "@/components/k";
import type { UpperCase } from "./model";
import "@/features/F5/more/more.css";

/** mine＝自分が決める／others＝上位の人を待っている（担当者など）／approved・returned＝決まった後 */
export type UpperView = "mine" | "others" | "approved" | "returned";

interface UpperBandProps {
  c: UpperCase;
  view: UpperView;
  /** 差し戻した理由（returned） */
  reason?: string;
  onApprove?: () => void;
  onReturn?: () => void;
  /** 決まった後の行き先のボタンなど */
  after?: ReactNode;
}

export function UpperBand({ c, view, reason = "", onApprove, onReturn, after }: UpperBandProps) {
  const why = (
    <>
      <BandLine>上に回った理由：{c.why}</BandLine>
      <BandLine>
        担当者の承認：{c.assignee} ・ {c.okAt}
      </BandLine>
    </>
  );
  if (view === "mine")
    return (
      <Band
        tone="approval"
        title="上位の承認を待っています。認めますか"
        sub={c.effect}
        acts={
          <>
            <Button onClick={onApprove}>認める</Button>
            <Button variant="outlined" onClick={onReturn}>
              差し戻す
            </Button>
          </>
        }
      >
        {why}
        {c.irreversible ? <BandCaution>取り消せません</BandCaution> : null}
      </Band>
    );
  if (view === "others")
    return (
      <Band tone="wait" title={`${c.upper}さんの承認を待っています`} sub="認められると、続きが自動で始まります">
        {why}
      </Band>
    );
  if (view === "approved")
    return (
      <Band tone="ok" title={`${c.upper}が認めました`} sub={c.effect} {...(after ? { acts: after } : {})}>
        {why}
      </Band>
    );
  return (
    <Band
      tone="plain"
      title={`${c.upper}が差し戻しました。担当者の${c.assignee}さんに戻りました`}
      sub={`理由：${reason}`}
      {...(after ? { acts: after } : {})}
    />
  );
}

interface DecideDialogProps {
  c: UpperCase;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 認める確かめ */
export function UpperConfirm({
  c,
  open,
  busy,
  onOpenChange,
  onConfirm,
}: DecideDialogProps & { onConfirm: () => void }) {
  return (
    <Confirm
      open={open}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      busy={busy}
      tone="primary"
      title="認めます"
      confirmLabel="認める"
      description={`${c.number} ${c.title}。${c.effect}`}
      {...(c.irreversible ? { caution: ["取り消せません"] } : {})}
    >
      <i className="k-more-sheetmark" hidden aria-hidden="true" />
    </Confirm>
  );
}

/** 差し戻す小窓（理由は必須） */
export function UpperReturn({
  c,
  open,
  busy,
  onOpenChange,
  onSend,
}: DecideDialogProps & { onSend: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setReason("");
    setError(null);
  }, [open]);
  const send = () => {
    if (!reason.normalize("NFKC").trim()) return setError("差し戻す理由を書いてください");
    onSend(reason.trim());
  };
  return (
    <Dialog
      title="差し戻す"
      target={`${c.number} ${c.title}`}
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={() => onOpenChange(false)}>
            やめる
          </Button>
          <Button loading={busy} onClick={send}>
            差し戻す
          </Button>
        </>
      }
    >
      <i className="k-more-sheetmark" hidden aria-hidden="true" />
      <TextArea
        label="差し戻す理由"
        name="reason"
        required
        rows={3}
        value={reason}
        error={error}
        errorAlert
        description={`担当者の${c.assignee}さんに戻り、理由が伝わります`}
        onChange={(e) => {
          setReason(e.target.value);
          setError(null);
        }}
      />
    </Dialog>
  );
}
