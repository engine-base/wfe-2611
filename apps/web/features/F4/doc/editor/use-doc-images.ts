"use client";
// 本文に画像を入れる（K-2066）：「/」の小窓の「画像」・貼り付け・落とす、のどれでも同じ。
//   選ぶ → 上げる（進み・取り消す・もう一度は共通の use-files）→ 上がったら、入れようとした行の下に置く（上げている間に字を足しても、その行について動く）
import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { useTalkFiles, type TalkAttach, type TalkFiles } from "@/components/k/talk";
import { IMAGE_TYPES, isImageFile, rememberImage } from "./image-node";
import { insertImageBelow, setImagePicker } from "./slash";

const RULE = { accept: IMAGE_TYPES } as const;
export const ONLY_IMAGE =
  "本文の中に置けるのは画像（PNG・JPEG・GIF・WebP）だけです。ほかのファイルは「ファイルを選ぶ」から付けてください";

export interface DocImages {
  up: TalkFiles;
  /** 画像でない物を本文に置こうとした時の 1 文 */
  note: string | null;
  /** 画像を受ける。1 つでも受けたら真（受けない時は、編集の部品の今までの動き） */
  take: (files: readonly File[]) => boolean;
}

export function useDocImages(editor: Editor | null, attach: TalkAttach | undefined, open: () => void): DocImages {
  const on = attach !== undefined;
  const upload = attach?.upload;
  const up = useTalkFiles(
    attach && upload
      ? {
          ...attach,
          rule: RULE,
          upload: async (file, ctl) => {
            const r = await upload(file, ctl);
            if (r.ok) rememberImage(r.id, file);
            return r;
          },
        }
      : undefined,
  );
  const [note, setNote] = useState<string | null>(null);
  /** 画像を入れる行（取引のたびに動かす） */
  const at = useRef<number | null>(null);
  const { add, files, take: release } = up;
  const take = useCallback(
    (list: readonly File[]): boolean => {
      if (!on || !editor || list.length === 0) return false;
      const images = list.filter(isImageFile);
      setNote(images.length < list.length ? ONLY_IMAGE : null);
      at.current = editor.state.selection.from;
      if (images.length > 0) add(images);
      return true;
    },
    [on, editor, add],
  );
  useEffect(() => {
    if (!editor || !on) return;
    setImagePicker(editor, open);
    const move = ({ transaction }: { transaction: Transaction }): void => {
      if (at.current !== null) at.current = transaction.mapping.map(at.current);
    };
    editor.on("transaction", move);
    return () => {
      setImagePicker(editor, null);
      editor.off("transaction", move);
    };
  }, [editor, on, open]);
  // 上がった順でなく、選んだ順に置く（前の物がまだなら待つ。上げられなかった物は待たない）
  useEffect(() => {
    const first = files.find((f) => f.state !== "error");
    if (!editor || editor.isDestroyed || first?.state !== "ok" || !first.id) return;
    const next = insertImageBelow(editor, at.current ?? editor.state.selection.from, first.id, first.name);
    if (next !== null) at.current = next;
    release([first])(true);
  }, [editor, files, release]);
  return { up, note, take };
}
