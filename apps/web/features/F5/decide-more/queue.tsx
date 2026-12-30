"use client";
// 承認待ちの表とスマホのカードに「上位の承認」「判断を仰がれた」の行を並べる形（K-2070 の下絵。本体の queue-table.tsx にはまだつながない）。
//   枠・行・札・カードは今の承認待ちと同じクラスと部品（approve.css・TicketCells・QueueCardMobile）。D-128.36：行の右端でその場で決める
import { Fragment, type ReactNode } from "react";
import { Button, Empty } from "@/components/k";
import { TicketCells } from "@/features/F5/approve-complete/ticket-cells";
import { TicketLink } from "@/features/F5/approve-complete/ticket-link";
import { QueueCardMobile } from "@/features/F8/handover/views";
import { FILTERS, labelOf, type DecideFilter, type DecideRow } from "./model";
import "@/features/F5/approve-complete/approve.css";
import "@/features/F5/more/more.css";
import "@/features/F8/handover/handover.css";

const HEADERS = ["決めること", "種別", "番号", "題名", "誰から", "確認", "期限"] as const;
const GAP = "　";
const NOTE = "— は 1 件ずつ決めるもの。取り消せないものは、中身を見てから決めます";
const hrefOf = (r: DecideRow): string => `/tickets/${r.id}`;

export interface DecideActs {
  /** 答えを待っている行の id（その間はどの行も押せない） */
  busy: string | null;
  onApprove: (r: DecideRow) => void;
  onReturn: (r: DecideRow) => void;
  onAnswer: (r: DecideRow) => void;
}

export interface DecideQueueProps {
  /** 絞る前の全部の行（札の数はここから数える） */
  rows: readonly DecideRow[];
  filter: DecideFilter;
  onFilter: (f: DecideFilter) => void;
  acts: DecideActs;
}

function Chips({ rows, filter, onFilter, className }: Omit<DecideQueueProps, "acts"> & { className: string }) {
  return (
    <div className={className} role="group" aria-label="絞り込み">
      {FILTERS.map((f) => (
        <button
          key={f.key}
          type="button"
          className="k-ap-chip"
          aria-pressed={filter === f.key}
          onClick={() => onFilter(f.key)}
        >
          {f.label}{" "}
          <span className="k-more-count">
            {f.key === "all" ? rows.length : rows.filter((r) => r.kind === f.key).length}
          </span>
        </button>
      ))}
    </div>
  );
}

function RowActs({ r, acts, size }: { r: DecideRow; acts: DecideActs; size: "sm" | "md" }) {
  const locked = acts.busy !== null;
  if (r.kind === "asked")
    return (
      <Button size={size} disabled={locked} onClick={() => acts.onAnswer(r)}>
        答える
      </Button>
    );
  return (
    <>
      <Button size={size} variant="outlined" disabled={locked} onClick={() => acts.onReturn(r)}>
        差し戻す
      </Button>
      {r.inline ? (
        <Button size={size} loading={acts.busy === r.id} disabled={locked} onClick={() => acts.onApprove(r)}>
          認める
        </Button>
      ) : (
        <TicketLink className="k-btn" data-variant="primary" data-size={size} href={hrefOf(r)}>
          中身を見る
        </TicketLink>
      )}
    </>
  );
}

function TableRow({ r, acts }: { r: DecideRow; acts: DecideActs }) {
  return (
    <tr>
      <td>
        <span className="k-ap-dash" title="1 件ずつ決める">
          —
        </span>
      </td>
      <td>
        <span className="k-ap-kind">{labelOf(r.kind)}</span>
      </td>
      <td />
      <TicketCells href={hrefOf(r)} approvalId={r.id} number={r.number} title={r.title}>
        <span className="k-ap-sub">{r.sub}</span>
      </TicketCells>
      <td>
        <span className="k-ap-from">
          <span className="k-ap-avatar" aria-hidden="true">
            {r.fromAi ? "AI" : r.from.slice(0, 1)}
          </span>
          {r.from}
        </span>
      </td>
      <td className="k-ap-check">{r.check ?? "—"}</td>
      <td>{r.due}</td>
      <td className="k-ap-end">
        <span className="k-ap-acts">
          <RowActs r={r} acts={acts} size="sm" />
        </span>
      </td>
    </tr>
  );
}

function DecideTable({ rows, acts }: { rows: readonly DecideRow[]; acts: DecideActs }) {
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <div className="k-ap-scroll">
      <table className="k-ap-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">まとめて選ぶ</span>
            </th>
            {HEADERS.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
            <th scope="col" className="k-ap-end">
              その場で決める
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const rs = rows.filter((r) => r.group === g);
            return (
              <Fragment key={g}>
                <tr className="k-ap-group">
                  <td colSpan={9}>
                    <span>{g}</span>
                    {GAP}
                    <span>{rs.length} 件</span>
                  </td>
                </tr>
                {rs.map((r) => (
                  <TableRow key={r.id} r={r} acts={acts} />
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const cardOf = (r: DecideRow) => ({
  id: r.id,
  number: r.number,
  meta: `${labelOf(r.kind)} ・ ${r.from}から`,
  title: r.title,
  sub: r.sub,
  note: `期限 ${r.due}`,
  acts: ["", ""] as const,
});

/** 承認待ちの一覧（768 以上は表・767 以下は 1 件 1 枚のカード） */
export function DecideQueue({ rows, filter, onFilter, acts }: DecideQueueProps) {
  const shown = filter === "all" ? rows : rows.filter((r) => r.kind === filter);
  const empty: ReactNode =
    shown.length > 0 ? null : (
      <Empty
        icon="✓"
        title={rows.length === 0 ? "いま決めるものはありません" : `「${labelOf(filter)}」で決めるものはありません`}
        {...(rows.length === 0
          ? {}
          : {
              action: (
                <Button variant="outlined" onClick={() => onFilter("all")}>
                  すべてに戻す
                </Button>
              ),
            })}
      >
        {rows.length === 0 ? "決めるものが届くと、ここに並びます" : "ほかの札には、決めるものが残っています"}
      </Empty>
    );
  const chips = { rows, filter, onFilter };
  return (
    <>
      <section className="k-ap-card k-hnd-q-table" aria-label="承認待ちの一覧">
        <div className="k-ap-tools">
          <Chips {...chips} className="k-ap-chips" />
        </div>
        {empty ? <div className="k-ap-none">{empty}</div> : <DecideTable rows={shown} acts={acts} />}
        {empty ? null : <p className="k-ap-note">{NOTE}</p>}
      </section>
      <section className="k-hnd-mq" aria-label="承認待ちの一覧（スマホ）">
        <Chips {...chips} className="k-hnd-mchips" />
        {empty ?? (
          <ul className="k-hnd-mcards">
            {shown.map((r) => (
              <QueueCardMobile
                key={r.id}
                card={cardOf(r)}
                href={hrefOf(r)}
                acts={<RowActs r={r} acts={acts} size="md" />}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
