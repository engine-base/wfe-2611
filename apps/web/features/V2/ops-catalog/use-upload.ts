"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：「スキルをアップロード」の小窓の流れを持つ。
//   ファイルを選ぶ → 形式が合わなければ「受け取れません」（選び直せる）→ 合えば読み込み中 → 同じ名前が在れば入れ方を選ぶ → 下書きの行が増え（新しい版なら元の行に下書きの印）、
//   小窓を閉じてその行の中身を開く（そこから版を出して配る）。下絵は圧縮ファイルの中を読まない：読めた中身は見本の値。口は呼ばない
import { useEffect, useRef, useState } from "react";
import { notify } from "@/components/k";
import type { PlanName } from "./abilities";
import { UPLOAD_PICK, abilityOfRead, abilityWithPending, isSkillPackage, readOfFile, renameError } from "./upload";
import type { UploadRead, UploadState } from "./upload";
import type { CatalogRows } from "./use-rows";
import type { OpsCatalogViewProps } from "./views";

type UploadProps = Pick<
  OpsCatalogViewProps,
  | "upload"
  | "onUpload"
  | "onUploadPick"
  | "onUploadTags"
  | "onUploadHow"
  | "onUploadRename"
  | "onUploadSameSave"
  | "onUploadClose"
>;

/** 読めた中身の見本：reads＝ファイルの名前（拡張子を除く）ごと・fallback＝ほかの名前の時 */
export interface UploadSamples {
  reads: Readonly<Record<string, UploadRead>>;
  fallback: UploadRead;
}

/** 読み込みを待つ長さ（下絵だけ・読み込み中の見え方を見せる） */
const READ_MS = 1200;

/** 読めた中身と選んだタグを持ち越す（欄を直したら、欄の誤りは消す） */
const readPart = (s: UploadState): Pick<UploadState, "read" | "tags"> => ({
  tags: s.tags,
  ...(s.read ? { read: s.read } : {}),
});

export function useCatalogUpload(
  init: OpsCatalogViewProps,
  samples: UploadSamples,
  rows: CatalogRows,
  defs: readonly PlanName[],
  today: string,
): UploadProps {
  const [state, setState] = useState<UploadState | null>(init.upload ?? null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const count = useRef(0);
  const stopTimer = (): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);

  /** 下書きの行を足して、その中身を開く */
  const addDraft = (read: UploadRead, name: string, file: string, tags: readonly string[]): void => {
    count.current += 1;
    const id = `upload-${count.current}`;
    rows.setAbilities([...rows.abilities, abilityOfRead(read, id, name, file, defs, today, tags)]);
    setState(null);
    rows.open(id);
    notify(`「${name}」を下書きに入れました`, { description: "中身を確かめてから、版を出して配ります" });
  };

  /** 読み終わった：同じ名前が在れば入れ方を選ぶ・無ければ下書きの行に */
  const onRead = (file: string, tags: readonly string[]): void => {
    const read = readOfFile(file, samples.reads, samples.fallback);
    if (rows.abilities.some((a) => a.name === read.name)) {
      setState({ look: "same", file, read, how: "version", rename: "", tags });
      return;
    }
    addDraft(read, read.name, file, tags);
  };

  const onSameSave = (): void => {
    const read = state?.read;
    if (!state || !read) return;
    if (state.how === "rename") {
      const error = renameError(
        state.rename,
        rows.abilities.map((a) => a.name),
      );
      if (error) return setState({ ...state, renameError: error });
      return addDraft(read, state.rename.trim(), state.file, state.tags);
    }
    const now = rows.abilities.find((a) => a.name === read.name);
    if (!now) return addDraft(read, read.name, state.file, state.tags);
    const next = abilityWithPending(now, read, state.file, today, state.tags);
    rows.setAbilities(rows.abilities.map((a) => (a.id === now.id ? next : a)));
    setState(null);
    rows.open(now.id);
    notify(`「${now.name}」に ${next.pending ?? "新しい版"} の下書きを入れました`, {
      description: "中身を確かめてから、版を出して配ります",
    });
  };

  return {
    upload: state,
    onUpload: () => setState(UPLOAD_PICK),
    onUploadPick: (file) => {
      stopTimer();
      const tags = state?.tags ?? [];
      if (!isSkillPackage(file)) return setState({ ...UPLOAD_PICK, look: "bad", file, tags });
      setState({ ...UPLOAD_PICK, look: "reading", file, tags });
      timer.current = setTimeout(() => onRead(file, tags), READ_MS);
    },
    onUploadTags: (tags) => {
      if (state) setState({ ...state, tags });
    },
    onUploadHow: (how) => {
      if (state) setState({ look: state.look, file: state.file, how, rename: state.rename, ...readPart(state) });
    },
    onUploadRename: (rename) => {
      if (state) setState({ look: state.look, file: state.file, how: state.how, rename, ...readPart(state) });
    },
    onUploadClose: () => {
      stopTimer();
      setState(null);
    },
    onUploadSameSave: onSameSave,
  };
}
