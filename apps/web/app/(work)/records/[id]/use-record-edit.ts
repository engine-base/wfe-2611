"use client";
// 台帳の 1 件の「直接編集」の小窓（K-2064・口 updateLedgerRecord）。変えた欄だけを、開いた時の版と一緒に送る（1 つも変えていなければ送らずに閉じる）。
//   200 → 閉じて中身を替える／409（ほかの人が先に変えた）→ 閉じて知らせ、読み直した形を出す／404 → 見つからない形／ほか → 小窓の中に文（入れた物は残す）
import { useState } from "react";
import { notify } from "@/components/k";
import type { DetailA, LedgerA } from "@/features/V2/records/answer";
import type { RecordFormProps } from "@/features/V2/records/record-form";
import {
  errorsFromApi,
  formSpecOf,
  initValues,
  updateBody,
  type FormErrors,
  type FormValues,
} from "@/features/V2/records/record-form-shape";
import type { RecordApi } from "./use-record";

type Dialog = Omit<RecordFormProps, "people">;

export function useRecordEdit(o: { api: RecordApi; detail: DetailA; ledger: LedgerA }): {
  open: () => void;
  isOpen: boolean;
  dialog: Dialog | undefined;
} {
  const { api, detail, ledger } = o;
  /** 開いた時の 1 件（版と今の値はこれを使う） */
  const [base, setBase] = useState<DetailA | null>(null);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [apiErrors, setApiErrors] = useState<FormErrors>({});
  const spec = formSpecOf(ledger);

  const close = (): void => {
    setBase(null);
    setNotice(undefined);
    setApiErrors({});
  };
  const send = async (from: DetailA, v: FormValues): Promise<void> => {
    const body = updateBody(from.version, spec, initValues(spec, from), v);
    if (!body) return close();
    setNotice(undefined);
    setApiErrors({});
    const sent = await api.update(body);
    if (!sent) return;
    if (sent.kind === "refused") {
      const errors = errorsFromApi(spec, sent.fields, sent.text);
      setApiErrors(errors);
      if (Object.keys(errors).length === 0) setNotice(sent.text);
      return;
    }
    close();
    if (sent.kind === "stale") return void notify(sent.text, { type: "error" });
    if (sent.kind === "ok") notify("中身を直しました");
  };

  return {
    open: () => setBase(detail),
    isOpen: base !== null,
    dialog: base
      ? {
          title: "直接編集",
          submitLabel: "保存する",
          edit: true,
          spec,
          init: initValues(spec, base),
          owner: base.owner,
          busy: api.busy,
          notice,
          apiErrors,
          onDone: (v) => void send(base, v),
          onClose: close,
        }
      : undefined,
  };
}
