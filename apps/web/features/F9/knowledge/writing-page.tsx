"use client";
// K-683 書いている画面。部品 PageEdit（page-views.tsx）に値と関数を渡す。状態と口は use-page-writing.ts、
//   書き終えるの前の小窓は差し込み口（publish-gate.tsx）、やめるの確かめと 401 の帯は write-dialogs.tsx。外枠・木は入れ物（K-682）のまま
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Doc } from "@kaname/contracts";
import { NoticeBox, errorText } from "@/components/k";
import { DraftTop } from "@/features/V2/knowledge-upload/views";
import { mayTakeFocus } from "@/lib/focus-claim";
import { PageEdit } from "./page-views";
import { usePublishGate } from "./publish-gate";
import { placeOf, type PageAnswer } from "./shape";
import { useAiName } from "./upload-panel";
import { statusOf } from "./upload-shape";
import { usePageWriting, type SavedKind } from "./use-page-writing";
import { DiscardDialog, DiscardPageDialog, LoginLostBand } from "./write-dialogs";

const EDIT_SEL = 'article[aria-label="ページを書いている"]';
const JST_TIME = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** 印の字（保存の前は口に在る下書きの時刻） */
export function savedLabel(kind: SavedKind, at: string | null): string {
  if (kind === "saving") return "保存しています…";
  if (kind === "failed") return "自動で保存できませんでした";
  if (!at) return "";
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : `自動で保存しました（${JST_TIME.format(d)}）`;
}

/** 開いたとき本文に焦点を置く（本文の部品は遅れて読まれるので、出てくるまで待つ）。
 *   待つ間に人が題名・説明などへ焦点を置いていたら奪わない（打っている途中の字が本文に入るため・K-1615） */
function useFocusBody(): void {
  useEffect(() => {
    const find = () => document.querySelector<HTMLElement>(`${EDIT_SEL} [role="textbox"][aria-label="本文"]`);
    const focus = (el: HTMLElement): void => {
      if (mayTakeFocus(document.activeElement, EDIT_SEL)) el.focus();
    };
    const now = find();
    if (now) {
      focus(now);
      return;
    }
    const obs = new MutationObserver(() => {
      const el = find();
      if (!el) return;
      obs.disconnect();
      focus(el);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);
}

/** アップロードで作った下書きの上の 1 行（K-2034）。人が先に書き始めていたら、読んでいる間の「待つ」知らせは出さない */
function UploadTop({ page, written, onReupload }: { page: PageAnswer; written: boolean; onReupload: () => void }) {
  const ai = useAiName();
  const status = statusOf(page.upload);
  return (
    <DraftTop
      ai={ai}
      page={{ file: page.upload?.file_name, status: status === "reading" && written ? "blank" : status }}
      recordsHref="/records"
      onReupload={onReupload}
    />
  );
}

export interface WritingPageProps {
  page: PageAnswer;
  setEditing: (on: boolean) => void;
  go: (href: string) => void;
  notify: (text: string) => void;
  /** 「アップロードし直す」を押した（K-2034） */
  onReupload: () => void;
}

export function WritingPage({ page, setEditing, go, notify, onReupload }: WritingPageProps) {
  const gate = usePublishGate();
  const path = usePathname();
  const w = usePageWriting({ page, gate, setEditing, go, notify });
  const { st } = w;
  useFocusBody();
  useEffect(() => {
    if (st.focusTitle) document.querySelector<HTMLElement>(`${EDIT_SEL} input[name="kn_title"]`)?.focus();
  }, [st.focusTitle]);

  // 自分のAI が読んでいる間は、題名と説明を読むだけにする（読み終わった案と入れ替わるため）。待つ間に人が書き始めていたら止めない
  const [written, setWritten] = useState(false);
  const locked = statusOf(page.upload) === "reading" && !written;
  const changeText = (field: "title" | "desc") => (v: string) => {
    setWritten(true);
    w.change(field, v);
  };

  const box = st.loginLost ? (
    <LoginLostBand next={path ?? "/knowledge"} />
  ) : st.box ? (
    <NoticeBox>{errorText(st.box.code).entry.message}</NoticeBox>
  ) : null;
  const notice = page.upload ? (
    <>
      <UploadTop page={page} written={written} onReupload={onReupload} />
      {box}
    </>
  ) : (
    box
  );
  const dialogProps = {
    busy: st.dialogBusy,
    errorCode: st.dialogBox,
    onKeep: w.keepWriting,
    onDiscard: () => void w.discard(),
  };
  return (
    <>
      <PageEdit
        place={placeOf(page)}
        title={st.fields.title}
        desc={st.fields.desc}
        doc={st.fields.doc}
        saved={locked ? "" : savedLabel(st.saved, st.savedAt)}
        savedKind={st.saved}
        titleError={st.titleError}
        busy={st.busy}
        doneDisabled={st.conflict || locked}
        notice={notice}
        onTitle={locked ? undefined : changeText("title")}
        onDesc={locked ? undefined : changeText("desc")}
        onDoc={(d: Doc) => w.change("doc", d)}
        onCancel={w.cancel}
        onFinish={() => void w.finish()}
      />
      <DiscardDialog open={st.dialog === "discard"} {...dialogProps} />
      <DiscardPageDialog open={st.dialog === "discard-page"} {...dialogProps} />
      {gate.dialog}
    </>
  );
}
