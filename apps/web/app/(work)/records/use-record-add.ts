"use client";
// 「〈台帳の名前〉を足す」の小窓（K-2064・口 createLedgerRecord）。答えが来たら閉じて知らせ、一覧を読み直す（要約と件数は口が計算する）。
//   断りは小窓の中（欄に結べる物は欄の下）に出し、入れた物は残す。網が切れて押し直した時は同じ冪等キーで送る（2 件にしない）
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import { isDetail, type LedgerA } from "@/features/V2/records/answer";
import type { RecordFormProps } from "@/features/V2/records/record-form";
import {
  createBody,
  errorsFromApi,
  formSpecOf,
  initValues,
  type FormErrors,
  type FormValues,
} from "@/features/V2/records/record-form-shape";
import { call } from "@/lib/api/call";
import { downText, refusalText } from "./read";

const SCREEN = "records";
type Dialog = Omit<RecordFormProps, "people">;

export function useRecordAdd(o: { ledger: LedgerA; onAdded: () => Promise<unknown> }): {
  open: () => void;
  isOpen: boolean;
  dialog: Dialog | undefined;
} {
  const { ledger, onAdded } = o;
  const [isOpen, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [apiErrors, setApiErrors] = useState<FormErrors>({});
  const locked = useRef(false);
  /** 前に送った体と、その冪等キー（同じ体の押し直しだけが同じ鍵を使う） */
  const sent = useRef<{ text: string; key: string } | null>(null);
  const spec = formSpecOf(ledger);

  const clear = (): void => {
    setNotice(undefined);
    setApiErrors({});
  };
  const close = (): void => {
    setOpen(false);
    clear();
    sent.current = null;
  };
  const send = async (v: FormValues): Promise<void> => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    clear();
    const body = createBody(ledger.id, spec, v);
    const text = JSON.stringify(body);
    const key = sent.current?.text === text ? sent.current.key : crypto.randomUUID();
    sent.current = { text, key };
    try {
      const r = await call("createLedgerRecord", { body: body as never, idempotencyKey: key, screenId: SCREEN });
      if (!r.ok) {
        const words = refusalText(r);
        const errors = errorsFromApi(spec, r.fields, words);
        setApiErrors(errors);
        if (Object.keys(errors).length === 0) setNotice(words);
        return;
      }
      if (!isDetail(r.data)) return setNotice(downText());
      close();
      notify(`${ledger.name}を足しました`);
      await onAdded();
    } catch {
      setNotice(downText()); // 網が切れた
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return {
    open: () => setOpen(true),
    isOpen,
    dialog: isOpen
      ? {
          title: `${ledger.name}を足す`,
          spec,
          init: initValues(spec),
          busy,
          notice,
          apiErrors,
          ...(ledger.can_edit ? { stagesHref: `/settings/ledgers?ledger=${ledger.id}` } : {}),
          onDone: (v) => void send(v),
          onClose: close,
        }
      : undefined,
  };
}
