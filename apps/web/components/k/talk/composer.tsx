"use client";
// AI と会話する欄（K-2052）の書く欄。どの場所でも同じ動き：
//   Enter で送る・Shift＋Enter で改行（変換を決める Enter では送らない）。スマホの Enter は改行で、送るのはボタン
//   送れない時は、押した時に訳を 1 文で出す。書いた字は消さない
//   使える働き（tools）だけを出す。欄が狭い所では「＋」の中へまとめる
import { ArrowUp, AtSign, Bot, Eye, Gauge, Mic, Paperclip, Plus, RefreshCw, Shield, Square, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent, ReactNode } from "react";
import { mentionCandidates } from "@/components/ai/mention-pick";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../menu";
import { useTalkFiles, useTouch, useVoice, type TalkFile, type TalkFiles, type TalkVoice } from "./hooks";
import type { TalkChoice, TalkPort, TalkTools } from "./model";
import { ChoicePick, PickBox, labelOf } from "./pick";
import { PASTE_AS_FILE, enterDoes, leftOf, mentionAt, putBack, putMention, sendable } from "./rules";

export interface ComposerProps {
  port: TalkPort;
  tools: TalkTools;
  narrow: boolean;
  label: string;
  placeholder: string;
  /** 見ている物の 1 行（外した後は渡らない） */
  seeing?: string | undefined;
  /** 見ている物を添えるか */
  see: boolean;
  /** × で外す。渡さなければ × を出さない */
  onUnsee?: (() => void) | undefined;
}

type PickKey = "mode" | "model" | "effort";
const PICKS: Record<PickKey, { label: string; icon: ReactNode }> = {
  mode: { label: "許可", icon: <Shield size={16} aria-hidden="true" /> },
  model: { label: "モデル", icon: <Bot size={16} aria-hidden="true" /> },
  effort: { label: "考える強さ", icon: <Gauge size={16} aria-hidden="true" /> },
};

function FileChip({ f, onDrop, onAgain }: { f: TalkFile; onDrop: () => void; onAgain: () => void }) {
  const note = f.state === "up" ? "上げています…" : f.state === "error" ? (f.reason ?? "上げられませんでした") : null;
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
      <button type="button" className="k-aitalk-icon" aria-label={`${f.name}を外す`} onClick={onDrop}>
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

interface AttachedProps {
  up: TalkFiles;
  seeing: string | undefined;
  onUnsee: (() => void) | undefined;
}
function Attached({ up, seeing, onUnsee }: AttachedProps) {
  if (!seeing && up.files.length === 0 && up.refused.length === 0) return null;
  return (
    <div className="k-aitalk-with">
      {seeing ? (
        <span className="k-aitalk-seeing" data-fixed={onUnsee ? undefined : true}>
          <Eye size={14} aria-hidden="true" />
          <span>見ている：{seeing}</span>
          {onUnsee ? (
            <button type="button" className="k-aitalk-icon" aria-label="見ている物を添えない" onClick={onUnsee}>
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </span>
      ) : null}
      {up.files.length > 0 ? (
        <ul aria-label="付けた資料">
          {up.files.map((f) => (
            <FileChip key={f.key} f={f} onDrop={() => up.drop(f.key)} onAgain={() => up.again(f.key)} />
          ))}
        </ul>
      ) : null}
      {up.refused.map((t) => (
        <p key={t} className="k-aitalk-why" role="alert">
          {t}
        </p>
      ))}
    </div>
  );
}

interface PlusProps {
  tools: TalkTools;
  fold: boolean;
  folded: readonly PickKey[];
  voice: TalkVoice;
  onFile: () => void;
  onVoice: () => void;
  onAt: () => void;
  onPick: (k: PickKey) => void;
}
/** 「＋」：広い所では資料と @ だけ。狭い所では、許可・モデル・声も入る */
function PlusMenu({ tools, fold, folded, voice, onFile, onVoice, onAt, onPick }: PlusProps) {
  const has = tools.attach || tools.people || (fold && (voice.can || folded.length > 0));
  if (!has) return null;
  return (
    <Menu>
      <MenuTrigger className="k-aitalk-tool" label="足す">
        <Plus size={20} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        {tools.attach ? (
          <MenuItem onSelect={onFile}>
            <Paperclip size={16} aria-hidden="true" />
            資料・画像を付ける
          </MenuItem>
        ) : null}
        {tools.people ? (
          <MenuItem onSelect={onAt}>
            <AtSign size={16} aria-hidden="true" />
            人・AI社員を指す
          </MenuItem>
        ) : null}
        {fold && voice.can ? (
          <MenuItem onSelect={onVoice}>
            <Mic size={16} aria-hidden="true" />
            声で入力
          </MenuItem>
        ) : null}
        {folded.map((k) => (
          <MenuItem key={k} onSelect={() => onPick(k)}>
            {PICKS[k].icon}
            {`${PICKS[k].label}：${labelOf(tools[k] as TalkChoice)}`}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

function PickButton({
  k,
  choice,
  open,
  onOpen,
}: {
  k: PickKey;
  choice: TalkChoice;
  open: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="k-aitalk-pick"
      data-talk-pick
      data-pick={k}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={`${PICKS[k].label}：${labelOf(choice)}`}
      onClick={onOpen}
    >
      {k === "mode" ? PICKS[k].icon : null}
      {labelOf(choice)}
    </button>
  );
}

function SendButton({
  port,
  ok,
  hasText,
  onSend,
}: {
  port: TalkPort;
  ok: boolean;
  hasText: boolean;
  onSend: () => void;
}) {
  const busy = port.phase === "running" || port.phase === "stopping";
  // 続きを書いてある時は、送っている間も矢印のまま（後ろに並べて送れる）
  const spin = port.phase === "sending" && !(port.queues && hasText);
  // 動いている間は同じ場所が「止める」。書き足せる所で字が在れば、送るボタンに戻す
  if (busy && !(port.queues && hasText))
    return (
      <button
        type="button"
        className="k-aitalk-send"
        data-do="stop"
        aria-label="止める"
        disabled={port.phase === "stopping" || !port.onStop}
        onClick={() => port.onStop?.()}
      >
        {port.phase === "stopping" ? (
          <span className="k-spin" aria-hidden="true" />
        ) : (
          <Square size={14} aria-hidden="true" />
        )}
      </button>
    );
  return (
    <button
      type="button"
      className="k-aitalk-send"
      data-do="send"
      aria-label="送る"
      aria-disabled={!ok}
      aria-busy={spin || undefined}
      onClick={onSend}
    >
      {spin ? <span className="k-spin" aria-hidden="true" /> : <ArrowUp size={20} aria-hidden="true" />}
    </button>
  );
}

/** 書きかけの字：画面が持つ形（draft）と、欄が持つ形のどちらでも同じに使う */
function useDraft(port: TalkPort): [string, (t: string) => void] {
  const [own, setOwn] = useState("");
  return port.draft ? [port.draft.text, port.draft.onText] : [own, setOwn];
}

/** 書けない間に使えるのは、書けない間も選べると言われた選びだけ */
function offTools({ mode, model, effort }: TalkTools): TalkTools {
  const keep = (c: TalkChoice | undefined) => (c?.whileOff ? c : undefined);
  return { mode: keep(mode), model: keep(model), effort: keep(effort) };
}

export function TalkComposer({ port, tools: given, narrow, label, placeholder, seeing, see, onUnsee }: ComposerProps) {
  const off = port.off !== undefined;
  const tools = off ? offTools(given) : given;
  const [text, setText] = useDraft(port);
  const [open, setOpen] = useState<PickKey | null>(null);
  const [at, setAt] = useState<{ q: string; i: number } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  /** 送って断られた訳。字を戻しただけでは消さず、書き替えるか送り直すと消える */
  const [refused, setRefused] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const latest = useRef(text);
  latest.current = text;
  const touch = useTouch();
  const up = useTalkFiles(tools.attach);
  const voice = useVoice(tools.voice === true, setText);
  const whyId = useId();
  const atId = useId();
  const can = sendable({
    text,
    phase: port.phase,
    off,
    queues: port.queues === true,
    files: up.files,
    attach: tools.attach !== undefined,
  });
  const picks = (["mode", "model", "effort"] as const).filter((k) => tools[k] !== undefined);
  const shown = narrow ? [] : picks;
  const folded = picks.filter((k) => !shown.includes(k));

  // @ の相手を入れた後の打つ所。字を描いたのと同じ回で決める（後の回で動かすと、続けて打った字が前へ入る・K-1326）
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current === null) return;
    area.current?.focus();
    area.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text]);

  // 送れる形に戻ったら、送れない訳を消す
  useEffect(() => setWhy(null), [text, port.phase, up.files]);

  const change = (v: string, pos: number) => {
    setRefused(null);
    setText(v);
    const q = tools.people ? mentionAt(v, pos) : null;
    if (q !== null && at === null) tools.people?.onOpen?.();
    setAt(q === null ? null : { q, i: 0 });
  };
  const send = async () => {
    const sent = latest.current;
    // 同じ瞬間の 2 回目は送らない（後ろに並べられる所では、送り始めに欄が空になるので字で分かる）
    if ((busy.current && !port.queues) || (sent === "" && text !== "")) return;
    if (!can.ok) return setWhy(can.why);
    busy.current = true;
    voice.stop();
    setRefused(null);
    setAt(null);
    const files = up.files.flatMap((f) => (f.id ? [{ id: f.id, name: f.name, preview: f.preview }] : []));
    // 送り始めに欄（と画面が覚えている書きかけ）を空にし、送れなかった時だけ戻す。
    //   送れた後に消すと、その間に画面が替わった時、送った字が書きかけに残って 2 度送れてしまう
    const settle = up.take(up.files);
    let back: ((t: string) => void) | null = null;
    const undo = (reason: string) => {
      settle(false);
      back?.(sent);
      setRefused(reason);
    };
    try {
      const said = port.onSend(sent.trim(), { files, seeing: see });
      if (!said) return settle(true);
      back = port.draft?.hold?.() ?? ((t) => setText(putBack(t, latest.current)));
      latest.current = "";
      setText("");
      const r = await said;
      if (r.ok) settle(true);
      else undo(r.reason ?? "送れませんでした。もう一度送ってください");
    } catch {
      undo("送れませんでした。書いた字は残っています。もう一度送ってください");
    } finally {
      busy.current = false;
    }
  };
  const people = at && tools.people ? mentionCandidates(tools.people.items, at.q) : [];
  const point = (p: { name: string; label: string }) => {
    const next = putMention(text, area.current?.selectionStart ?? text.length, `${p.name}（${p.label}）`);
    setText(next.text);
    setAt(null);
    caret.current = next.pos;
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Safari は変換を決める Enter で isComposing が先に偽になるので、keyCode 229 も見る
    const composing = e.nativeEvent.isComposing || e.keyCode === 229;
    if (at && people.length > 0 && !composing) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : people.length - 1;
        return setAt({ ...at, i: (at.i + step) % people.length });
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const hit = people[at.i] ?? people[0];
        return hit ? point(hit) : undefined;
      }
    }
    if (e.key === "Escape" && at) return setAt(null);
    if (enterDoes({ key: e.key, shift: e.shiftKey, mod: e.metaKey || e.ctrlKey, composing, touch }) === "send") {
      e.preventDefault();
      void send();
    }
  };
  const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!tools.attach) return;
    const files = [...e.clipboardData.files];
    const words = e.clipboardData.getData("text/plain");
    if (files.length === 0 && words.length <= PASTE_AS_FILE) return;
    e.preventDefault();
    up.add(files.length > 0 ? files : [new File([words], "貼り付けた文.txt", { type: "text/plain" })]);
  };
  const openAt = () => {
    const pos = area.current?.selectionStart ?? text.length;
    const gap = pos > 0 && !/\s/.test(text[pos - 1] ?? "") ? " " : "";
    change(`${text.slice(0, pos)}${gap}@${text.slice(pos)}`, pos + gap.length + 1);
    requestAnimationFrame(() => area.current?.focus());
  };
  const left = leftOf(text);
  const over = !can.ok && can.why?.includes("字多い") ? can.why : null;
  const note = refused ?? why ?? over ?? voice.error;

  return (
    <div
      className="k-aitalk-box"
      data-off={off || undefined}
      data-drag={drag || undefined}
      onDragOver={(e) => {
        if (!tools.attach || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        setDrag(false);
        if (!tools.attach || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        up.add([...e.dataTransfer.files]);
      }}
    >
      {open && tools[open] ? (
        <ChoicePick
          label={PICKS[open].label}
          choice={tools[open]}
          onClose={() => {
            setOpen(null);
            area.current?.focus();
          }}
        />
      ) : null}
      {at && people.length > 0 ? (
        <PickBox id={atId} label="人・AI社員を指す" onClose={() => setAt(null)}>
          {people.map((p, i) => (
            <button
              key={`${p.label}${p.name}`}
              id={`${atId}-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === at.i}
              className="k-select-item k-aitalk-option"
              data-highlighted={i === at.i ? "" : undefined}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => point(p)}
            >
              <span>
                <b>{p.name}</b>
                <small>{p.label}</small>
              </span>
            </button>
          ))}
        </PickBox>
      ) : null}
      <Attached up={up} seeing={seeing} onUnsee={onUnsee} />
      {voice.on ? (
        <p className="k-aitalk-hear" role="status">
          <Mic size={16} aria-hidden="true" />
          聞いています。話した字は下に入ります
          <button
            type="button"
            className="k-btn"
            data-variant="outlined"
            data-size="sm"
            onClick={() => voice.toggle(text)}
          >
            終える
          </button>
        </p>
      ) : null}
      <div className="k-aitalk-write">
        <textarea
          ref={area}
          rows={1}
          aria-label={label}
          aria-describedby={note ? whyId : undefined}
          aria-invalid={over ? true : undefined}
          aria-autocomplete={tools.people ? "list" : undefined}
          aria-controls={at && people.length > 0 ? atId : undefined}
          aria-activedescendant={at && people.length > 0 ? `${atId}-${at.i}` : undefined}
          disabled={off}
          value={text}
          placeholder={port.off ?? placeholder}
          enterKeyHint={touch ? "enter" : "send"}
          onChange={(e) => change(e.target.value, e.target.selectionStart)}
          onKeyDown={key}
          onPaste={paste}
        />
        <div className="k-aitalk-start">
          <PlusMenu
            tools={tools}
            fold={narrow}
            folded={folded}
            voice={voice}
            onFile={() => input.current?.click()}
            onVoice={() => voice.toggle(text)}
            onAt={openAt}
            onPick={setOpen}
          />
          {shown.includes("mode") && tools.mode ? (
            <PickButton
              k="mode"
              choice={tools.mode}
              open={open === "mode"}
              onOpen={() => setOpen(open === "mode" ? null : "mode")}
            />
          ) : null}
        </div>
        <div className="k-aitalk-end">
          {left ? (
            <span className="k-aitalk-left" role="status">
              {left}
            </span>
          ) : null}
          {shown
            .filter((k) => k !== "mode")
            .map((k) => (
              <PickButton
                key={k}
                k={k}
                choice={tools[k] as TalkChoice}
                open={open === k}
                onOpen={() => setOpen(open === k ? null : k)}
              />
            ))}
          {!narrow && voice.can ? (
            <button
              type="button"
              className="k-aitalk-tool"
              aria-label={voice.on ? "声の入力を終える" : "声で入力"}
              aria-pressed={voice.on}
              onClick={() => voice.toggle(text)}
            >
              <Mic size={20} aria-hidden="true" />
            </button>
          ) : null}
          <SendButton port={port} ok={can.ok} hasText={text.trim() !== ""} onSend={() => void send()} />
        </div>
      </div>
      {tools.attach ? (
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="資料・画像を選ぶ"
          accept={up.rule.accept.join(",")}
          onChange={(e) => {
            up.add([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      ) : null}
      {note ? (
        <p id={whyId} className="k-aitalk-why" role="alert">
          {note}
        </p>
      ) : null}
    </div>
  );
}
