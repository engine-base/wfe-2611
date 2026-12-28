"use client";
// 「今日やること」（K-2037）の小さい小窓 4 つ：使える時間を変える・目標を選ぶ・覚えたことを直す・上げ先を変える。
//   見た目だけ（口を呼ばない）。入れた値は押した時に受け口へ渡し、値の確かめと口の呼び出しは入れ物（today-body.tsx・use-today-acts.ts）が持つ
import { useState, type ReactNode } from "react";
import { Button, Dialog, Radio, RadioGroup, TextField } from "@/components/k";
import { Note, Stack } from "@/features/V2/parts";
import { onClosed } from "@/features/V2/soon";

interface Base {
  onClose: () => void;
  /** 答えを待っている間（押す物を押せなくする） */
  busy?: boolean;
  /** 欄の下に出す訳 */
  error?: string;
}
export interface GoalChoice {
  value: string;
  label: string;
  hint?: string;
}

/** 小窓の枠：題・補足・中身・右下の押す物 1 つ */
function Small(p: Base & { title: string; subtitle?: string; go: string; onGo: () => void; children: ReactNode }) {
  return (
    <Dialog
      open
      onOpenChange={onClosed(p.onClose)}
      size="confirm"
      title={p.title}
      {...(p.subtitle ? { subtitle: p.subtitle } : {})}
      actions={
        <Button disabled={p.busy ?? false} onClick={p.onGo}>
          {p.go}
        </Button>
      }
    >
      <Stack>{p.children}</Stack>
    </Dialog>
  );
}

/** 選ぶだけの小窓（丸の選び 1 組と、押す物 1 つ） */
function ChoiceDialog(
  p: Base & {
    title: string;
    subtitle?: string;
    legend: string;
    go: string;
    choices: readonly GoalChoice[];
    value: string;
    onGo: (value: string) => void;
  },
) {
  const [value, setValue] = useState(p.value);
  return (
    <Small {...p} onGo={() => p.onGo(value)}>
      <RadioGroup legend={p.legend} name="choice" value={value} onValueChange={setValue}>
        {p.choices.map((c) => (
          <Radio key={c.value} value={c.value} {...(c.hint ? { description: c.hint } : {})}>
            {c.label}
          </Radio>
        ))}
      </RadioGroup>
      {p.error ? <Note>{p.error}</Note> : null}
    </Small>
  );
}

/** 朝の「使える時間を変える」：分で入れる */
export function CapacityDialog(p: Base & { value: string; onGo: (value: string) => void }) {
  const [value, setValue] = useState(p.value);
  return (
    <Small
      {...p}
      title="使える時間を変える"
      subtitle="今日、チケットに使える時間です"
      go="変える"
      onGo={() => p.onGo(value)}
    >
      <TextField
        label="使える時間（分）"
        name="capacity"
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        {...(p.error ? { error: p.error } : {})}
      />
    </Small>
  );
}

/** 行の「引き継いでもらう」：相手とひとこと。相手が受けるまで、担当は替わらない */
export function HandoverDialog(
  p: Base & {
    target: string;
    /** undefined＝相手を読んでいる・null＝読めなかった */
    people: readonly GoalChoice[] | null | undefined;
    onGo: (v: { to: string; word: string }) => void;
  },
) {
  const [to, setTo] = useState("");
  const [word, setWord] = useState("");
  return (
    <Small {...p} title="引き継いでもらう" subtitle={p.target} go="引き継いでもらう" onGo={() => p.onGo({ to, word })}>
      {p.people && p.people.length > 0 ? (
        <RadioGroup legend="だれに" name="to" value={to} onValueChange={setTo}>
          {p.people.map((c) => (
            <Radio key={c.value} value={c.value}>
              {c.label}
            </Radio>
          ))}
        </RadioGroup>
      ) : (
        <Note>{peopleNote(p.people)}</Note>
      )}
      <TextField label="ひとこと" name="word" required value={word} onChange={(e) => setWord(e.target.value)} />
      {p.error ? <Note>{p.error}</Note> : null}
      <Note>相手に頼みが届きます。相手が受けるまで、このチケットの担当はあなたのままです。</Note>
    </Small>
  );
}
function peopleNote(people: readonly GoalChoice[] | null | undefined): string {
  if (people === undefined) return "相手を読んでいます。";
  return people === null ? "相手を読み込めませんでした。小窓を開き直してください。" : "引き継げる相手がいません。";
}

/** 目標が決まっていないチケットの「目標を選ぶ」 */
export function GoalDialog(
  p: Base & { target: string; choices: readonly GoalChoice[]; onGo: (value: string) => void },
) {
  return <ChoiceDialog {...p} title="目標を選ぶ" subtitle={p.target} legend="どの目標に" go="決める" value="" />;
}

/** 会話のまとめの、上げる候補の「上げ先を変える」 */
export function RaiseDialog(
  p: Base & { target: string; choices: readonly GoalChoice[]; value: string; onGo: (value: string) => void },
) {
  return <ChoiceDialog {...p} title="上げ先を変える" subtitle={p.target} legend="どのグループに" go="変える" />;
}

/** 会話のまとめの、覚えたことの「直す」 */
export function LearnedDialog(
  p: Base & { title: string; note: string; onGo: (v: { title: string; note: string }) => void },
) {
  const [title, setTitle] = useState(p.title);
  const [note, setNote] = useState(p.note);
  return (
    <Small
      onClose={p.onClose}
      {...(p.busy !== undefined ? { busy: p.busy } : {})}
      title="覚えたことを直す"
      go="直す"
      onGo={() => p.onGo({ title, note })}
    >
      <TextField
        label="覚えたこと"
        name="title"
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        {...(p.error ? { error: p.error } : {})}
      />
      <TextField label="補足" name="note" value={note} onChange={(e) => setNote(e.target.value)} />
    </Small>
  );
}
