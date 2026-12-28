"use client";
// 台帳 /records（K-2019）の「止まっている」に出す自分のAI の案：頼む口（requestLedgerAdvice）と片付ける口（resolveLedgerAdvice）。
//   頼むのは、広く見える人が札「止まっている」を選び、止まっている件が在り、案がまだ無く、AI が止まっていない時に、同じ台帳で 1 回だけ。
//   頼んだ後（201 か 409 E-REC-031）は一覧を 5 秒おきに読み直し、案が入るか・頼みが消えるか・12 回で止める。ほかの断りでは何も出さない
import { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "@/components/k";
import type { RecordList } from "@/features/V2/records/answer";
import type { RecordsFilter } from "@/features/V2/records/views";
import { call } from "@/lib/api/call";
import { downText, refusalText } from "./read";

const SCREEN = "records";
const POLL_MS = 5000;
const POLL_MAX = 12;
/** 自分のAI がいま作っている（頼みは在る） */
const BUSY = "E-REC-031";
/** その案はもう無い（ほかの人が先に片付けた） */
const GONE = "E-REC-034";

export interface AdviceApi {
  busy: boolean;
  onFilter: (f: RecordsFilter) => void;
  onDeal: () => void;
  onSelf: () => void;
}

export function useAdvice(o: {
  ledgerId: string;
  list: RecordList;
  ai: string;
  aiStopped: boolean;
  reloadList: () => Promise<RecordList | undefined>;
  patchList: (fn: (old: RecordList) => RecordList) => void;
}): AdviceApi {
  const { ledgerId, list, ai, aiStopped, reloadList, patchList } = o;
  const [filter, setFilter] = useState<RecordsFilter>("all");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  /** 案を頼んだ・案が出た台帳（同じ台帳を開いている間に 2 回頼まない） */
  const asked = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reload = useRef(reloadList);
  reload.current = reloadList;

  const stop = useCallback((): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  useEffect(() => stop, [stop, ledgerId]);

  const advice = list.meta.advice;
  const wanted =
    list.meta.wide &&
    !list.meta.shared &&
    filter === "stuck" &&
    !aiStopped &&
    advice === null &&
    list.meta.advice_state === "none" &&
    list.rows.some((r) => r.stuck_days !== null);

  useEffect(() => {
    if (advice) asked.current.add(ledgerId);
  }, [advice, ledgerId]);

  useEffect(() => {
    if (!wanted || asked.current.has(ledgerId)) return;
    asked.current.add(ledgerId);
    const poll = (n: number): void => {
      timer.current = setTimeout(() => {
        void reload.current().then((next) => {
          if (!next || next.meta.advice || next.meta.advice_state === "none" || n >= POLL_MAX) return;
          poll(n + 1);
        });
      }, POLL_MS);
    };
    void call("requestLedgerAdvice", { body: { ledger_id: ledgerId } as never, screenId: SCREEN })
      .catch(() => null)
      .then((r) => {
        if (r && (r.ok || r.code === BUSY)) poll(1);
      });
  }, [wanted, ledgerId]);

  const resolve = useCallback(
    (action: "deal" | "self", done: string): void => {
      if (!advice || locked.current) return;
      locked.current = true;
      setBusy(true);
      void call("resolveLedgerAdvice", { params: { id: advice.id }, body: { action } as never, screenId: SCREEN })
        .catch(() => null)
        .then(async (r) => {
          if (r?.ok) {
            patchList((old) => ({ ...old, meta: { ...old.meta, advice: null, advice_state: "none" } }));
            notify(done);
          } else {
            notify(r ? refusalText(r) : downText(), { type: "error" });
            if (r?.code === GONE) await reload.current();
          }
        })
        .finally(() => {
          locked.current = false;
          setBusy(false);
        });
    },
    [advice, patchList],
  );

  return {
    busy,
    onFilter: setFilter,
    onDeal: () => resolve("deal", `${ai}の案のとおりに配りました`),
    onSelf: () => resolve("self", "あなたのタスクに入れました"),
  };
}
