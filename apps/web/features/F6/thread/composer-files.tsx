"use client";
// やり取りの書く欄に付けるファイル（K-2066）。クリップ（選ぶ）と、落とす・貼り付ける・付けた札の箱。
//   札・進み・取り消す・もう一度・断りの字は、会話の欄と同じ共通の部品（components/k/talk/files.tsx）
import { Paperclip } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/k";
import { FileInput, FilesBox, pastedFiles, useFileDrop, type TalkFiles } from "@/components/k/talk";

/** 道具の行のクリップ */
export function ClipButton({ up }: { up: TalkFiles }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="k-talk-icon"
        aria-label="ファイルを添える"
        onClick={() => input.current?.click()}
      >
        <Paperclip size={18} aria-hidden="true" />
      </Button>
      <FileInput up={up} input={input} />
    </>
  );
}

/** 書く欄の箱：上に付けた札、中に打つ所と道具の行。ここへ落とす・打つ所に貼り付けると付く */
export function TalkFileBox({ up, children }: { up: TalkFiles; children: ReactNode }) {
  const drop = useFileDrop(true, up.add);
  return (
    <div
      className="k-talk-box"
      data-drag={drop.drag || undefined}
      {...drop.props}
      onPaste={(e) => {
        const files = pastedFiles(e);
        if (files.length === 0) return;
        e.preventDefault();
        up.add(files);
      }}
    >
      <FilesBox up={up} />
      {children}
    </div>
  );
}
