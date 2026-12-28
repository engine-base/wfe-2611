"use client";
// 運営：配るもの（/ops/skills・K-2032）の口 6 本を読む・書く。書く物は 1 本ずつ順に送る（続けて直しても、前の答えの rev で送れる）。
//   どの口も一覧の全部を返すので、答えで置き換える（読み直さない）。401 は運営のログインへ・本人確認の取り直しは小窓の後に 1 回だけやり直す。
//   断りの文はエラーの正本（@kaname/errors）から出す。ほかの人が先に変えた時（E-CAT-002）と、無くなった時（404）は読み直す
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CATALOG } from "@kaname/errors/catalog";
import { useCallback, useRef, useState } from "react";
import { notify } from "@/components/k";
import { read, type Read } from "@/features/F12/ops2/use-ops-plans";
import { isOpsCatalog, type OpsCatalog } from "@/features/V2/ops-catalog/catalog-data";
import { call, type CallErr } from "@/lib/api/call";

const opts = { screenId: "ops-skills", keepOn401: true } as const;
export const CATALOG_KEY = ["k2032", "catalog"] as const;

export const useOpsCatalog = () =>
  useQuery({
    queryKey: CATALOG_KEY,
    queryFn: () => read<OpsCatalog>(() => call("getOpsCatalog", opts), isOpsCatalog),
    retry: false,
    refetchOnWindowFocus: false,
  });

type Raw = { ok: true; data: unknown } | CallErr;
export type Job = (now: OpsCatalog) => Promise<Raw> | null;

/** 口に送る物（中身の形は features/V2/ops-catalog/to-body.ts が作る） */
export interface ItemPatch {
  name?: string;
  plan_ids?: readonly string[];
  tag_ids?: readonly string[];
  content?: object;
  note?: string;
}
const revOf = (now: OpsCatalog, id: string): number | null => now.items.find((i) => i.id === id)?.rev ?? null;
const withRev =
  (id: string, send: (rev: number, now: OpsCatalog) => Promise<Raw> | null): Job =>
  (now) => {
    const rev = revOf(now, id);
    return rev === null ? null : send(rev, now);
  };

export const jobs = {
  create:
    (body: Required<Pick<ItemPatch, "name" | "plan_ids" | "content">> & ItemPatch & { kind: string }): Job =>
    () =>
      call("createOpsCatalogItem", { ...opts, body: body as never }),
  /** patch は送る時の一覧から作る（続けて直した時に、前の直しを古い中身で上書きしない）。作れなければ null */
  edit: (id: string, patch: (now: OpsCatalog) => ItemPatch | null): Job =>
    withRev(id, (rev, now) => {
      const body = patch(now);
      return body && call("updateOpsCatalogItem", { ...opts, params: { id }, body: { rev, ...body } as never });
    }),
  release: (id: string): Job =>
    withRev(id, (rev) => call("releaseOpsCatalogItem", { ...opts, params: { id }, body: { rev } })),
  turn: (id: string, on: boolean): Job =>
    withRev(id, (rev) => call("switchOpsCatalogItem", { ...opts, params: { id }, body: { rev, on } })),
  tags:
    (tags: readonly object[]): Job =>
    () =>
      call("saveOpsCatalogTags", { ...opts, body: { tags } as never }),
};

const FAILED = "保存できませんでした。何も変わっていません。もう一度やり直してください";
const TOO_LARGE = "中身が大きすぎて保存できません。ファイルを減らしてください";

export interface CatalogSend {
  /** 1 本送る。done＝うまくいった後の一覧と、作った・直した物の id */
  send: (job: Job, done?: (next: OpsCatalog, id: string | null) => void) => void;
  /** 本人確認の取り直しの小窓 */
  stepUp: { open: boolean; onDone: () => void; onCancel: () => void };
  relogin: boolean;
}

export function useCatalogSend(): CatalogSend {
  const qc = useQueryClient();
  const [relogin, setRelogin] = useState(false);
  const [asking, setAsking] = useState(false);
  const again = useRef<(() => void) | null>(null);
  /** 前に送った物が終わってから次を送る */
  const line = useRef<Promise<void>>(Promise.resolve());

  const run = useCallback(
    async (
      job: Job,
      done: ((next: OpsCatalog, id: string | null) => void) | undefined,
      retried: boolean,
    ): Promise<void> => {
      const now = qc.getQueryData<Read<OpsCatalog>>(CATALOG_KEY);
      const sent = now?.kind === "ok" ? job(now.data) : null;
      if (!sent) return void notify(FAILED, { type: "error" });
      let r: Raw;
      try {
        r = await sent;
      } catch {
        return void notify(FAILED, { type: "error" }); // 網が切れた
      }
      if (r.ok) {
        if (!isOpsCatalog(r.data)) return void (await qc.invalidateQueries({ queryKey: CATALOG_KEY })); // 形が違う答えは信じず、読み直す
        qc.setQueryData(CATALOG_KEY, { kind: "ok", data: r.data } satisfies Read<OpsCatalog>);
        return done?.(r.data, r.data.changed_id);
      }
      if (r.status === 401) return setRelogin(true);
      if (r.kind === "step_up" && !retried) {
        again.current = () => {
          line.current = line.current.then(() => run(job, done, true));
        };
        return setAsking(true);
      }
      const text = r.kind === "too_large" ? TOO_LARGE : (CATALOG[r.code]?.message ?? r.message ?? FAILED);
      notify(r.status === 503 || r.status >= 500 ? FAILED : text, { type: "error" });
      if (r.status === 404 || r.code === "E-CAT-002") await qc.invalidateQueries({ queryKey: CATALOG_KEY });
    },
    [qc],
  );
  const send = useCallback<CatalogSend["send"]>(
    (job, done) => {
      line.current = line.current.then(() => run(job, done, false));
    },
    [run],
  );

  return {
    send,
    relogin,
    stepUp: {
      open: asking,
      onDone: () => {
        setAsking(false);
        const go = again.current;
        again.current = null;
        go?.();
      },
      onCancel: () => {
        setAsking(false);
        again.current = null; // やめた：何も送らない
      },
    },
  };
}
