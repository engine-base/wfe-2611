"use client";
// AI と会話する欄（K-2052）の会話の行。言った言葉・返事・作業中・許可の問い・知らせを、どの場所でも同じ形で出す
import { Check, CircleDashed, Copy, LoaderCircle, Pencil, RefreshCw, Shield } from "lucide-react";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ReplyText } from "@/components/ai/reply-text";
import { KanameLoading } from "../brand-loading";
import { Button } from "../button";
import { notify } from "../notice";
import { SentFiles } from "./files";
import { useSmoothText, useTouch } from "./hooks";
import type { TalkFileRef, TalkItem, TalkPhase, TalkPort, TalkStep } from "./model";
import { enterDoes, spent } from "./rules";

type Of<K extends TalkItem["kind"]> = Extract<TalkItem, { kind: K }>;
export type RowActs = Pick<TalkPort, "onRetry" | "onAnswer" | "onOpenFile"> & {
  onAgain: ((id: string) => void) | undefined;
  onEdit: ((id: string, text: string) => void) | undefined;
};

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 2000);
    return () => window.clearTimeout(t);
  }, [done]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
    } catch {
      notify("写せませんでした。字を選んで写してください", { type: "error" });
    }
  };
  return (
    <button type="button" className="k-aitalk-act" onClick={() => void copy()}>
      {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span aria-live="polite">{done ? "写しました" : "写す"}</span>
    </button>
  );
}

function ActButton({ icon, onClick, children }: { icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="k-aitalk-act" onClick={onClick}>
      {icon}
      {children}
    </button>
  );
}

function EditBox({ text, onDone, onCancel }: { text: string; onDone: (t: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(text);
  const area = useRef<HTMLTextAreaElement>(null);
  const touch = useTouch();
  useEffect(() => area.current?.focus(), []);
  const ok = value.trim() !== "" && value.trim() !== text.trim();
  return (
    <div className="k-aitalk-edit">
      <textarea
        ref={area}
        aria-label="言葉を書き直す"
        value={value}
        enterKeyHint={touch ? "enter" : "send"}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          const composing = e.nativeEvent.isComposing || e.keyCode === 229;
          if (e.key === "Escape" && !composing) return onCancel();
          const does = enterDoes({
            key: e.key,
            shift: e.shiftKey,
            mod: e.metaKey || e.ctrlKey,
            composing,
            touch,
          });
          if (does !== "send") return;
          e.preventDefault();
          if (ok) onDone(value.trim());
        }}
      />
      <div>
        <Button size="sm" variant="outlined" onClick={onCancel}>
          やめる
        </Button>
        <Button size="sm" disabled={!ok} onClick={() => onDone(value.trim())}>
          書き直して送る
        </Button>
      </div>
    </div>
  );
}

function Mine({ m, acts, still }: { m: Of<"me">; acts: RowActs; still: boolean }) {
  const [edit, setEdit] = useState(false);
  if (edit)
    return (
      <EditBox
        text={m.text}
        onCancel={() => setEdit(false)}
        onDone={(t) => {
          setEdit(false);
          acts.onEdit?.(m.id, t);
        }}
      />
    );
  return (
    <>
      {m.above ? <p className="k-aitalk-above">{m.above}</p> : null}
      {m.files?.length ? <SentFiles files={m.files} onOpen={acts.onOpenFile} /> : null}
      <div className="k-aitalk-bubble" data-failed={m.failed !== undefined || undefined}>
        {m.text}
      </div>
      {m.failed !== undefined ? (
        <p className="k-aitalk-failed" role="alert">
          送れませんでした。{m.failed}
          {acts.onRetry ? (
            <Button size="sm" variant="outlined" onClick={() => acts.onRetry?.(m.id)}>
              もう一度送る
            </Button>
          ) : null}
        </p>
      ) : (
        <div className="k-aitalk-acts">
          {m.time ? <time>{m.time}</time> : null}
          <CopyButton text={m.text} />
          {acts.onEdit && still ? (
            <ActButton icon={<Pencil size={14} aria-hidden="true" />} onClick={() => setEdit(true)}>
              書き直す
            </ActButton>
          ) : null}
        </div>
      )}
    </>
  );
}

function Reply({ m, acts, still, last }: { m: Of<"ai">; acts: RowActs; still: boolean; last: boolean }) {
  const live = m.live === true;
  const text = useSmoothText(m.text, live);
  return (
    <>
      {m.did ? (
        <p className="k-aitalk-did">
          <Check size={14} aria-hidden="true" />
          {m.did}
        </p>
      ) : null}
      <div className="k-aitalk-reply" data-live={live || undefined}>
        <ReplyText text={text} streaming={live} />
      </div>
      {m.cut ? <p className="k-aitalk-cut">{m.cut}</p> : null}
      {live ? null : (
        <div className="k-aitalk-acts" data-last={last || undefined}>
          <CopyButton text={m.text} />
          {acts.onAgain && still && last ? (
            <ActButton icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => acts.onAgain?.(m.id)}>
              もう一度
            </ActButton>
          ) : null}
          {m.time ? <time>{m.time}</time> : null}
        </div>
      )}
    </>
  );
}

/** 経った時間は、届いた値から画面の側で 1 秒ずつ進める */
function useSpent(ms: number | undefined): string | null {
  const [add, setAdd] = useState(0);
  useEffect(() => {
    if (ms === undefined) return;
    const from = Date.now();
    setAdd(0);
    const t = window.setInterval(() => setAdd(Date.now() - from), 1000);
    return () => window.clearInterval(t);
  }, [ms]);
  return ms === undefined ? null : spent(ms + add);
}
const STEP: Record<TalkStep["state"], { icon: ReactNode; read: string }> = {
  done: { icon: <Check size={14} aria-hidden="true" />, read: "済み" },
  now: { icon: <LoaderCircle size={14} aria-hidden="true" />, read: "いま" },
  todo: { icon: <CircleDashed size={14} aria-hidden="true" />, read: "まだ" },
};
function Working({ m }: { m: Of<"work"> }) {
  const time = useSpent(m.ms);
  return (
    <div className="k-aitalk-work">
      <p>
        <KanameLoading />
        <span className="k-aitalk-work-text">{m.text}</span>
        {time ? <time>{time}</time> : null}
      </p>
      {m.steps?.length ? (
        <ol aria-label="手順">
          {m.steps.map((s, i) => (
            <li key={`${i}:${s.text}`} data-state={s.state}>
              {STEP[s.state].icon}
              {s.text}
              <span className="sr-only">（{STEP[s.state].read}）</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

const ANSWERED: Record<Exclude<Of<"ask">["state"], "open">, string> = {
  once: "今回だけ許可しました",
  always: "いつも許可にしました",
  denied: "許可しませんでした",
  expired: "答えが無かったので、実行せずに止めました",
};
function Ask({ m, acts }: { m: Of<"ask">; acts: RowActs }) {
  const [said, setSaid] = useState(false);
  const say = (a: "once" | "always" | "deny") => {
    if (said) return;
    setSaid(true);
    acts.onAnswer?.(m.id, a);
  };
  if (m.state !== "open")
    return (
      <p className="k-aitalk-note">
        {m.title}：{ANSWERED[m.state]}
      </p>
    );
  return (
    <div className="k-aitalk-ask" role="group" aria-label="許可の問い">
      <p>
        <Shield size={16} aria-hidden="true" />
        <b>{m.title}</b>
      </p>
      {m.detail ? <pre>{m.detail}</pre> : null}
      <div>
        <Button size="sm" disabled={said || !acts.onAnswer} onClick={() => say("once")}>
          今回だけ許可
        </Button>
        <Button size="sm" variant="outlined" disabled={said || !acts.onAnswer} onClick={() => say("always")}>
          {m.always ? `${m.always}はいつも許可` : "いつも許可"}
        </Button>
        <Button size="sm" variant="ghost" disabled={said || !acts.onAnswer} onClick={() => say("deny")}>
          許可しない
        </Button>
      </div>
    </div>
  );
}

interface RowProps {
  item: TalkItem;
  acts: RowActs;
  still: boolean;
  last: boolean;
}
function Row({ item, acts, still, last }: RowProps) {
  if (item.kind === "me") return <Mine m={item} acts={acts} still={still} />;
  if (item.kind === "ai") return <Reply m={item} acts={acts} still={still} last={last} />;
  if (item.kind === "work") return <Working m={item} />;
  if (item.kind === "ask") return <Ask m={item} acts={acts} />;
  if (item.kind === "card") return <>{item.node}</>;
  if (item.kind === "day") return <p className="k-aitalk-day">{item.text}</p>;
  return <p className="k-aitalk-note">{item.text}</p>;
}
/** 画面は字が届くたびに行を作り直すので、中身が同じ行は描き直さない（画面が持つ箱は中身を比べられないので毎回描く） */
function sameRow(a: RowProps, b: RowProps): boolean {
  if (a.acts !== b.acts || a.still !== b.still || a.last !== b.last) return false;
  if (a.item === b.item) return true;
  if (a.item.kind !== b.item.kind || a.item.kind === "card") return false;
  const was = Object.entries(a.item);
  const now = new Map<string, unknown>(Object.entries(b.item));
  return was.length === now.size && was.every(([k, v]) => now.has(k) && sameValue(v, now.get(k)));
}
/** 付いた資料の並びは読むたびに作り直されるので、中の id と名前で比べる */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return (a as TalkFileRef[]).every((f, i) => {
    const o = (b as TalkFileRef[])[i];
    return f.id !== undefined && f.id === o?.id && f.name === o.name && f.preview === o.preview;
  });
}
const RowMemo = memo(Row, sameRow);

/** 読み上げは、字が増えるたびでなく様子が変わった時だけ */
function stateWords(items: readonly TalkItem[], phase: TalkPhase): string {
  const last = items.at(-1);
  if (phase === "stopping") return "止めています";
  if (last?.kind === "ask" && last.state === "open") return "許可を待っています";
  if (last?.kind === "work") return last.text;
  if (last?.kind === "ai") return last.live ? "返事を書いています" : "返事が届きました";
  return "";
}

export function TalkThread({ items, phase, acts }: { items: readonly TalkItem[]; phase: TalkPhase; acts: RowActs }) {
  const lastAi = items.filter((i) => i.kind === "ai").at(-1)?.id;
  const still = phase === "idle";
  return (
    <>
      <ol className="k-aitalk-rows" aria-label="会話">
        {items.map((i) => (
          <li key={i.id} data-row={i.id} data-kind={i.kind}>
            <RowMemo item={i} acts={acts} still={still} last={i.id === lastAi} />
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {stateWords(items, phase)}
      </p>
    </>
  );
}
