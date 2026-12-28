"use client";
// AI の動かし方 /settings/llm（K-2024）の口 6 本を呼ぶ。読む口は開いた時に 1 回（retry しない・窓に戻っても読み直さない）。
//   書く口の答え（data）でそのまま差し替え、読み直さない（409 の時だけ読み直す）。答えを待つ間は次を送らない。
//   API キーはここの state に置かない（受け取って 1 回送るだけ）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { isLlmRoutesAnswer, type LlmRoutesAnswer } from "@/features/V2/llm-routes/shape";
import { call, type CallErr } from "@/lib/api/call";

export const SCREEN = "llm-routes";
const KEY = ["k2024", "llm-routes"] as const;

export type LlmRead = { kind: "ok"; data: LlmRoutesAnswer } | { kind: "denied" } | { kind: "failed"; code: string };
/** 書く口の結果：通った（新しい答え）・断られた（知らせに出す字と誤りの番号） */
export type LlmSent = { ok: true; data: LlmRoutesAnswer } | { ok: false; code: string; status: number; text: string };

const downText = (): string => CATALOG[PAGE_ERROR.down]?.message ?? "";
const refused = (r: CallErr): LlmSent => ({
  ok: false,
  code: r.code,
  status: r.status,
  text: CATALOG[r.code]?.message ?? r.message ?? downText(),
});
const DOWN: LlmSent = { ok: false, code: PAGE_ERROR.down, status: 0, text: downText() };

async function readRoutes(): Promise<LlmRead> {
  try {
    const r = await call("getLlmRoutes", { screenId: SCREEN });
    if (r.ok)
      return isLlmRoutesAnswer(r.data) ? { kind: "ok", data: r.data } : { kind: "failed", code: PAGE_ERROR.loadFailed };
    return r.kind === "forbidden" ? { kind: "denied" } : { kind: "failed", code: errorCodeOf(r) };
  } catch {
    return { kind: "failed", code: PAGE_ERROR.loadFailed }; // 網が切れた
  }
}

type Reply = { ok: true; data: unknown } | CallErr;

export interface LlmRoutesApi {
  read: LlmRead | undefined;
  loading: boolean;
  /** 書く口の答えを待っている間 */
  busy: boolean;
  reload: () => Promise<void>;
  /** 続けて呼ぶ口を 1 つの束にする（束の間は busy のまま・ほかの束は始まらない）。束が始まらなかったら null */
  run: <T>(steps: (api: LlmWrites) => Promise<T>) => Promise<T | null>;
}
export interface LlmWrites {
  save: (body: { default_route: string; offline_route: string }) => Promise<LlmSent>;
  ackOverage: () => Promise<LlmSent>;
  putKey: (provider: string, apiKey: string) => Promise<LlmSent>;
  revokeKey: (provider: string) => Promise<LlmSent>;
  ackKeyAlert: (provider: string) => Promise<LlmSent>;
}

export function useLlmRoutes(): LlmRoutesApi {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: readRoutes,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const { refetch } = q;

  const reload = useCallback(async (): Promise<void> => {
    await refetch();
  }, [refetch]);

  const send = useCallback(
    async (fire: () => Promise<Reply>): Promise<LlmSent> => {
      let r: Reply;
      try {
        r = await fire();
      } catch {
        return DOWN; // 網が切れた（口に届かない）
      }
      if (!r.ok) {
        if (r.status === 409) await refetch();
        return refused(r);
      }
      if (!isLlmRoutesAnswer(r.data)) return DOWN;
      qc.setQueryData(KEY, { kind: "ok", data: r.data } satisfies LlmRead);
      return { ok: true, data: r.data };
    },
    [qc, refetch],
  );

  const run = useCallback(
    async <T>(steps: (api: LlmWrites) => Promise<T>): Promise<T | null> => {
      if (locked.current) return null;
      locked.current = true;
      setBusy(true);
      try {
        return await steps({
          save: (body) => send(() => call("updateLlmRoutes", { body, screenId: SCREEN })),
          ackOverage: () => send(() => call("ackLlmOverage", { screenId: SCREEN })),
          putKey: (provider, apiKey) =>
            send(() => call("putLlmKey", { params: { provider }, body: { api_key: apiKey }, screenId: SCREEN })),
          revokeKey: (provider) => send(() => call("revokeLlmKey", { params: { provider }, screenId: SCREEN })),
          ackKeyAlert: (provider) => send(() => call("ackLlmKeyAlert", { params: { provider }, screenId: SCREEN })),
        });
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [send],
  );

  return { read: q.data, loading: q.isPending, busy, reload, run };
}
