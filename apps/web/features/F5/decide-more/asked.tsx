"use client";
// 判断を仰がれた（K-2070 の下絵・D-128.34・D-128.89）：AI が途中で人に判断を聞き、人が答えると続きが動く。本体にはまだつながない。
//   答える小窓は 1 つだけ。承認待ちの行の「答える」とチケットの帯の「答える」のどちらからも同じ物を開く
import { useEffect, useId, useState, type ReactNode } from "react";
import { Band, BandLine, Button, Dialog, Radio, RadioGroup, TextArea } from "@/components/k";
import { TrailLine } from "@/features/F5/more/bands";
import type { Ask } from "./model";
import "@/features/F5/more/more.css";

/** mine＝自分が答える／others＝ほかの人の答えを待っている／resuming＝答えた後に AI が続きを作っている／made＝続きができた */
export type AskedView = "mine" | "others" | "resuming" | "made";

interface AskedBandProps {
  ask: Ask;
  view: AskedView;
  /** 答え（resuming・made） */
  answer?: string;
  onAnswer?: () => void;
  /** 答えた後の行き先のボタンなど */
  after?: ReactNode;
}

export function AskedBand({ ask, view, answer = "", onAnswer, after }: AskedBandProps) {
  if (view === "mine")
    return (
      <Band
        tone="approval"
        title={`${ask.asker}が、あなたの判断を待っています`}
        sub="答えると、続きが自動で始まります"
        acts={<Button onClick={onAnswer}>答える</Button>}
      >
        <BandLine>{ask.question}</BandLine>
      </Band>
    );
  if (view === "others")
    return (
      <Band
        tone="wait"
        title={`${ask.answerer}さんの答えを待っています`}
        sub={`${ask.asker}は、答えが届くまで止まっています`}
      >
        <BandLine>{ask.question}</BandLine>
      </Band>
    );
  const acts = after ? { acts: after } : {};
  return (
    <>
      {view === "resuming" ? (
        <Band tone="info" title={`${ask.asker}が続きを作っています`} sub="答えのとおりに進めています" {...acts} />
      ) : (
        <Band tone="ok" title="続きができました" sub={`${ask.asker}が、答えのとおりに作りました`} {...acts} />
      )}
      <TrailLine time="いま">
        {ask.answerer}の答え：{answer}（決定ログに残しました）
      </TrailLine>
    </>
  );
}

const OTHER = "other";

interface AnswerDialogProps {
  ask: Ask;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSend: (answer: string) => void;
}

/** 答える小窓：問い・AI が集めた参考・選択肢・自分の言葉 */
export function AnswerDialog({ ask, open, busy, onOpenChange, onSend }: AnswerDialogProps) {
  const [pick, setPick] = useState("");
  const [own, setOwn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const name = useId();
  useEffect(() => {
    if (!open) return;
    setPick("");
    setOwn("");
    setError(null);
  }, [open]);
  const send = () => {
    if (pick === "") return setError("答えを選んでください");
    const text = pick === OTHER ? own.trim() : (ask.options.find((o) => o.id === pick)?.label ?? "");
    if (text === "") return setError("答えを書いてください");
    onSend(text);
  };
  return (
    <Dialog
      title="判断を答える"
      target={`${ask.number} ${ask.title}`}
      description={ask.question}
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={() => onOpenChange(false)}>
            やめる
          </Button>
          <Button loading={busy} onClick={send}>
            答える
          </Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        <i className="k-more-sheetmark" hidden aria-hidden="true" />
        <section className="k-more-pending" aria-label="AI が集めた参考">
          <p>AI が集めた参考</p>
          {ask.refs.map((r) => (
            <p key={r} className="k-more-detail">
              {r}
            </p>
          ))}
        </section>
        <RadioGroup
          className="k-dialog-group"
          legend="あなたの答え"
          name={name}
          value={pick}
          onValueChange={(v) => {
            setPick(v);
            setError(null);
          }}
          disabled={busy}
          size="sm"
        >
          {ask.options.map((o) => (
            <Radio key={o.id} value={o.id} className="k-more-choice" data-choice="f5-asked">
              {o.label}
            </Radio>
          ))}
          <Radio value={OTHER} className="k-more-choice" data-choice="f5-asked">
            自分の言葉で答える
          </Radio>
        </RadioGroup>
        {pick === OTHER ? (
          <TextArea
            label="答え"
            name="answer"
            required
            rows={3}
            value={own}
            disabled={busy}
            onChange={(e) => {
              setOwn(e.target.value);
              setError(null);
            }}
          />
        ) : null}
        {error ? (
          <p className="k-err" role="alert">
            {error}
          </p>
        ) : null}
        <p className="k-more-detail">答えは、このチケットの決定ログに残ります</p>
      </div>
    </Dialog>
  );
}
