"use client";
// 付いているファイルを開く（K-2066）。会話・やり取り・チケットの本文のどこから押しても同じ：新しい窓で開き、開けない時だけ知らせる
import { notify } from "@/components/k";
import { openAttachment } from "@/lib/attachments";

const opener =
  (screenId: string, guest: boolean) =>
  (id: string): void => {
    void openAttachment(id, screenId, guest).then((why) => {
      if (why) notify(why, { type: "error" });
    });
  };
export const openFileFrom = (screenId: string) => opener(screenId, false);
/** ゲストの場所（見せてもらったチケットのやり取り） */
export const openGuestFile = opener("portal", true);
