"use client";
// やり取りの書く欄の「担当 ▾」（K-2064）。押すと、右のパネルの「担当者 ▾」と同じ渡す小窓（PassFlow）を開く。
//   押せるのは同じ入口の人（getTicket の handover_kinds・entryOf）だけ。ほかの人は押せない形と訳。AI が動いている・承認待ちの訳は小窓が出す
import { useState } from "react";
import { Button } from "@/components/k";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { AssigneeOff } from "@/features/F6/thread/views";
import { PassFlow } from "./pass-dialog";
import { assigneeIdOf, entryOf, handoverOf } from "./use-handovers";

export function ComposerAssignee({ ticket, meId }: { ticket: SlotTicket; meId: string | null }) {
  const [open, setOpen] = useState(false);
  const holder = assigneeIdOf(ticket.detail);
  const entry = holder !== null && meId !== null ? entryOf(handoverOf(ticket.detail).kinds, holder === meId) : null;
  if (entry !== "pass" && entry !== "distribute") return <AssigneeOff />;
  return (
    <>
      <Button variant="outlined" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        担当 変えない ▾
      </Button>
      <PassFlow ticket={ticket} mode={entry} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
