// チケットの「カンバン」の見た目（K-2050・D-207.1）。下見（/dev/mock/v2/v2-ticket-board）と本体（features/F4/ticket-list/board-body.tsx）が同じ物を使う。
//   列とカードは共通の部品 Kanban。ここは、続きが在る時の字・0 件の字・「もっと見る」の置き場だけを足す。値は受け取るだけ（口を呼ばない・状態を持たない）
import type { ReactNode } from "react";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { Kanban } from "@/features/V2/kanban";
import { cardOf, lanesOf, type BoardStage } from "./board-data";
import "./ticket-board.css";

export interface TicketBoardProps {
  /** 会社の状態の一覧（列になる） */
  stages: readonly BoardStage[];
  /** 読んだ行（一覧の口の並び） */
  rows: readonly ListItem[];
  /** 今日（YYYY-MM-DD・日本時間） */
  today: string;
  /** まだ読んでいない続きが在る（列の数は読んだ分の数なので、そう分かる字を出す） */
  hasMore: boolean;
  /** 新しい答えを待つ間の、前の並び */
  stale?: boolean;
  /** 窓に開いている番号 */
  openNumber: string | null;
  /** カードを押した時 */
  onOpen: (t: { id: string; number: string; title: string }) => void;
  /** 上に出す知らせ（読み直しの失敗） */
  notice?: ReactNode;
  /** 下の「もっと見る」 */
  more?: ReactNode;
}

export function TicketBoard(p: TicketBoardProps) {
  const open = (id: string): void => {
    const r = p.rows.find((x) => x.id === id);
    if (r) p.onOpen({ id: r.id, number: r.number, title: r.title });
  };
  return (
    <div className="k-v2tb" aria-busy={p.stale || undefined} data-stale={p.stale ? "" : undefined}>
      {p.notice}
      {p.hasMore ? (
        <p className="k-v2tb-note">
          {`読み込んだ ${p.rows.length} 件を並べています。続きは下の「もっと見る」で足せます。`}
        </p>
      ) : null}
      {p.rows.length === 0 ? <p className="k-v2tb-note">条件に合うチケットはありません</p> : null}
      <Kanban
        label="状態ごとのチケット"
        lanes={lanesOf(p.stages, p.rows)}
        cards={p.rows.map((r) => cardOf(r, p.today, p.openNumber))}
        onOpen={open}
      />
      {p.more}
    </div>
  );
}
