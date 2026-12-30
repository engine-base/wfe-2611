"use client";
// チケットの本文に付けるファイル（K-2066）。作る面と、詳細の本文を直す形が同じ物を使う。
//   files＝下の枠に付けた物・images＝本文の中に入れる画像の口（上げている数を数え、終わる前に作る・書き終えるを押させない）
import { useMemo, useState } from "react";
import { filesWhy, useTalkFiles, type TalkAttach, type TalkFiles } from "@/components/k/talk";
import { attachTool } from "@/lib/attachments";

export interface TicketFiles {
  files: TalkFiles;
  images: TalkAttach;
  /** まだ作れない・書き終えられない訳（does は「作れ」「書き終えられ」） */
  waitFor: (does: string) => string | null;
}

export function useTicketFiles(): TicketFiles {
  const attach = useMemo(() => attachTool("tickets"), []);
  const files = useTalkFiles(attach);
  const [going, setGoing] = useState(0);
  const images = useMemo(
    (): TalkAttach => ({
      ...attach,
      upload: async (file, ctl) => {
        setGoing((n) => n + 1);
        try {
          return await attach.upload(file, ctl);
        } finally {
          setGoing((n) => n - 1);
        }
      },
    }),
    [attach],
  );
  const waitFor = (does: string): string | null =>
    going > 0 ? `本文の画像を上げています。終わると${does}ます` : filesWhy(files.files, does);
  return { files, images, waitFor };
}
