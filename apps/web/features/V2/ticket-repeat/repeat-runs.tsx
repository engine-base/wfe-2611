"use client";
// チケットのくり返しの右の区画（K-2022）：「これまで動いた回」と、動いた回のチケットの「この回の結果」。入力は props だけ。
//   器は下絵と同じ（detail.tsx の PanelSec・features/V2/parts の List・Item・Note）
import { Bot } from "lucide-react";
import { Prose, TextLink } from "@/components/k";
import { Item, List, Note } from "@/features/V2/parts";
import { runText, type TicketRepeatApi } from "./api-shape";
import { PanelSec } from "./detail";
import { slotText } from "./repeat-rows";

export function RepeatRuns({ r }: { r: TicketRepeatApi }) {
  const origin = r.origin;
  if (origin)
    return (
      <PanelSec title="この回の結果">
        <List label="この回の結果">
          <Item
            lead={<Bot size={16} aria-hidden="true" />}
            title={slotText(origin.slot_at)}
            {...(origin.result ? { note: origin.result } : {})}
          />
        </List>
        {origin.report ? <Prose>{origin.report}</Prose> : null}
      </PanelSec>
    );
  return (
    <PanelSec title="これまで動いた回">
      {r.runs.length === 0 ? (
        <Note>まだ動いた回はありません。</Note>
      ) : (
        <List label="これまで動いた回">
          {r.runs.map((run) => (
            <Item
              key={run.id}
              lead={<Bot size={16} aria-hidden="true" />}
              title={slotText(run.slot_at)}
              note={runText(run)}
              {...(run.run_ticket
                ? { side: <TextLink href={`/tickets/${run.run_ticket.id}`}>{run.run_ticket.number}</TextLink> }
                : {})}
            />
          ))}
        </List>
      )}
    </PanelSec>
  );
}
