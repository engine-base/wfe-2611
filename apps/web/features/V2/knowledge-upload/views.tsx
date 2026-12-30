"use client";
// ナレッジ（作成でアップロード）の見た目だけの部品（K-2005・下絵）。入力は props だけ（口を呼ばない・ファイルは開かない）。仮の値は sample.ts。
//   決める人 2026-12-27：ナレッジの取り込みは別の画面にしない。本体の「作成」（木の「＋」＝ページかフォルダを足す）の中に
//   「ファイルをアップロードする」を置く。アップロードしたファイルは、ページの下書きとしていつもの木に並ぶ（別の一覧は持たない）。
//   木・小窓・書いている形・読む形は本体のナレッジの部品そのもの（features/F9/knowledge の KnowledgeLayout・AddDialog・PageEdit・PageView）。
//   ここで足すのは 3 つだけ：小窓の中の入口（UploadEntry）・アップロードの小窓（UploadDialog）・下書きの上の 1 行（DraftTop）
import { Upload, X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import type { Doc } from "@kaname/contracts";
import { Button, Callout, Dialog, TextLink } from "@/components/k";
import { DropZone } from "@/features/V2/drop-zone";
import { Item, List, Note, Stack } from "@/features/V2/parts";
import { onClosed } from "@/features/V2/soon";
import "./knowledge-upload.css";

/** blank＝自分で書き始めたページ（ファイル無し）／reading＝自分のAI が読んでいる／ready＝読んだ案が入っている／
 *  failed＝読めなかった／mismatch＝形式が合わない（顧客リストは台帳へ）／queued＝AI が止まっていて、読むのを待っている */
export type KuStatus = "blank" | "reading" | "ready" | "failed" | "mismatch" | "queued";
/** この下絵で足せる棚（見ている人が書ける棚） */
export type KuShelf = "company" | "me";

/** この下絵が中身を持つページ（アップロードした・書き始めた物）。draft＝まだ書き終えていない（木に「下書き」の印） */
export interface KuPage {
  id: string;
  /** 元のファイル（アップロードした物だけ） */
  file?: string | undefined;
  shelf: KuShelf;
  /** 入れた場所（フォルダの id・棚の直下は root） */
  folder: string;
  draft: boolean;
  status: KuStatus;
  title: string;
  desc: string;
  doc: Doc;
}

/** 小窓で選べる見本のファイルと、読んだ後の形 */
export interface KuPick {
  id: string;
  file: string;
  result: { status: "ready" | "failed" | "mismatch"; title?: string; desc?: string; doc?: Doc };
}

// ---------------------------------------------------------------- 「ページかフォルダを足す」の中の入口
/** 本体の小窓（AddDialog）の注の下に足す 1 行：手元のファイルから作る入口 */
export function UploadEntry({ onUpload }: { onUpload: () => void }) {
  return (
    <div className="k-v2ku-entry">
      <Note>手元のファイル（PDF・Word・画像・音声など）から作るときは、こちらから。</Note>
      <Button variant="outlined" icon={<Upload size={16} />} onClick={onUpload}>
        ファイルをアップロードする
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- 下書きの上の 1 行
export interface DraftTopProps {
  /** 自分のAIの名前（「高本のAI」） */
  ai: string;
  page: Pick<KuPage, "file" | "status">;
  /** 台帳の「リストを取り込む」の行き先（形式が合わない時） */
  recordsHref: string;
  /** 「アップロードし直す」を押した（読めなかった時） */
  onReupload: () => void;
}

function topLine(p: DraftTopProps): ReactNode {
  switch (p.page.status) {
    case "reading":
      return (
        <Callout title={`${p.ai}が読んでいます`}>
          読み終わると、題名・1 行の説明・本文に案が入ります。それまで「書き終える」は押せません。
        </Callout>
      );
    case "ready":
      return (
        <Callout title={`${p.ai}が読んで作った案です`}>
          中身を確かめて直し、「書き終える」を押すとナレッジのページになります。書き終えるまで自分だけに見えます。
        </Callout>
      );
    case "failed":
      return (
        <Callout tone="danger" title="このファイルは読めませんでした">
          字が読み取れませんでした。はっきり写った画像か、文字のファイルでアップロードし直すか、このまま自分で書いてください。{" "}
          <Button variant="outlined" size="sm" onClick={p.onReupload}>
            アップロードし直す
          </Button>
        </Callout>
      );
    case "mismatch":
      return (
        <Callout tone="warn" title="形式が合いません（顧客リスト）">
          顧客リストはナレッジのページにしません。<TextLink href={p.recordsHref}>台帳の「リストを取り込む」</TextLink>{" "}
          から、台帳の下書きにしてください。このページは「やめる」で消せます。
        </Callout>
      );
    case "queued":
      return (
        <Callout tone="warn" title="AI は止まっています">
          アップロードしたファイルは、AI が動き出してから読みます。待たずに、このまま自分で書くこともできます。
        </Callout>
      );
    default:
      return null;
  }
}

/** 下書きの画面の見出し（何の下書きか）。パンくずの終わりにも同じ字を出す */
export const draftTitle = (page: Pick<KuPage, "file">): string =>
  page.file ? `「${page.file}」をアップロードして作った下書き` : "新しいページの下書き";

/** 下書きの上の 1 行（本体の書いている形 PageEdit の notice に入れる）：何の下書きか（画面の見出し）と、読んだ結果の知らせ */
export function DraftTop(p: DraftTopProps) {
  return (
    <div className="k-v2ku-top">
      <h1 className="k-v2ku-h">{draftTitle(p.page)}</h1>
      {topLine(p)}
    </div>
  );
}

// ---------------------------------------------------------------- アップロードの小窓
export interface UploadDialogProps {
  ai: string;
  /** 入れる棚の名前（会社・自分） */
  shelf: string;
  /** 選んだファイルの名前 */
  picked: readonly { id: string; file: string }[];
  /** まだ選べるファイルが在る（見本のファイルを選び切ったら「ファイルを選ぶ」は押せない） */
  canPick: boolean;
  /** AI が止まっている（アップロードはできるが、読むのは動き出してから） */
  stopped?: boolean | undefined;
  /** 見本を選ぶ（下絵）。本体は onFiles を渡す */
  onPick?: (() => void) | undefined;
  /** 選んだ・落とした本物のファイル（渡すと、本物の選ぶ欄を置く） */
  onFiles?: ((files: File[]) => void) | undefined;
  /** 上げている間（押す物を押せない形） */
  busy?: boolean | undefined;
  /** 選べない・上げられない訳 */
  errors?: readonly string[] | undefined;
  /** 今効く上限の字 */
  limit?: string | undefined;
  onUnpick: (id: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

/** 本物の選ぶ欄：押す物が、目に見えないファイルの欄を開く（運営の「DPA の雛形」の小窓も使う・K-2063：1 つだけ・種類を絞る） */
export function FilePick({
  disabled,
  onFiles,
  label = "アップロードするファイル",
  accept,
  multiple = true,
}: {
  disabled: boolean;
  onFiles: (files: File[]) => void;
  label?: string;
  accept?: string;
  multiple?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="outlined" disabled={disabled} onClick={() => input.current?.click()}>
        ファイルを選ぶ
      </Button>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        {...(accept ? { accept } : {})}
        hidden
        aria-label={label}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          onFiles(files);
        }}
      />
    </>
  );
}

/** ファイルをアップロードする小窓（落とす所は台帳の小窓と同じ部品）。押すと閉じ、ファイルごとにページの下書きが木に増える */
export function UploadDialog(p: UploadDialogProps) {
  return (
    <Dialog
      open
      onOpenChange={onClosed(p.onClose)}
      size="connect"
      title="ファイルをアップロードする"
      target={`${p.shelf}の棚`}
      actions={
        <>
          <Button variant="outlined" disabled={p.busy} onClick={p.onClose}>
            やめる
          </Button>
          <Button loading={p.busy} disabled={p.picked.length === 0} onClick={p.onSubmit}>
            アップロードする
          </Button>
        </>
      }
    >
      <Stack>
        <DropZone
          title="ここにファイルを落とす、または選ぶ"
          note="PDF・Word・Excel・画像・メール・音声など、形式は問いません"
          onFiles={p.canPick ? p.onFiles : undefined}
        >
          {p.onFiles ? (
            <FilePick disabled={!p.canPick} onFiles={p.onFiles} />
          ) : (
            <Button variant="outlined" disabled={!p.canPick} onClick={p.onPick}>
              ファイルを選ぶ
            </Button>
          )}
        </DropZone>
        {p.limit ? <Note>{p.limit}</Note> : null}
        {p.errors && p.errors.length > 0 ? (
          <div role="alert">
            {p.errors.map((e, i) => (
              <p key={`${i}:${e}`} className="k-err">
                {e}
              </p>
            ))}
          </div>
        ) : null}
        {p.picked.length > 0 ? (
          <div className="k-v2ku-picked">
            <List label="選んだファイル">
              {p.picked.map((f) => (
                <Item
                  key={f.id}
                  title={f.file}
                  side={
                    <Button
                      variant="ghost"
                      disabled={p.busy}
                      size="sm"
                      aria-label={`「${f.file}」を外す`}
                      icon={<X size={16} />}
                      onClick={() => p.onUnpick(f.id)}
                    />
                  }
                />
              ))}
            </List>
          </div>
        ) : null}
        <Note>
          {p.stopped
            ? "AI は止まっています。アップロードしたファイルはページの下書きになり、AI が動き出してから読みます。"
            : `ファイルごとにページの下書きができ、${p.ai}が読んで案を入れます。書き終えるまで自分だけに見えます。`}
        </Note>
      </Stack>
    </Dialog>
  );
}
