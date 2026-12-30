"use client";
// 本文に付いているファイル（K-2066）。読む形は一覧（押すと開く）、直す形は外すと足す枠も出す。
//   本文の中に置いた画像は本文に出ているので、一覧には並べない（外すのは本文から消す）
import { useState } from "react";
import type { Doc } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { openFileFrom } from "@/components/ai/open-file";
import { Confirm, notify } from "@/components/k";
import { errorCodeOf } from "@/components/k/error-of";
import { FileArea, SentFilesBox, type TalkFiles } from "@/components/k/talk";
import { imageIds } from "@/features/F4/doc/editor";
import { call } from "@/lib/api/call";
import { fileRefs, type AttachmentView } from "@/lib/attachments";

const openFile = openFileFrom("tickets");
export const REMOVE_FAILED = "ファイルを外せませんでした。もう一度押してください";

/** 一覧に並べる物（本文の中の画像を除く） */
export function listedFiles(list: readonly AttachmentView[] | null | undefined, doc: unknown) {
  const inBody = new Set(imageIds(doc));
  return fileRefs(list).filter((f) => !inBody.has(f.id));
}

/** 読む形 */
export function BodyFileList({ list, doc }: { list: readonly AttachmentView[] | null | undefined; doc: unknown }) {
  return <SentFilesBox files={listedFiles(list, doc)} onOpen={openFile} />;
}

/** 直す形：付いている物（外せる）と、足す枠 */
export function BodyFilesEdit({
  ticketId,
  list,
  doc,
  up,
  reload,
}: {
  ticketId: string;
  list: readonly AttachmentView[] | null | undefined;
  /** いま保存されている本文（書きかけの本文から画像を消しても、保存するまでは一覧に出さない） */
  doc: Doc;
  up: TalkFiles;
  reload: () => Promise<void>;
}) {
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async (id: string): Promise<void> => {
    setBusy(true);
    const r = await call("removeTicketAttachment", {
      params: { id: ticketId, attachment_id: id },
      screenId: "tickets",
      keepOn401: true,
    }).catch(() => null);
    // もう外れている物（404）は、読み直して一覧から消す
    if (r && (r.ok || r.status === 404)) await reload();
    else notify((r && CATALOG[errorCodeOf(r)]?.message) || REMOVE_FAILED, { type: "error" });
    setBusy(false);
    setAsking(null);
  };
  return (
    <>
      <FileArea up={up} className="k-create-drop">
        <SentFilesBox
          files={listedFiles(list, doc)}
          onOpen={openFile}
          onRemove={(id, name) => setAsking({ id, name })}
          removing={busy ? asking?.id : null}
        />
      </FileArea>
      <Confirm
        open={asking !== null}
        onOpenChange={(open) => (open ? undefined : setAsking(null))}
        title="ファイルを外しますか"
        description={`「${asking?.name ?? ""}」を、このチケットから外します。`}
        caution={["外すと元に戻せません"]}
        confirmLabel="外す"
        busy={busy}
        onConfirm={() => {
          if (asking) void remove(asking.id);
        }}
      />
    </>
  );
}
