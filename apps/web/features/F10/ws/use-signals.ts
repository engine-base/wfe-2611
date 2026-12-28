"use client";
// 印を出す日数を変える（K-1957）：選んだ 1 つだけを updateWorkspaceSignals に送り、答えの 3 つの値で設定の読みを差し替える（読み直さない）。
//   403 は権限なしの画面へ・ほかの断りと網の切れは区画の赤い箱（値は前のまま）
import { useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k/error-of";
import { call } from "@/lib/api/call";
import { withSignals, type SignalKey, type Signals } from "./settings-shape";
import { SCREEN, usePatchSettings } from "./use-settings";

const DOWN = CATALOG[PAGE_ERROR.down]?.message ?? "";

export function useSignals({ onDenied }: { onDenied: () => void }) {
  const patch = usePatchSettings();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | undefined>();
  const send = async (key: SignalKey, days: number) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      const r = await call("updateWorkspaceSignals", { body: { [key]: days }, screenId: SCREEN });
      if (r.ok) patch((a) => withSignals(a, r.data as unknown as Signals));
      else if (r.kind === "forbidden") onDenied();
      else setNotice(r.status === 503 ? DOWN : (r.message ?? DOWN));
    } catch {
      setNotice(DOWN);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return { busy, notice, pick: (key: SignalKey, days: number) => void send(key, days) };
}
