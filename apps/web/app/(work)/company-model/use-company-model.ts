"use client";
// 会社モデル /company-model（K-2020）の口を呼ぶ。開いた時に読む口は 5 つを 1 回ずつ・並べて呼ぶ
//   （getCompanyModel・getMyClone・getServiceStatusForMember・listMySkills・listTicketRepeats。retry しない・窓に戻っても読み直さない）。
//   会社モデルの口が読めなければ頁ごと断る。脇の 4 つは落ちても頁は出す（自分の AI の名前は決まった字・帯は出さない・その札だけ「読めませんでした」）。
//   書く口は「保存する」を押した時の saveCompanyModelTemplate だけ。通ったら会社モデルの口だけを 1 回読み直す。答えを待つ間は次を送らない
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import {
  aiStoppedOf,
  modelViewOf,
  type CompanyModelData,
  type RepeatRow,
  type SkillRow,
} from "@/features/V2/company-model/model-shape";
import type { CompanyModelViewProps } from "@/features/V2/company-model/views";
import { call } from "@/lib/api/call";
import { isBuilt } from "@/lib/built-routes";

export const SCREEN = "company-model";
const ONCE = {
  retry: false,
  staleTime: Infinity,
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

type ModelRead = { kind: "ok"; data: CompanyModelData } | { kind: "wait" } | { kind: "error"; code: string };
type Skills = { rows: readonly SkillRow[]; count: number } | null;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** 口の答えが会社モデルの形か（鍵 7 つと parts の 5 つが在るか。中の値は読み替えの関数が欠けを受ける） */
function isModel(v: unknown): v is CompanyModelData {
  if (!isObj(v) || !isObj(v["workspace"]) || !isObj(v["version"]) || !isObj(v["parts"]) || !isObj(v["changed"]))
    return false;
  if (!Array.isArray(v["layers"]) || !Array.isArray(v["versions"]) || !Array.isArray(v["templates"])) return false;
  const p = v["parts"];
  return ["goal", "ledger", "org", "rule", "memory"].every((k) => isObj(p[k]));
}

async function readModel(): Promise<ModelRead> {
  try {
    const r = await call("getCompanyModel", { screenId: SCREEN });
    if (!r.ok) return r.kind === "unauthenticated" ? { kind: "wait" } : { kind: "error", code: errorCodeOf(r) };
    const data: unknown = r.data;
    return isModel(data) ? { kind: "ok", data } : { kind: "error", code: PAGE_ERROR.loadFailed };
  } catch {
    return { kind: "error", code: PAGE_ERROR.loadFailed }; // 網が切れた
  }
}

async function readStopped(): Promise<boolean> {
  try {
    const r = await call("getServiceStatusForMember", { screenId: SCREEN });
    return r.ok ? aiStoppedOf(r.data) : false;
  } catch {
    return false;
  }
}

const isSkill = (v: unknown): v is SkillRow => isObj(v) && typeof v["name"] === "string" && typeof v["out"] === "string";

async function readSkills(): Promise<Skills> {
  try {
    const r = await call("listMySkills", { screenId: SCREEN });
    if (!r.ok) return null;
    const rows: unknown = r.data;
    if (!Array.isArray(rows) || !rows.every(isSkill)) return null;
    const count: unknown = r.meta["count"];
    return {
      rows: rows.map((s) => ({ name: s.name, out: s.out })),
      count: typeof count === "number" ? count : rows.length,
    };
  } catch {
    return null;
  }
}

const isRepeat = (v: unknown): v is RepeatRow =>
  isObj(v) &&
  typeof v["title"] === "string" &&
  typeof v["time"] === "string" &&
  typeof v["paused"] === "boolean" &&
  typeof v["next_kind"] === "string";

async function readRepeats(): Promise<readonly RepeatRow[] | null> {
  try {
    const r = await call("listTicketRepeats", { screenId: SCREEN });
    if (!r.ok) return null;
    const rows: unknown = r.data;
    if (!Array.isArray(rows) || !rows.every(isRepeat)) return null;
    return rows.map((x) => ({
      title: x.title,
      time: x.time,
      paused: x.paused,
      next_kind: x.next_kind,
      ...(typeof x.scope_name === "string" ? { scope_name: x.scope_name } : {}),
    }));
  } catch {
    return null;
  }
}

export type CompanyModelState =
  | { state: "loading" }
  | { state: "ready"; view: CompanyModelViewProps; saving: boolean; save: () => void }
  | { state: "failed"; code: string };

export function useCompanyModel(): CompanyModelState {
  const model = useQuery({ queryKey: ["k2020", "model"], queryFn: readModel, ...ONCE });
  const stopped = useQuery({ queryKey: ["k2020", "status"], queryFn: readStopped, ...ONCE });
  const skills = useQuery({ queryKey: ["k2020", "skills"], queryFn: readSkills, ...ONCE });
  const repeats = useQuery({ queryKey: ["k2020", "repeats"], queryFn: readRepeats, ...ONCE });
  const me = useCloneMe();
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const { refetch } = model;

  const save = useCallback((): void => {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    void (async () => {
      let again = false;
      try {
        const r = await call("saveCompanyModelTemplate", { screenId: SCREEN });
        if (r.ok) {
          notify("自社のいまの定義 をテンプレとして保存しました");
          again = true;
        } else {
          notify(CATALOG[errorCodeOf(r)]?.message ?? r.message ?? CATALOG[PAGE_ERROR.down]?.message ?? "", {
            type: "error",
          });
        }
      } catch {
        notify(CATALOG[PAGE_ERROR.down]?.message ?? "", { type: "error" }); // 網が切れた
      } finally {
        locked.current = false;
        setSaving(false);
      }
      if (again) await refetch();
    })();
  }, [refetch]);

  const read = model.data;
  const data = read?.kind === "ok" ? read.data : undefined;
  // 脇の口の答えが着くまで待つ（着く前に「読めませんでした」を出さない）。落ちた時は決まった値で進む
  const sideReady = !stopped.isPending && !skills.isPending && !repeats.isPending && !me.isLoading;
  const aiName = roomName(me.isSuccess ? me.data : undefined);
  const view = useMemo(
    () =>
      data && sideReady
        ? modelViewOf(data, {
            aiName,
            aiStopped: stopped.data ?? false,
            built: isBuilt,
            skills: skills.data ?? null,
            repeats: repeats.data ?? null,
          })
        : undefined,
    [data, sideReady, aiName, stopped.data, skills.data, repeats.data],
  );

  if (read?.kind === "error") return { state: "failed", code: read.code };
  if (!view) return { state: "loading" };
  return { state: "ready", view, saving, save };
}
