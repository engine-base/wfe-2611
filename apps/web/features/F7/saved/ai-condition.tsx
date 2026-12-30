"use client";
// ことばで探す（K-2070 の下絵）：ことばを入れて「条件にする」を押すと、下の条件の行に案が入る。直してから「この条件で見る」で当てる。
//   本体の一覧にはまだつながない（ConditionBuilder に ai を渡さない間は、今の押せない箱のまま）。案は条件の行に入れるだけで、勝手には絞らない
import { useId } from "react";
import { Button } from "@/components/k";
import "./saved.css";

export type AiConditionState =
  | { kind: "idle" }
  | { kind: "thinking" }
  /** 案を条件の行に入れた。skipped＝条件にできなかったことば */
  | { kind: "filled"; skipped: readonly string[] }
  | { kind: "none" }
  | { kind: "failed" };

interface Props {
  text: string;
  onText: (text: string) => void;
  state: AiConditionState;
  onAsk: () => void;
  /** 考えている途中でやめる */
  onStop: () => void;
}

function noteOf(state: AiConditionState): string | null {
  switch (state.kind) {
    case "idle":
      return null;
    case "thinking":
      return "ことばから条件を組んでいます";
    case "filled": {
      const skipped = state.skipped.map((w) => `「${w}」`).join("");
      return `下に条件の案を入れました。直してから「この条件で見る」を押してください${skipped ? `。${skipped}は条件にできなかったので、入れていません` : ""}`;
    }
    case "none":
      return "条件にできることばが見つかりませんでした。担当者・状態・種別・期限のことばを入れてください（例：鈴木さんの今週期限）";
    case "failed":
      return "AI から答えが返りませんでした。PC が開いているかを確かめて、もう一度「条件にする」を押してください";
  }
}

export function AiConditionBox({ text, onText, state, onAsk, onStop }: Props) {
  const noteId = useId();
  const thinking = state.kind === "thinking";
  const note = noteOf(state);
  const failed = state.kind === "failed";
  return (
    <>
      <form
        className="k-f7-saved-ai"
        aria-label="ことばで探す"
        onSubmit={(e) => {
          e.preventDefault();
          if (!thinking && text.trim()) onAsk();
        }}
      >
        <span className="k-f7-saved-ai-mark" aria-hidden="true">
          AI
        </span>
        <input
          className="k-input k-f7-saved-ai-text"
          type="text"
          aria-label="探したいことば"
          placeholder="例：鈴木さん担当で今週期限、終わってないもの"
          value={text}
          readOnly={thinking}
          aria-describedby={note ? noteId : undefined}
          onChange={(e) => onText(e.target.value)}
        />
        <Button type="submit" size="sm" variant="outlined" loading={thinking} disabled={!text.trim()}>
          条件にする
        </Button>
        {thinking ? (
          <Button size="sm" variant="ghost" onClick={onStop}>
            やめる
          </Button>
        ) : null}
      </form>
      {note ? (
        <p
          id={noteId}
          className={failed ? "k-f7-saved-cond-error" : "k-f7-saved-note"}
          role={failed ? "alert" : "status"}
        >
          {note}
        </p>
      ) : null}
    </>
  );
}
