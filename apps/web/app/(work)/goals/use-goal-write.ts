"use client";
// 目標の 3 画面（K-2053）が口を読む・書く時の共通の動き。
//   読む：1 回だけ（ONCE）。読み直しに失敗したら、出ている物を残して知らせだけを出す。
//   書く：1 度に 1 本。答えを待つ間は次を送らない。版が違う（409）・無い（404）時は読み直して、訳を出す
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { OpName } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { refusalText, send } from "@/features/F4/ticket-list/use-today";
import type { CallArgs, CallErr } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";

/** 目標の読みの鍵の頭。目標を書いたら、この下を全部読み直す */
export const GOALS_KEY = ["k2053"] as const;
const POLL_MS = 3000;

export type GoalRead<T> = { kind: "ok"; data: T } | { kind: "wait" } | { kind: "failed"; code: string };

export async function readGoal<K extends OpName, T>(
  op: K,
  args: CallArgs<K>,
  is: (v: unknown) => v is T,
): Promise<GoalRead<T>> {
  const r = await send(op, args);
  if (!r.ok) return r.kind === "unauthenticated" ? { kind: "wait" } : { kind: "failed", code: errorCodeOf(r) };
  const data: unknown = r.data;
  return is(data) ? { kind: "ok", data } : { kind: "failed", code: PAGE_ERROR.loadFailed };
}

/** 画面 1 枚の読み。pending の間（自分のAI が案を作っている）だけ 3 秒おきに読み直す */
export function useGoalRead<T>(
  key: readonly unknown[],
  read: () => Promise<GoalRead<T>>,
  pending: (data: T) => boolean = () => false,
  /** 鍵が替わった時に、新しい答えが来るまで前の答えを出しておく（逆算の案を数ごとに読み直す時） */
  keepOld = false,
) {
  const qc = useQueryClient();
  const queryKey = [...GOALS_KEY, ...key];
  const q = useQuery({
    queryKey,
    queryFn: async () => {
      const r = await read();
      const old = qc.getQueryData<GoalRead<T>>(queryKey);
      if (r.kind !== "failed" || old?.kind !== "ok") return r;
      notify(CATALOG[r.code]?.message ?? "", { type: "error" });
      return old;
    },
    refetchInterval: (s) => (s.state.data?.kind === "ok" && pending(s.state.data.data) ? POLL_MS : false),
    ...ONCE,
    gcTime: 0,
    ...(keepOld ? { placeholderData: keepPreviousData } : {}),
  });
  return q.data;
}

/** 書けなかった訳：欄ごとの訳と、全体の 1 行 */
export interface Refused {
  text: string;
  fields: Readonly<Record<string, string>>;
}
const refusedOf = (r: CallErr): Refused => ({
  text: refusalText(r),
  fields: Object.fromEntries(Object.entries(r.fields).map(([k, v]) => [k, String(v)])),
});

export interface RunOptions {
  /** 通った時の知らせ */
  say?: string;
  /** 小窓の中で送る：断りは知らせでなく error に置く */
  inDialog?: boolean;
}
export function useGoalWrite() {
  const qc = useQueryClient();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refused | null>(null);
  const reload = useCallback(() => qc.invalidateQueries({ queryKey: GOALS_KEY }), [qc]);

  /** 口を 1 回送る。通れば答えの中身・断られたか送れなければ null */
  const run = useCallback(
    async <K extends OpName>(
      op: K,
      args: CallArgs<K>,
      { say, inDialog }: RunOptions = {},
    ): Promise<Record<string, unknown> | null> => {
      if (sending.current) return null;
      sending.current = true;
      setBusy(true);
      setError(null);
      try {
        const r = await send(op, args);
        if (r.ok) {
          await reload();
          if (say) notify(say);
          return (r.data ?? {}) as unknown as Record<string, unknown>;
        }
        if (r.kind === "unauthenticated") return null; // 入り直しへ移る
        const no = refusedOf(r);
        if (inDialog) setError(no);
        else notify(no.text, { type: "error" });
        if (r.status === 409 || r.status === 404) await reload();
        return null;
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [reload],
  );
  const clear = useCallback(() => setError(null), []);
  return { busy, error, run, clear, reload };
}
export type GoalWrite = ReturnType<typeof useGoalWrite>;
