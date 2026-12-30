"use client";
// 作る面のファイル（K-2066）：上げ終えた物の id を下書きの中身（DraftBody の files）に写し、下書きから開いた・欄を開いた時に戻した時は、欄の側を合わせる。
//   作る口に渡すのは、下の枠に付けた物と、本文の中の画像の id
import { useEffect, useRef, useState } from "react";
import type { KeptFile, TalkFile } from "@/components/k/talk";
import { imageIds } from "@/features/F4/doc/editor";
import { useTicketFiles, type TicketFiles } from "@/features/F4/attach/use-ticket-files";
import type { DraftBody } from "./draft-shape";

const keptOf = (files: readonly TalkFile[]): KeptFile[] =>
  files.flatMap((f) => (f.state === "ok" && f.id ? [{ id: f.id, name: f.name, size: f.size }] : []));
const keyOf = (list: readonly KeptFile[] | undefined): string => (list ?? []).map((f) => f.id).join(" ");

/** 作る口に渡す id（枠に付けた物 → 本文の画像・重ねない） */
export const createFileIds = (d: Pick<DraftBody, "files" | "body">): string[] => [
  ...new Set([...(d.files ?? []).map((f) => f.id), ...imageIds(d.body?.doc)]),
];

export interface CreateFilesState extends TicketFiles {
  /** 押したのに待たせている訳（枠の下に出す）。終わると消える */
  note: string | null;
  /** 作れるか・閉じられるか。上げている途中か失敗が残っていれば偽にして、訳を枠の下に出す */
  check: () => boolean;
  /** 作る口の体に足す物 */
  body: { attachment_ids?: string[] };
}

export function useCreateFiles(
  d: Pick<DraftBody, "files" | "body">,
  set: (patch: Partial<DraftBody>) => void,
): CreateFilesState {
  const own = useTicketFiles();
  const { load, files } = own.files;
  const put = useRef(set);
  put.current = set;
  const mirrored = useRef("");
  useEffect(() => {
    const want = keyOf(d.files);
    if (want !== mirrored.current) {
      mirrored.current = want;
      return load(d.files ?? []);
    }
    const have = keptOf(files);
    if (keyOf(have) === want) return;
    mirrored.current = keyOf(have);
    put.current({ files: have.length > 0 ? have : undefined });
  }, [d.files, files, load]);
  const [asked, setAsked] = useState(false);
  const why = own.waitFor("続けられ");
  useEffect(() => {
    if (why === null) setAsked(false);
  }, [why]);
  const check = (): boolean => {
    if (why === null) return true;
    setAsked(true);
    return false;
  };
  const ids = createFileIds(d);
  return { ...own, note: asked ? why : null, check, body: ids.length > 0 ? { attachment_ids: ids } : {} };
}
