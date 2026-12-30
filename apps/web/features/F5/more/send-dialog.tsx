"use client";
// 書いて送る小窓の外枠：足は［やめる］と送るボタン。答えを待つ間は閉じない・［やめる］も押せない・送るボタンは処理中
import { Button, Dialog, type DialogProps } from "@/components/k";

interface SendDialogProps extends Pick<DialogProps, "title" | "target" | "description" | "children"> {
  open: boolean;
  busy: boolean;
  /** 送るボタンの字 */
  sendLabel: string;
  onOpenChange: (open: boolean) => void;
  onSend: () => void;
}

export function SendDialog({ busy, sendLabel, onOpenChange, onSend, ...dialog }: SendDialogProps) {
  return (
    <Dialog
      {...dialog}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={() => onOpenChange(false)}>
            やめる
          </Button>
          <Button loading={busy} onClick={onSend}>
            {sendLabel}
          </Button>
        </>
      }
    />
  );
}
