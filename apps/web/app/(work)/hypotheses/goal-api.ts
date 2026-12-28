"use client";
// 仮説と施策・自分の目標・ふりかえり（K-2054）の 3 画面が共に使う、口の呼び方。
//   読む：開いた時に 1 回（retry しない・窓に戻っても読み直さない）。書く：答えを待つ間は次を送らない。断りの文は正本（CATALOG）の 1 件。
//   自分のAI の答えを待つ間だけ、5 秒おきに 12 回まで読み直す
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { aiStoppedOf } from "@/features/V2/company-model/model-shape";
import type { FormError } from "@/features/V2/hypotheses/form-kit";
import { failed, type Read } from "@/features/F4/create-ticket/ledger-defs";
import { call, type CallErr } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";
import { isBuilt } from "@/lib/built-routes";
import { downText, refusalText } from "../records/read";

const POLL_MS = 5000;
const POLL_MAX = 12;
/** 自分のAI の PC と使う AI を見る・直す画面 */
const REPAIR = "/account/ai";
/** 先にほかの人が変えた（K-2054 の口） */
export const STALE = "E-HYP-001";
/** 自分のAI がいま作っている */
export const BUSY = "E-HYP-004";

type Sent = { ok: true; data: unknown; meta: Record<string, unknown> } | CallErr;

export async function readOne<T>(send: () => Promise<Sent>, is: (v: unknown) => v is T): Promise<Read<T>> {
  try {
    const r = await send();
    if (!r.ok) return failed(errorCodeOf(r));
    return is(r.data) ? { kind: "ok", data: r.data } : failed(PAGE_ERROR.loadFailed);
  } catch {
    return failed(PAGE_ERROR.loadFailed); // 網が切れた
  }
}

export type Written =
  | { ok: true; data: unknown; meta: Record<string, unknown> }
  /** code は断りの番号。text は欄に付かない断りの文（欄ごとの訳が在る時は無い） */
  | { ok: false; code: string; fields: Readonly<Record<string, string>>; text?: string };

/** 書く口。待っている間に押した分は送らず null */
export function useWrite(): { busy: boolean; write: (send: () => Promise<Sent>) => Promise<Written | null> } {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const write = useCallback(async (send: () => Promise<Sent>): Promise<Written | null> => {
    if (locked.current) return null;
    locked.current = true;
    setBusy(true);
    try {
      const r = await send();
      if (r.ok) return { ok: true, data: r.data, meta: r.meta };
      const named = Object.keys(r.fields).length > 0;
      return { ok: false, code: r.code, fields: r.fields, ...(named ? {} : { text: refusalText(r) }) };
    } catch {
      return { ok: false, code: PAGE_ERROR.down, fields: {}, text: downText() }; // 網が切れた
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, write };
}

/** 開いている小窓 1 つと、断られた時の訳 */
export interface FormWindow<F> {
  form: { of: F; error: FormError | null } | null;
  open: (f: F) => void;
  close: () => void;
}
/** 小窓の開け閉め。2 つ目は、送った後に訳を付ける・閉じるための口 */
export function useFormWindow<F>(): [FormWindow<F>, (next: FormWindow<F>["form"]) => void] {
  const [form, setForm] = useState<FormWindow<F>["form"]>(null);
  return [{ form, open: (of) => setForm({ of, error: null }), close: () => setForm(null) }, setForm];
}

/** 小窓を持たない操作の断り（知らせに 1 行で出す） */
export const refusedText = (w: Extract<Written, { ok: false }>): string =>
  w.text ?? Object.values(w.fields)[0] ?? downText();

/** 待っている間だけ読み直す */
export function usePoll(waiting: boolean, reload: () => Promise<unknown>): void {
  useEffect(() => {
    if (!waiting) return undefined;
    let n = 0;
    const timer = setInterval(() => {
      n += 1;
      if (n >= POLL_MAX) clearInterval(timer);
      void reload();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, reload]);
}

async function readStopped(screenId: string): Promise<boolean> {
  try {
    const r = await call("getServiceStatusForMember", { screenId });
    return r.ok ? aiStoppedOf(r.data) : false;
  } catch {
    return false; // 帯を出さないだけ。頁の中身は別の口で読む
  }
}

/** 自分のAI が止まっているか。止まっていて直す画面が在れば、その道も返す */
export function useAiStopped(screenId: string): { pending: boolean; stopped: boolean; repairHref: string | undefined } {
  const q = useQuery({
    queryKey: ["k2054", "status", screenId],
    queryFn: () => readStopped(screenId),
    ...ONCE,
    gcTime: 0,
  });
  const stopped = q.data === true;
  return { pending: q.isPending, stopped, repairHref: stopped && isBuilt(REPAIR) ? REPAIR : undefined };
}
