"use client";
// スキル /ai/skills（K-2021）の口 3 本（読む・自分の切り替え・全員の切り替え）を呼ぶ。
//   読む口は開いた時に 1 回（retry しない・窓に戻っても読み直さない）。切り替えの答え（data）でその行だけ差し替え、読み直さない。
//   409・404 で断られた時だけ一覧を 1 回読み直す（管理者が後から止めた・配りが消えた）。答えを待つ間は次を送らない
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { isSkillItem, isSkillsMeta, type SkillItemApi } from "@/features/V2/skills/to-view";
import { call, type CallErr } from "@/lib/api/call";

export const SCREEN = "skills";
const KEY = ["k2021", "skills"] as const;

type SkillsRead =
  | { kind: "ok"; items: readonly SkillItemApi[]; canManage: boolean }
  | { kind: "denied" }
  | { kind: "error"; code: string };

async function readSkills(): Promise<SkillsRead> {
  try {
    const r = await call("listMySkills", { screenId: SCREEN });
    if (!r.ok) return r.status === 403 ? { kind: "denied" } : { kind: "error", code: errorCodeOf(r) };
    const rows: unknown = r.data;
    const meta: unknown = r.meta;
    if (!Array.isArray(rows) || !rows.every(isSkillItem) || !isSkillsMeta(meta))
      return { kind: "error", code: PAGE_ERROR.loadFailed };
    return { kind: "ok", items: rows, canManage: meta.can_manage };
  } catch {
    return { kind: "error", code: PAGE_ERROR.loadFailed }; // 網が切れた
  }
}

/** 切り替えの口の答え（通った時は data に替わった 1 行） */
type Sent = { ok: true; data: unknown } | CallErr;

/** 断りの文：番号の文 → 403 は開けない時の文 → 口の文 → 読めない時の文 */
function refusalText(r: CallErr): string {
  const known = CATALOG[r.code]?.message;
  if (known) return known;
  const fallback = r.status === 403 ? PAGE_ERROR.forbidden : PAGE_ERROR.down;
  return r.message ?? CATALOG[fallback]?.message ?? "";
}

export interface SkillsApi {
  state: "loading" | "ok" | "denied" | "error";
  /** error の時の番号 */
  code: string;
  items: readonly SkillItemApi[];
  canManage: boolean;
  /** 切り替えの答えを待っているスキルの id */
  busyId: string | undefined;
  setUse: (id: string, use: boolean) => void;
  setOff: (id: string, off: boolean) => void;
  reload: () => void;
}

export function useSkills(aiName: string): SkillsApi {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: readSkills,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [busyId, setBusyId] = useState<string>();
  const locked = useRef(false);
  const { refetch } = q;
  const read = q.data;
  const items = read?.kind === "ok" ? read.items : NONE;

  /** 切り替えを 1 回送る。答えの行でその行を替える。said は通った時の知らせ */
  const send = useCallback(
    async (id: string, fire: () => Promise<Sent>, said: (name: string) => string): Promise<void> => {
      if (locked.current) return;
      locked.current = true;
      setBusyId(id);
      let again = false;
      try {
        const r = await fire();
        if (r.ok) {
          const next: unknown = r.data;
          if (isSkillItem(next)) {
            qc.setQueryData<SkillsRead>(KEY, (old) =>
              old?.kind === "ok" ? { ...old, items: old.items.map((s) => (s.id === id ? next : s)) } : old,
            );
            notify(said(next.name));
          }
        } else {
          notify(refusalText(r), { type: "error" });
          again = r.status === 409 || r.status === 404;
        }
      } catch {
        notify(CATALOG[PAGE_ERROR.down]?.message ?? "", { type: "error" }); // 網が切れた
      } finally {
        locked.current = false;
        setBusyId(undefined);
      }
      if (again) await refetch();
    },
    [qc, refetch],
  );

  const setUse = useCallback(
    (id: string, use: boolean): void =>
      void send(
        id,
        () => call("updateMySkill", { params: { id }, body: { use }, screenId: SCREEN }),
        (name) => `「${name}」を${aiName}で${use ? "使う" : "使わない"}にしました`,
      ),
    [aiName, send],
  );
  const setOff = useCallback(
    (id: string, off: boolean): void =>
      void send(
        id,
        () => call("updateWorkspaceSkill", { params: { id }, body: { off }, screenId: SCREEN }),
        (name) => `「${name}」を、ワークスペースの全員に${off ? "使わせない" : "使わせる"}にしました`,
      ),
    [send],
  );

  return {
    state: q.isPending || !read ? "loading" : read.kind,
    code: read?.kind === "error" ? read.code : "",
    items,
    canManage: read?.kind === "ok" && read.canManage,
    busyId,
    setUse,
    setOff,
    reload: () => void refetch(),
  };
}

const NONE: readonly SkillItemApi[] = [];
