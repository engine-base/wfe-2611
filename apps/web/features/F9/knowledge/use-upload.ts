"use client";
// K-2034 ナレッジのアップロードの口：決まりを読む（getKnowledgeUploadRules）→ 1 つずつ順に
//   上げ先を求める（uploadKnowledgeFile）→ 上げ先へ置く（lib/upload-net）→ 上げ終わりを知らせる（答えの id＝出来た下書きのページ）。
//   途中で断られたら、そこで止める：済んだ物は並びから外し、残りは選んだまま訳を出す（二重に上げない）
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Ops } from "@kaname/contracts";
import { call } from "@/lib/api/call";
import { contentTypeOf, postUploadDone, putSignedUpload } from "@/lib/upload-net";
import type { AddTarget } from "./page-slots";
import { addPicks, refusedText, type UploadPick, type UploadRules } from "./upload-shape";

const SCREEN = "knowledge";
const RULES_KEY = ["k2034", "knowledge", "upload-rules"] as const;
const RULES_FAILED = "アップロードの決まりを読み込めませんでした。もう一度選んでください";

type Sent = { ok: true; pageId: string } | { ok: false; code?: string | undefined };

async function readRules(): Promise<UploadRules> {
  const r = await call("getKnowledgeUploadRules", { screenId: SCREEN });
  if (!r.ok) throw new Error(r.code);
  return r.data as unknown as UploadRules;
}

/** 1 つ上げる。どこで失敗しても投げずに番号を返す */
async function sendOne(file: File, target: AddTarget, folder: string | undefined): Promise<Sent> {
  try {
    const body = {
      shelf: target.shelf,
      ...(target.shelf === "group" && target.group_id ? { group_id: target.group_id } : {}),
      ...(folder ? { folder_id: folder } : {}),
      name: file.name,
      content_type: contentTypeOf(file),
      size: file.size,
    };
    const r = await call("uploadKnowledgeFile", {
      body: body as unknown as Ops["uploadKnowledgeFile"]["body"],
      screenId: SCREEN,
    });
    if (!r.ok) return { ok: false, code: r.code };
    const at = r.data as unknown as { id: string; upload_url: string; done_url: string };
    const put = await putSignedUpload(at, file);
    if (!put.ok) return { ok: false };
    const done = await postUploadDone(at);
    const j = (await done.json().catch(() => ({}))) as { code?: unknown; data?: { id?: unknown } };
    if (done.ok && typeof j.data?.id === "string") return { ok: true, pageId: j.data.id };
    return { ok: false, code: typeof j.code === "string" ? j.code : undefined };
  } catch {
    return { ok: false };
  }
}

export interface UploadPlace {
  target: AddTarget;
  /** 入れるフォルダ（棚の直下なら undefined） */
  folder: string | undefined;
}
export interface UseUpload {
  rules: UploadRules | undefined;
  picks: readonly UploadPick[];
  errors: readonly string[];
  busy: boolean;
  add: (files: readonly File[]) => Promise<void>;
  drop: (id: string) => void;
  /** 全部上げる。1 枚でも下書きができたら onMade を呼ぶ（finished＝選んだ物が全部済んだ） */
  submit: () => Promise<void>;
}

export function useUpload(
  place: UploadPlace,
  onMade: (made: { pageIds: readonly string[]; finished: boolean; live: boolean }) => void,
): UseUpload {
  const q = useQuery({
    queryKey: RULES_KEY,
    queryFn: readRules,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const [picks, setPicks] = useState<readonly UploadPick[]>([]);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const add = async (files: readonly File[]): Promise<void> => {
    if (busyRef.current || files.length === 0) return;
    const rules = q.data ?? (await q.refetch()).data;
    if (!rules) return setErrors([RULES_FAILED]);
    const next = addPicks(picks, files, rules);
    setPicks(next.picks);
    setErrors(next.errors);
  };
  const drop = (id: string): void => {
    if (busyRef.current) return;
    setPicks(picks.filter((p) => p.id !== id));
    setErrors([]);
  };
  const submit = async (): Promise<void> => {
    if (busyRef.current || picks.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    setErrors([]);
    const pageIds: string[] = [];
    try {
      for (const p of picks) {
        const r = await sendOne(p.file, place.target, place.folder);
        if (!r.ok) {
          setErrors([refusedText(p.file.name, r.code)]);
          break;
        }
        pageIds.push(r.pageId);
        setPicks((cur) => cur.filter((x) => x.id !== p.id));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    if (pageIds.length) onMade({ pageIds, finished: pageIds.length === picks.length, live: q.data?.ai_live !== false });
  };
  return { rules: q.data, picks, errors, busy, add, drop, submit };
}
