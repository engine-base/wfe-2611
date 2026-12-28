"use client";
// K-682 書いている画面の差し込み口（K-683 が中身を書き替えた・名前と props は K-682 のまま）。
//   書いている画面にするのは：いま「直す」を押した（editing）・まだ 1 度も書き終えていない（state=draft）・書きかけが口に在る（draft）。
//   どれでもなければ children（読む形）。URL には持たない（K-682 の決め）
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useNotify } from "@/components/k";
import type { PageAnswer } from "./shape";
import { UploadPanel, UploadWatch } from "./upload-panel";
import { statusOf } from "./upload-shape";
import { useReloadKnowledge } from "./use-knowledge";
import { targetOfPage } from "./use-tree-ops";
import { WritingPage } from "./writing-page";

export interface WritingSlotProps {
  page: PageAnswer;
  editing: boolean;
  setEditing: (on: boolean) => void;
  children: ReactNode;
}

/** 書いている画面にするか */
export function isWriting(page: PageAnswer, editing: boolean): boolean {
  return editing || page.state === "draft" || Boolean(page.draft);
}

export function WritingSlot({ page, editing, setEditing, children }: WritingSlotProps): ReactNode {
  const router = useRouter();
  const notify = useNotify();
  const reload = useReloadKnowledge(page.id);
  const [reuploadOf, setReuploadOf] = useState<string | null>(null);
  if (!isWriting(page, editing)) return children;
  const go = (href: string): void => router.push(href as Route);
  // 案が入ったら欄を作り直す（K-2034）。人が先に書いていた時は口が案を捨てるので、ready にならず書いた物が残る
  const filled = statusOf(page.upload) === "ready";
  return (
    <>
      <WritingPage
        key={`${page.id}:${filled ? "filled" : "open"}`}
        page={page}
        setEditing={setEditing}
        go={go}
        notify={(text) => notify(text)}
        onReupload={() => setReuploadOf(page.id)}
      />
      {page.upload ? <UploadWatch key={page.id} page={page} /> : null}
      {reuploadOf === page.id ? (
        <UploadPanel
          target={targetOfPage(page)}
          folder={page.place.folder_id ?? undefined}
          shelfName={page.place.shelf_name}
          go={go}
          reloadTree={() => reload({ tree: true })}
          onClose={() => setReuploadOf(null)}
        />
      ) : null}
    </>
  );
}
