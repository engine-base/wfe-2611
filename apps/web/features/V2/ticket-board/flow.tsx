"use client";
// チケットの「カンバン」の下絵の入れ物（K-2050・D-207.1）。本体（/tickets?view=board）と同じ部品に仮の値（sample.ts）を渡すだけ。枠はチケットの画面と同じ（見出し・見え方のタブ・検索条件の帯）
import type { ReactNode } from "react";
import { Button, PAGE_ERROR, notify } from "@/components/k";
import { FilterBand } from "@/features/F4/ticket-list/filter-band";
import { ListMore } from "@/features/F4/ticket-list/list-more";
import { ListError } from "@/features/F4/ticket-list/list-wait";
import type { ListItem, ReadError } from "@/features/F4/ticket-list/use-ticket-list";
import { ViewEmpty } from "@/features/F7/overview/view-empty";
import { TicketsFrame } from "@/features/V2/today/flow";
import { ROWS, STAGES, TODAY } from "./sample";
import { TicketBoard } from "./views";

const said = (title: string): void => void notify(title, { description: "下絵なので、中身は変わりません。" });
const NOOP = (): void => undefined;
const FAILED: ReadError = { code: PAGE_ERROR.loadFailed, waitSec: null };

function Frame({ children }: { children: ReactNode }) {
  return (
    <TicketsFrame view="board" label="カンバン" panes="all">
      <FilterBand where="カンバン" extra={{}} onQuery={NOOP} sampleStages={STAGES} />
      {children}
    </TicketsFrame>
  );
}

export function BoardFlow({
  rows = ROWS,
  openNumber = null,
  hasMore = false,
  failed = false,
}: {
  rows?: readonly ListItem[];
  openNumber?: string | null;
  hasMore?: boolean;
  /** 続きが読めなかった所 */
  failed?: boolean;
}) {
  return (
    <Frame>
      <TicketBoard
        stages={STAGES}
        rows={rows}
        today={TODAY}
        hasMore={hasMore}
        openNumber={openNumber}
        onOpen={(t) => said(`${t.number} のチケットの窓が、ここに重なって開きます`)}
        more={
          <ListMore
            hasMore={hasMore}
            loading={false}
            error={failed ? FAILED : null}
            onMore={() => said("続きのチケットを足します")}
          />
        }
      />
    </Frame>
  );
}

export function EmptyFlow({ canCreate }: { canCreate: boolean }) {
  const create = <Button onClick={() => said("チケットを作る面が開きます")}>チケットを作る</Button>;
  return (
    <Frame>
      <ViewEmpty view="board" {...(canCreate ? { action: create } : {})} />
    </Frame>
  );
}

export function FailedFlow() {
  return (
    <Frame>
      <ListError code={FAILED.code} onRetry={() => said("もう一度読みます")} />
    </Frame>
  );
}
