"use client";
// 台帳 /records（K-2019）の読む口 2 本：台帳の形（K-2018 の listLedgerDefs）を 1 回 → 道の ?ledger=<id>（無ければ最初の台帳）の一覧を 1 回。
//   台帳を替えたら道を ?ledger= に替えて一覧だけ読み直す。道の id が答えに無ければ、最初の台帳に黙って替えずに「見つからない」を出す
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { PAGE_ERROR } from "@/components/k/error-of";
import type { LedgerA, RecordList } from "@/features/V2/records/answer";
import { DEFS_KEY, ONCE, listKey, readList, useLedgerDefsQuery, type LedgerBoard, type Read } from "./read";

export const SCREEN = "records";

export type RecordsState =
  | { kind: "loading" }
  | { kind: "failed"; code: string; reload?: () => void }
  | { kind: "none"; board: LedgerBoard }
  | { kind: "ok"; board: LedgerBoard; ledger: LedgerA; list: RecordList };

export interface RecordsApi {
  state: RecordsState;
  /** 台帳を替える（道を替えて、その台帳の一覧を読む） */
  switchTo: (ledgerId: string) => void;
  /** いまの台帳の一覧を読み直す。読めた一覧を返す */
  reloadList: () => Promise<RecordList | undefined>;
  /** いまの台帳の一覧を、読み直さずに手元で替える */
  patchList: (fn: (old: RecordList) => RecordList) => void;
}

export function useRecords(): RecordsApi {
  const want = useSearchParams().get("ledger");
  const router = useRouter();
  const qc = useQueryClient();
  const defsQ = useLedgerDefsQuery(SCREEN);
  const board = defsQ.data?.kind === "ok" ? defsQ.data.data : undefined;
  const ledger = board ? (want ? board.defs.find((d) => d.id === want) : board.defs[0]) : undefined;
  const ledgerId = ledger?.id ?? "";
  const listQ = useQuery({
    queryKey: listKey(ledgerId),
    queryFn: () => readList(ledgerId, SCREEN),
    enabled: ledgerId !== "",
    ...ONCE,
  });
  const { refetch: refetchDefs } = defsQ;
  const { refetch: refetchList } = listQ;
  // 一覧が答えた件数を、台帳の答えにも写す（取り込んだ後に「台帳の形」のタブの「○ 件あります」が古い数を出さない）。
  //   全部の件を見られる人だけ：担当の分だけを見る人の件数で上書きしない
  const listMeta = listQ.data?.kind === "ok" ? listQ.data.data.meta : undefined;
  useEffect(() => {
    if (!listMeta?.wide) return;
    const countOf = (d: LedgerA): number => listMeta.ledger_counts[d.id] ?? d.count;
    qc.setQueryData<Read<LedgerBoard>>(DEFS_KEY, (old) => {
      if (old?.kind !== "ok" || old.data.defs.every((d) => countOf(d) === d.count)) return old;
      return { kind: "ok", data: { ...old.data, defs: old.data.defs.map((d) => ({ ...d, count: countOf(d) })) } };
    });
  }, [qc, listMeta]);

  const switchTo = useCallback(
    (id: string): void => {
      qc.removeQueries({ queryKey: listKey(id) });
      router.replace(`/records?ledger=${id}` as Route);
    },
    [qc, router],
  );
  const reloadList = useCallback(async (): Promise<RecordList | undefined> => {
    const r = await refetchList();
    return r.data?.kind === "ok" ? r.data.data : undefined;
  }, [refetchList]);
  const patchList = useCallback(
    (fn: (old: RecordList) => RecordList): void => {
      qc.setQueryData<Read<RecordList>>(listKey(ledgerId), (old) =>
        old?.kind === "ok" ? { kind: "ok", data: fn(old.data) } : old,
      );
    },
    [qc, ledgerId],
  );

  const state = ((): RecordsState => {
    if (defsQ.isPending || !defsQ.data) return { kind: "loading" };
    if (defsQ.data.kind === "failed")
      return { kind: "failed", code: defsQ.data.code, reload: () => void refetchDefs() };
    const b = defsQ.data.data;
    if (b.defs.length === 0) return { kind: "none", board: b };
    if (!ledger) return { kind: "failed", code: PAGE_ERROR.notFound };
    if (listQ.isPending || !listQ.data) return { kind: "loading" };
    if (listQ.data.kind === "failed")
      return { kind: "failed", code: listQ.data.code, reload: () => void refetchList() };
    return { kind: "ok", board: b, ledger, list: listQ.data.data };
  })();
  return { state, switchTo, reloadList, patchList };
}
