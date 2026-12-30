"use client";
// 右の列「自分が担当・承認するものの動き」（K-2069・D-220.4）。表示設定の「右に出すもの」で選んだ人だけに出て、出ている間だけ一覧の口を 1 回読む。
//   動き＝自分に関わるもの（担当・承認・渡されたもの）のうち、最近変わった順の 5 件：番号・変わった日・今の状態・題名（題名は詳細へのリンク）。
//   見える範囲は一覧の口が決める（ここで絞らない）。読む前は何も出さず、読めなければ正本の文を出す
import { useQuery } from "@tanstack/react-query";
import { AppLink } from "@/components/k/app-link";
import { PAGE_ERROR, errorText } from "@/components/k/error-of";
import { mmdd } from "@/features/F4/ticket-list/list-table";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { call } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";

const MOVES = 5;
export const MOVES_KEY = ["f7-mine-moves"] as const;

async function readMoves(): Promise<ListItem[]> {
  const r = await call("listTickets", {
    query: { view: "mine", sort: "updated_at", limit: MOVES },
    screenId: "tickets",
  });
  if (!r.ok) throw new Error(r.code);
  return Array.isArray(r.data) ? (r.data as unknown as ListItem[]) : [];
}

export function MineMoves() {
  const moves = useQuery({ queryKey: MOVES_KEY, queryFn: readMoves, ...ONCE, staleTime: 0 });
  if (moves.isPending) return null;
  if (moves.isError) return <p className="k-list-box-row">{errorText(PAGE_ERROR.loadFailed).title}</p>;
  if (moves.data.length === 0) return <p className="k-list-box-row k-list-dim">まだ動きはありません</p>;
  return (
    <>
      {moves.data.map((t) => (
        <div key={t.id} className="k-list-box-row">
          <div className="k-list-dim">{[t.number, mmdd(t.updated_at), t.stage?.name].filter(Boolean).join(" ・ ")}</div>
          <AppLink className="k-list-link k-list-box-link" href={`/tickets/${encodeURIComponent(t.id)}`}>
            {t.title}
          </AppLink>
        </div>
      ))}
    </>
  );
}
