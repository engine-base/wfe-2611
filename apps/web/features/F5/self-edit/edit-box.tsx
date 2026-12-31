"use client";
// 「成果物を直す」面（下絵 selfedit-*・K-743）。承認待ちの間（self-edit.tsx）と、作業中に戻した後（back-edit.tsx・K-2069）が同じ面を使う。
//   開いたら字の欄に焦点を置く。空・空白だけの字は保存を押せない。字は書いたとおり（削らない）。口は呼ばない
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/k";

const heading = (v: number) => `成果物を直す（版 ${v} をもとに）`;
/** 前後の空白（半角・全角・タブ・改行）だけの字は送らない（口の 422 は最後の砦） */
export const isBlank = (s: string): boolean => s.replace(/[\s　]/g, "") === "";

/** 成果物の 1 つの版 */
export interface ArtifactText {
  version: number;
  text: string;
}
/** 読んである版と、この画面で保存した版の新しい方。保存の後の読み直しが届く前に開き直しても、前の版の字から直させない（K-2072） */
export const newerOf = (read: ArtifactText | null, saved: ArtifactText | null): ArtifactText | null =>
  saved && saved.version > (read?.version ?? 0) ? { version: saved.version, text: saved.text } : read;

/** 口が答えた後にする読み直し。答えが来たら「保存しています」は終わりなので、読み直しは待たせずにその後で走らせる
 *  （含めると、読み直しの間に開き直した面が保存中のままになり、押した保存も黙って捨てられる・K-2072） */
export type AfterSave = (() => Promise<unknown>) | null;

export interface EditBoxProps {
  baseVersion: number;
  text: string;
  saving: boolean;
  /** 先に別の画面で直されていた：保存を押せない */
  stale: boolean;
  /** 面の下の 1 文（空なら出さない） */
  note: string;
  onText: (text: string) => void;
  onSave: () => void;
  onQuit: () => void;
}

export function EditBox({ baseVersion, text, saving, stale, note, onText, onSave, onQuit }: EditBoxProps): ReactNode {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <section aria-label="成果物を直す" className="k-more-edit">
      <h3>{heading(baseVersion)}</h3>
      <textarea
        ref={box}
        className="k-input"
        aria-label="成果物の字"
        rows={5}
        value={text}
        readOnly={saving}
        onChange={(e) => onText(e.target.value)}
      />
      <div className="k-more-edit-acts">
        <Button loading={saving} disabled={stale || isBlank(text)} onClick={onSave}>
          直して保存する
        </Button>
        <Button variant="outlined" disabled={saving} onClick={onQuit}>
          やめる
        </Button>
        {note ? <span className="k-more-edit-note">{note}</span> : null}
      </div>
    </section>
  );
}
