"use client";
// 「ひな形にする」の確かめの小窓（K-2064・D-128.83）。今あるひな形が置き換わるので、押してすぐには書かない。
//   書く口は種別の設定と同じ updateTicketKind（useSaveKind：通ったら作る面・一覧の帯の種別の覚えも読み直す）。断りの文は正本から引く
import { useState } from "react";
import { Confirm, useNotify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf, errorText } from "@/components/k/error-of";
import { useSaveKind } from "@/features/F9/settings/use-kinds";
import type { TemplateSource } from "./template";

export function TemplateDialog({
  source,
  open,
  onOpenChange,
}: {
  source: TemplateSource;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const save = useSaveKind();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (o: boolean) => {
    if (!o) setError(null);
    onOpenChange(o);
  };
  const run = async () => {
    setBusy(true);
    setError(null);
    const r = await save(source.kindId, { body_template: source.doc });
    setBusy(false);
    if (!r.ok) return setError(errorText(r.err ? errorCodeOf(r.err) : PAGE_ERROR.offline).entry.message);
    notify(`「${source.kindName}」のひな形にしました`);
    change(false);
  };
  return (
    <Confirm
      open={open}
      onOpenChange={change}
      title={`この本文を「${source.kindName}」のひな形にしますか`}
      description={`次に「${source.kindName}」のチケットを作るとき、この本文の形が最初から入ります。今あるひな形は置き換わります。作ってあるチケットは変わりません`}
      confirmLabel="ひな形にする"
      tone="primary"
      busy={busy}
      onConfirm={() => void run()}
    >
      {error ? (
        <p role="alert" className="k-err">
          {error}
        </p>
      ) : null}
    </Confirm>
  );
}
