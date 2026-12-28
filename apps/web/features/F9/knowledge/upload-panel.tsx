"use client";
// K-2034 アップロードの小窓（下見 features/V2/knowledge-upload の UploadDialog に口をつなぐ）と、読み終わりの知らせ。
//   小窓を開くのは 2 か所：木の「＋」の小窓の中の入口（tree-ops-slot.tsx）と、読めなかった下書きの「アップロードし直す」（writing-slot.tsx）
import { useEffect, useRef } from "react";
import { useNotify } from "@/components/k";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import { UploadDialog, type KuStatus } from "@/features/V2/knowledge-upload/views";
import { limitText, readNotice, statusOf, stillReading, uploadedNotice, type UploadNotice } from "./upload-shape";
import type { PageAnswer } from "./shape";
import { useUpload, type UploadPlace } from "./use-upload";

/** 自分のAIの名前（読めない間は「あなたのAI」） */
export function useAiName(): string {
  const me = useCloneMe();
  return roomName(me.isSuccess ? me.data : undefined);
}

export interface UploadPanelProps extends UploadPlace {
  /** 入れる棚の名前（会社・グループの名前・自分） */
  shelfName: string;
  go: (href: string) => void;
  reloadTree: () => void;
  onClose: () => void;
}

export function UploadPanel(p: UploadPanelProps) {
  const ai = useAiName();
  const notify = useNotify();
  const up = useUpload({ target: p.target, folder: p.folder }, ({ pageIds, finished, live }) => {
    p.reloadTree();
    if (!finished) return; // 残りが在る：小窓は開いたまま（済んだ下書きは木に並ぶ）
    const n = uploadedNotice(ai, live);
    notify(n.title, { description: n.description });
    p.onClose();
    if (pageIds[0]) p.go(`/knowledge/${encodeURIComponent(pageIds[0])}`);
  });
  return (
    <UploadDialog
      ai={ai}
      shelf={p.shelfName}
      picked={up.picks.map((x) => ({ id: x.id, file: x.file.name }))}
      canPick={!up.busy}
      busy={up.busy}
      errors={up.errors}
      limit={up.rules ? limitText(up.rules) : undefined}
      stopped={up.rules?.ai_live === false}
      onFiles={(files) => void up.add(files)}
      onUnpick={up.drop}
      onClose={() => {
        if (!up.busy) p.onClose();
      }}
      onSubmit={() => void up.submit()}
    />
  );
}

/** 読むのを待っていた下書きが読み終わったら 1 回だけ知らせる（初めから読み終わっている物は知らせない）。何も描かない */
export function UploadWatch({ page }: { page: PageAnswer }): null {
  const ai = useAiName();
  const notify = useNotify();
  const status = statusOf(page.upload);
  const file = page.upload?.file_name ?? "";
  const before = useRef<KuStatus>(status);
  useEffect(() => {
    const was = before.current;
    before.current = status;
    if (!stillReading(was)) return;
    const n: UploadNotice | null = readNotice(ai, file, status);
    if (n) notify(n.title, { description: n.description, ...(n.error ? { type: "error" as const } : {}) });
  }, [ai, file, status, notify]);
  return null;
}
