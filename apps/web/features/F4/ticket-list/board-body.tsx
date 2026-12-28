"use client";
// 「カンバン」の本文（K-2050・D-207.1）：チケットの画面（/tickets?view=board）の見出しとタブの下に入る入れ物。口の値と押した時の動きを部品に渡す。
//   列は会社の状態の一覧（useStageNames・検索条件の帯と同じ鍵＝口は 1 回）、行は use-board.ts。見た目は features/V2/ticket-board（下見と同じ部品）。
//   帯の欄は URL・言葉はこの見え方の中だけ（カレンダー・ガントと同じ）。カードを押すと、いつものチケットの窓（状態を替えるのもその中）。
//   見えるグループかを確かめている間（waiting）は、口は始めるが答えも失敗も出さず、渡された形だけを描く（K-1672 と同じ）
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Button, ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { jstToday } from "@/features/F7/due/due-dates";
import { ViewEmpty } from "@/features/F7/overview/view-empty";
import { useStageNames } from "@/features/F7/saved/use-list-names";
import { TicketBoard } from "@/features/V2/ticket-board/views";
import { ONCE, SCOPES_KEY, readScopes } from "../create-ticket/ticket-shell";
import type { PeekTarget } from "../ticket-peek/use-peek";
import { BAND_KEYS } from "./band-params";
import { FilterBand, useUrlExtra } from "./filter-band";
import { ListMore } from "./list-more";
import { ListError, ReloadNote } from "./list-wait";
import { useBoard } from "./use-board";

export interface BoardBodyProps {
  scopeId: string | null;
  /** チケットを窓で開く */
  onOpen: (t: PeekTarget) => void;
  /** 窓に開いている番号 */
  openNumber: string | null;
  /** 作る面を開く */
  onCreate: () => void;
  /** 見えるグループかを確かめている間だけ、本体の代わりに描く物 */
  waiting?: ReactNode;
}

export function BoardBody({ scopeId, onOpen, openNumber, onCreate, waiting }: BoardBodyProps) {
  const [band, setBand] = useUrlExtra(BAND_KEYS);
  const [q, setQ] = useState("");
  const { read, reload, more } = useBoard({ scopeId, band, q });
  const stages = useStageNames(true);
  // 書けるグループが在るか（外枠と同じ問い合わせを分け合う）
  const scopes = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes("tickets"), ...ONCE });
  const canCreate = (scopes.data?.writable.length ?? 0) > 0;
  const narrowed = scopeId !== null || Object.keys(band).length > 0 || q.trim() !== "";
  if (waiting) return waiting;

  const content = (): ReactNode => {
    if (read.state === "error")
      return (
        <ListError
          code={read.error.code}
          {...(read.error.waitSec !== null ? { waitSec: read.error.waitSec } : {})}
          onRetry={reload}
        />
      );
    if (stages.state === "error") return <ErrorState code={PAGE_ERROR.loadFailed} acts={[stages.retry]} />;
    if (read.state === "loading" || stages.stages === null) return <Loading />;
    if (read.rows.length === 0 && !narrowed && !read.stale)
      return (
        <ViewEmpty
          view="board"
          {...(canCreate ? { action: <Button onClick={onCreate}>チケットを作る</Button> } : {})}
        />
      );
    return (
      <TicketBoard
        stages={stages.stages}
        rows={read.rows}
        today={jstToday(new Date())}
        hasMore={read.hasMore}
        stale={read.stale}
        openNumber={openNumber}
        onOpen={onOpen}
        notice={read.reloadError ? <ReloadNote error={read.reloadError} onRetry={reload} /> : null}
        more={
          <ListMore
            hasMore={read.hasMore}
            loading={read.loadingMore}
            disabled={read.reloading}
            error={read.moreError}
            onMore={more}
          />
        }
      />
    );
  };
  return (
    <div className="k-list-body k-fixed-scroll" data-panes="all">
      <section className="k-list-main" aria-label="カンバン">
        <FilterBand where="カンバン" extra={band} onExtra={setBand} query={q} onQuery={setQ} />
        {content()}
      </section>
    </div>
  );
}
