// 案を差し戻す理由の小窓（配るもの › プラン › 案を決める・K-991）。本番の頁（plan-proposal-screen）と v2 の下絵（features/V2/ops-plans）が同じ物を使う
import type { ReactNode } from "react";
import { Button, Dialog, TextArea } from "@/components/k";

export interface ReturnDialogProps {
  open: boolean;
  reason: string;
  onReason: (v: string) => void;
  /** やめる・×・Esc */
  onClose: () => void;
  onReturn: () => void;
  /** 送っている間（差し戻す を押せない） */
  busy?: boolean | undefined;
}

export function ReturnDialog({ open, reason, onReason, onClose, onReturn, busy }: ReturnDialogProps): ReactNode {
  return (
    <Dialog
      title="差し戻す理由"
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      actions={
        <>
          <Button variant="outlined" onClick={onClose}>
            やめる
          </Button>
          <Button onClick={onReturn} disabled={Boolean(busy) || reason.trim() === ""}>
            差し戻す
          </Button>
        </>
      }
    >
      <TextArea
        label="理由"
        name="return_reason"
        rows={3}
        required
        description="作った人に届き、記録に残る"
        value={reason}
        onChange={(e) => onReason(e.target.value)}
      />
    </Dialog>
  );
}
