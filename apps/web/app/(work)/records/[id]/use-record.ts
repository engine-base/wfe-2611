"use client";
// 台帳の 1 件 /records/:id（K-2019）の読む口 3 本（1 件 → その台帳の一覧と台帳の形を 1 回ずつ）と、「次の段階へ」・「直接編集」（K-2064）の口。
//   動かした答え（data）で 1 件を替え、左の一覧はその行だけ手元で替える（読み直さない）。409 の時だけ 1 件を読み直す
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { isDetail, type DetailA, type LedgerA, type RecordList } from "@/features/V2/records/answer";
import { call } from "@/lib/api/call";
import { ONCE, listKey, readList, readRecord, recordKey, refusalText, downText, useLedgerDefsQuery } from "../read";
import type { LedgerBoard, Read } from "../read";

export const SCREEN = "record-detail";
/** 小窓を閉じて読み直す断り（先にほかの人が変えた・もうその段階） */
const STALE: readonly string[] = ["E-REC-020", "E-REC-021"];

export type RecordState =
  | { kind: "loading" }
  | { kind: "failed"; code: string; reload?: () => void }
  | { kind: "ok"; detail: DetailA; list: RecordList; board: LedgerBoard; ledger: LedgerA };

export interface MoveBody {
  version: number;
  stage_id: string;
  occurred_on?: string;
  amount?: number;
  dispatch_ids: string[];
}
/** 書く口の結果：通った（配ったチケットの数）／閉じて知らせる／見つからない／小窓の中に出す文 */
export type MoveSent =
  | { kind: "ok"; dispatched: number }
  | { kind: "stale"; text: string }
  | { kind: "gone" }
  | { kind: "refused"; text: string };
/** 「直接編集」の結果：断りには欄ごとの文も付く */
export type UpdateSent =
  | { kind: "ok" }
  | Extract<MoveSent, { kind: "stale" | "gone" }>
  | { kind: "refused"; text: string; fields: Readonly<Record<string, string>> };

export interface RecordApi {
  state: RecordState;
  busy: boolean;
  /** 段階を動かす。始まらなかった（前の答えを待っている）なら null */
  move: (body: MoveBody) => Promise<MoveSent | null>;
  /** 変えた欄だけを直す（体は版つき）。始まらなかったなら null */
  update: (body: Readonly<Record<string, unknown>>) => Promise<UpdateSent | null>;
  /** 口の答えの 1 件で中身を替える（付ける・外すの答え） */
  put: (next: DetailA) => void;
  reloadRecord: () => Promise<void>;
  reloadDefs: () => Promise<void>;
}

export function useRecord(id: string): RecordApi {
  const qc = useQueryClient();
  const oneQ = useQuery({ queryKey: recordKey(id), queryFn: () => readRecord(id, SCREEN), ...ONCE });
  const ledgerId = oneQ.data?.kind === "ok" ? oneQ.data.data.ledger_id : "";
  const on = ledgerId !== "";
  const listQ = useQuery({
    queryKey: listKey(ledgerId),
    queryFn: () => readList(ledgerId, SCREEN),
    enabled: on,
    ...ONCE,
  });
  const defsQ = useLedgerDefsQuery(SCREEN, on);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const { refetch: refetchOne } = oneQ;
  const { refetch: refetchList } = listQ;
  const { refetch: refetchDefs } = defsQ;

  const put = useCallback(
    (next: DetailA): void => {
      qc.setQueryData(recordKey(id), { kind: "ok", data: next } satisfies Read<DetailA>);
      qc.setQueryData<Read<RecordList>>(listKey(next.ledger_id), (old) =>
        old?.kind === "ok"
          ? {
              kind: "ok",
              data: { ...old.data, rows: old.data.rows.map((r) => (r.id === next.id ? { ...r, ...next } : r)) },
            }
          : old,
      );
    },
    [qc, id],
  );

  const move = useCallback(
    async (body: MoveBody): Promise<MoveSent | null> => {
      if (locked.current) return null;
      locked.current = true;
      setBusy(true);
      try {
        const r = await call("moveLedgerRecordStage", { params: { id }, body: body as never, screenId: SCREEN });
        if (!r.ok) {
          if (STALE.includes(r.code)) {
            await refetchOne();
            return { kind: "stale", text: refusalText(r) };
          }
          if (r.status === 404) {
            qc.setQueryData(recordKey(id), { kind: "failed", code: errorCodeOf(r) } satisfies Read<DetailA>);
            return { kind: "gone" };
          }
          return { kind: "refused", text: refusalText(r) };
        }
        const next: unknown = r.data;
        if (!isDetail(next)) return { kind: "refused", text: downText() };
        put(next);
        const made: unknown = r.meta["dispatched"];
        return { kind: "ok", dispatched: Array.isArray(made) ? made.length : 0 };
      } catch {
        return { kind: "refused", text: downText() }; // 網が切れた
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [id, put, qc, refetchOne],
  );

  const update = useCallback(
    async (body: Readonly<Record<string, unknown>>): Promise<UpdateSent | null> => {
      if (locked.current) return null;
      locked.current = true;
      setBusy(true);
      try {
        const r = await call("updateLedgerRecord", { params: { id }, body: body as never, screenId: SCREEN });
        if (!r.ok) {
          if (STALE.includes(r.code)) {
            await refetchOne();
            return { kind: "stale", text: refusalText(r) };
          }
          if (r.status === 404) {
            qc.setQueryData(recordKey(id), { kind: "failed", code: errorCodeOf(r) } satisfies Read<DetailA>);
            return { kind: "gone" };
          }
          return { kind: "refused", text: refusalText(r), fields: r.fields };
        }
        const next: unknown = r.data;
        if (!isDetail(next)) return { kind: "refused", text: downText(), fields: {} };
        put(next);
        // 一覧の要約（金額の合計など）は口が計算する：次に台帳を開いた時に読み直す（いまは読まない）
        await qc.invalidateQueries({ queryKey: listKey(next.ledger_id), refetchType: "none" });
        return { kind: "ok" };
      } catch {
        return { kind: "refused", text: downText(), fields: {} }; // 網が切れた
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [id, put, qc, refetchOne],
  );

  const state = ((): RecordState => {
    if (oneQ.isPending || !oneQ.data) return { kind: "loading" };
    if (oneQ.data.kind === "failed") {
      const { code } = oneQ.data;
      return code === PAGE_ERROR.notFound
        ? { kind: "failed", code }
        : { kind: "failed", code, reload: () => void refetchOne() };
    }
    if (listQ.isPending || defsQ.isPending || !listQ.data || !defsQ.data) return { kind: "loading" };
    if (listQ.data.kind === "failed")
      return { kind: "failed", code: listQ.data.code, reload: () => void refetchList() };
    if (defsQ.data.kind === "failed")
      return { kind: "failed", code: defsQ.data.code, reload: () => void refetchDefs() };
    const detail = oneQ.data.data;
    const board = defsQ.data.data;
    const ledger = board.defs.find((d) => d.id === detail.ledger_id);
    if (!ledger) return { kind: "failed", code: PAGE_ERROR.notFound };
    return { kind: "ok", detail, list: listQ.data.data, board, ledger };
  })();

  return {
    state,
    busy,
    move,
    update,
    put,
    reloadRecord: async () => void (await refetchOne()),
    reloadDefs: async () => void (await refetchDefs()),
  };
}
