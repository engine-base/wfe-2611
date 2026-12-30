"use client";
// ファイルの札・選ぶ・落とす・貼り付ける・付いた物（K-2066）。会話の書く欄・チケットのやり取り・チケットを作る面と本文のどれも、この部品だけを使う。
//   上げている間の進み・取り消す・外す・もう一度上げる・付けられなかった訳の出し方は、ここで 1 つに決まる。動きは use-files.ts
import { FileText, Image as ImageIcon, Paperclip, RefreshCw, X } from "lucide-react";
import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode, type RefObject } from "react";
import { Button } from "../button";
import type { TalkFileRef } from "./model";
import type { TalkFile, TalkFiles } from "./use-files";
import "./talk.css";

function noteOf(f: TalkFile): string | null {
  if (f.state === "error") return f.reason ?? "上げられませんでした";
  if (f.state !== "up") return null;
  return f.rate === undefined ? "上げています…" : `上げています… ${Math.floor(f.rate * 100)}%`;
}

export function FileChip({ f, onDrop, onAgain }: { f: TalkFile; onDrop: () => void; onAgain: () => void }) {
  const note = noteOf(f);
  return (
    <li className="k-aitalk-file" data-state={f.state}>
      {f.preview ? <img src={f.preview} alt="" /> : <Paperclip size={16} aria-hidden="true" />}
      <span>
        <b>{f.name}</b>
        {note ? <small role={f.state === "error" ? "alert" : "status"}>{note}</small> : null}
      </span>
      {f.state === "error" && f.retry ? (
        <button type="button" className="k-aitalk-icon" aria-label={`${f.name}をもう一度上げる`} onClick={onAgain}>
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="k-aitalk-icon"
        aria-label={f.state === "up" ? `${f.name}を上げるのをやめる` : `${f.name}を外す`}
        onClick={onDrop}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

/** 付けた資料の札の並びと、付けられなかった訳。何も無ければ出さない */
export function FileChips({ up }: { up: TalkFiles }) {
  return (
    <>
      {up.files.length > 0 ? (
        <ul aria-label="付けた資料">
          {up.files.map((f) => (
            <FileChip key={f.key} f={f} onDrop={() => up.drop(f.key)} onAgain={() => up.again(f.key)} />
          ))}
        </ul>
      ) : null}
      {up.reading ? (
        <p className="k-aitalk-reading" role="status">
          ファイルを確かめています…
        </p>
      ) : null}
      {up.refused.map((t) => (
        <p key={t} className="k-aitalk-why" role="alert">
          {t}
        </p>
      ))}
    </>
  );
}

/** 会話の欄の外（やり取り・作る面・本文）に置く時の札の並び */
export function FilesBox({ up }: { up: TalkFiles }) {
  if (up.files.length === 0 && up.refused.length === 0 && !up.reading) return null;
  return (
    <div className="k-files k-aitalk-with">
      <FileChips up={up} />
    </div>
  );
}

/** 選ぶ窓。見えない欄なので、押す物（onClick で input.current?.click()）を別に置く */
export function FileInput({
  up,
  input,
  label = "資料・画像を選ぶ",
}: {
  up: { rule: TalkFiles["rule"]; add: (list: readonly File[]) => unknown };
  input: RefObject<HTMLInputElement | null>;
  label?: string;
}) {
  return (
    <input
      ref={input}
      type="file"
      multiple
      hidden
      aria-label={label}
      {...(up.rule.accept.length > 0 ? { accept: up.rule.accept.join(",") } : {})}
      onChange={(e) => {
        up.add([...(e.target.files ?? [])]);
        e.target.value = "";
      }}
    />
  );
}

export interface FileDropProps {
  onDragOver: (e: DragEvent) => void;
  onDragLeave: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
}
/** 落として付ける（on が偽なら受けない）。drag は、今ファイルを持って上に来ているか */
export function useFileDrop(on: boolean, add: TalkFiles["add"]): { drag: boolean; props: FileDropProps } {
  const [drag, setDrag] = useState(false);
  return {
    drag,
    props: {
      onDragOver: (e) => {
        if (!on || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      },
      onDragLeave: () => setDrag(false),
      onDrop: (e) => {
        setDrag(false);
        if (!on || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        add([...e.dataTransfer.files]);
      },
    },
  };
}
/** 貼り付けた物の中のファイル。表計算や文書から写した字には、同じ物の画像も一緒に入っているので、字のほうを使う（ファイルは無い事にする） */
export function filesIn(data: Pick<DataTransfer, "files" | "getData">): File[] {
  const words = data.getData("text/plain").trim() !== "" && data.getData("text/html") !== "";
  return words ? [] : [...data.files];
}
export const pastedFiles = (e: ClipboardEvent): File[] => filesIn(e.clipboardData);

/** 「ファイルをここに置くか、貼り付ける」の枠（作る面・本文）。下に付けた物の札が並ぶ。children は枠の上に置く物（もう付いている物） */
export function FileArea({ up, className, children }: { up: TalkFiles; className: string; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const drop = useFileDrop(true, up.add);
  return (
    <div className="k-files-area">
      {children}
      <FilesBox up={up} />
      <div
        className={className}
        role="group"
        aria-label="ファイルを置く"
        data-on="true"
        data-drag={drop.drag || undefined}
        // 貼り付けを受けるために焦点を受ける（中のボタンに焦点が在る時も、ここまで届く）
        tabIndex={0}
        {...drop.props}
        onPaste={(e) => {
          const list = pastedFiles(e);
          if (list.length === 0) return;
          e.preventDefault();
          up.add(list);
        }}
      >
        ファイルをここに置くか、貼り付ける
        <Button type="button" variant="outlined" size="sm" onClick={() => input.current?.click()}>
          ファイルを選ぶ
        </Button>
        <FileInput up={up} input={input} />
      </div>
    </div>
  );
}

export interface SentFilesProps {
  files: readonly TalkFileRef[];
  onOpen?: ((id: string) => void) | undefined;
  /** 外す（本文に付いた物だけ） */
  onRemove?: ((id: string, name: string) => void) | undefined;
  /** 外している途中の物 */
  removing?: string | null | undefined;
}
/** もう付いている物。押すと開く */
export function SentFiles({ files, onOpen, onRemove, removing }: SentFilesProps) {
  if (files.length === 0) return null;
  return (
    <ul className="k-aitalk-sent" aria-label="付けた資料">
      {files.map((f, i) => {
        const Icon = f.image ? ImageIcon : FileText;
        const { id } = f;
        const inner = (
          <>
            {f.preview ? <img src={f.preview} alt="" /> : <Icon size={14} aria-hidden="true" />}
            {f.name}
          </>
        );
        return (
          <li key={id ?? `${f.name}${i}`}>
            {id && onOpen ? (
              <button type="button" className="k-aitalk-open" aria-label={`${f.name}を開く`} onClick={() => onOpen(id)}>
                {inner}
              </button>
            ) : (
              inner
            )}
            {id && onRemove ? (
              <button
                type="button"
                className="k-aitalk-icon"
                aria-label={`${f.name}を外す`}
                disabled={removing === id}
                onClick={() => onRemove(id, f.name)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
/** 会話の欄の外に置く時の、もう付いている物 */
export function SentFilesBox(p: SentFilesProps) {
  if (p.files.length === 0) return null;
  return (
    <div className="k-files">
      <SentFiles {...p} />
    </div>
  );
}
