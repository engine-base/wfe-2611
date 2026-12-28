"use client";
// 台帳の形 /settings/ledgers（K-2018）の口 3 本（読む・保存・マネージャーに頼む）を呼ぶ。
//   読む口は台帳・左のメニューと同じ 1 つ（features/F4/create-ticket/ledger-defs.ts）：置き場に在れば読まない・グループやタブを替えても読み直さない。
//   保存の答え（data）でその台帳だけ差し替え、読み直さない（409 E-LDG-002 の時だけ読み直す）。答えを待つ間は次を送らない
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k/error-of";
import { isLedgerDef, withFills, type LedgerFieldA, type LedgerStageA } from "@/features/V2/ledger-def/to-view";
import { ledgerOf } from "@/features/V2/records/answer";
import {
  DEFS_KEY,
  listKey,
  useLedgerDefsQuery,
  type LedgerBoard,
  type Read,
} from "@/features/F4/create-ticket/ledger-defs";
import { call, type CallErr } from "@/lib/api/call";

export const SCREEN = "ledger-def";
/** 版が違う（別の人が先に保存した） */
export const STALE = "E-LDG-002";

/** 書く口の結果：通った・断られた（知らせに出す字と誤りの番号） */
export type LedgerSent = { ok: true } | { ok: false; code: string; status: number; text: string };

const downText = (): string => CATALOG[PAGE_ERROR.down]?.message ?? "";
const refused = (r: CallErr): LedgerSent => ({
  ok: false,
  code: r.code,
  status: r.status,
  text: CATALOG[r.code]?.message ?? r.message ?? downText(),
});
const DOWN: LedgerSent = { ok: false, code: PAGE_ERROR.down, status: 0, text: downText() };

/** 保存で送る体：今の id・今の順（選び肢と役の印つき）。見え方（layouts・list_columns・summary）は送らない */
export interface LedgerSaveBody {
  version: number;
  stages: readonly Pick<LedgerStageA, "id" | "name" | "color_key" | "done">[];
  fields: readonly Pick<LedgerFieldA, "id" | "name" | "type" | "required" | "options" | "role">[];
}

export interface LedgerDefsApi {
  read: Read<LedgerBoard> | undefined;
  loading: boolean;
  /** 保存の答えを待つ間 */
  busy: boolean;
  /** 頼む口の答えを待つ間 */
  asking: boolean;
  reload: () => Promise<void>;
  /** 保存する。始まらなかった（前の答えを待っている）なら null */
  save: (id: string, body: LedgerSaveBody) => Promise<LedgerSent | null>;
  /** マネージャーに頼む。始まらなかったなら null */
  ask: () => Promise<LedgerSent | null>;
}

export function useLedgerDefs(): LedgerDefsApi {
  const qc = useQueryClient();
  const q = useLedgerDefsQuery(SCREEN);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const locked = useRef(false);
  const { refetch } = q;

  const reload = useCallback(async (): Promise<void> => {
    await refetch();
  }, [refetch]);

  /** 口を 1 つ呼ぶ（待つ間はほかを始めない）。網が切れた時も断りの形で返す */
  const once = useCallback(
    async (mark: (on: boolean) => void, fire: () => Promise<LedgerSent>): Promise<LedgerSent | null> => {
      if (locked.current) return null;
      locked.current = true;
      mark(true);
      try {
        return await fire();
      } catch {
        return DOWN; // 網が切れた（口に届かない）
      } finally {
        locked.current = false;
        mark(false);
      }
    },
    [],
  );

  const save = useCallback(
    (id: string, body: LedgerSaveBody): Promise<LedgerSent | null> =>
      once(setBusy, async () => {
        // 契約の型は段階と項目の中身を字の並びとしか書けない（口は物の並びを受ける）ので、体はここで型を外して渡す
        const r = await call("updateLedgerDef", { params: { id }, body: body as never, screenId: SCREEN });
        if (!r.ok) {
          if (r.code === STALE) await refetch();
          return refused(r);
        }
        const next: unknown = r.data;
        if (!isLedgerDef(next)) return DOWN;
        qc.setQueryData<Read<LedgerBoard>>(DEFS_KEY, (old) =>
          old?.kind === "ok"
            ? {
                kind: "ok",
                data: {
                  ...old.data,
                  defs: old.data.defs.map((d) => (d.id === id ? ledgerOf(withFills({ ...d, ...next })) : d)),
                },
              }
            : old,
        );
        // 段階・項目を消すと 1 件の中身も変わる：前に読んだこの台帳の一覧は捨て、「台帳」のタブで読み直す
        qc.removeQueries({ queryKey: listKey(id) });
        return { ok: true };
      }),
    [once, qc, refetch],
  );

  const ask = useCallback(
    (): Promise<LedgerSent | null> =>
      once(setAsking, async () => {
        const r = await call("askLedgerDefManager", { body: {} as never, screenId: SCREEN });
        return r.ok ? { ok: true } : refused(r);
      }),
    [once],
  );

  return { read: q.data, loading: q.isPending, busy, asking, reload, save, ask };
}
