// 承認待ちの表の 2 つのセル（番号・題名）：成果物の行（queue-table）と渡された行（F8/handover）で同じ物。押すと頁を読み直さずにチケットへ移る（K-2046）
import type { ReactNode } from "react";
import { TicketLink } from "./ticket-link";

export interface TicketCellsProps {
  href: string;
  approvalId: string;
  number: ReactNode;
  title: ReactNode;
  /** 題名の下に足す物（注・誤りの字） */
  children?: ReactNode;
}

export function TicketCells({ href, approvalId, number, title, children }: TicketCellsProps) {
  return (
    <>
      <td>
        <TicketLink className="k-link k-ap-num" href={href} approvalId={approvalId}>
          {number}
        </TicketLink>
      </td>
      <td className="k-ap-title">
        <TicketLink href={href} approvalId={approvalId}>
          {title}
        </TicketLink>
        {children}
      </td>
    </>
  );
}
