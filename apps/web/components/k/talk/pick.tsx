"use client";
// AI と会話する欄（K-2052）の選ぶ箱：許可のしかた・モデル・考える強さ・@ の相手。書く欄の箱のすぐ上に出す（右の欄・スマホでも切れない）
import { Check } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Confirm } from "../dialog";
import type { TalkChoice, TalkOption } from "./model";

interface PickBoxProps {
  label: string;
  /** 書く欄から指す時（@ の候補）の id */
  id?: string;
  onClose: () => void;
  children: ReactNode;
}
/** 箱の外を押す・Esc で閉じる */
export function PickBox({ label, id, onClose, children }: PickBoxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && !ref.current?.contains(t) && !t.closest("[data-talk-pick]")) close.current();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);
  return (
    <div
      ref={ref}
      id={id}
      className="k-aitalk-pop k-select-popup"
      role="listbox"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      {children}
    </div>
  );
}

function moveFocus(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const all = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  const at = all.indexOf(e.currentTarget);
  all[(at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
}

/** 1 つを選ぶ箱。確かめの要る物（全部許可）は、小窓で聞いてから替える */
export function ChoicePick({ label, choice, onClose }: { label: string; choice: TalkChoice; onClose: () => void }) {
  const [ask, setAsk] = useState<TalkOption | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const pick = (o: TalkOption) => {
    if (o.confirm && o.id !== choice.value) return setAsk(o);
    choice.onPick(o.id);
    onClose();
  };
  const known = choice.options.some((o) => o.id === choice.value);
  if (ask?.confirm)
    return (
      <Confirm
        open
        title={ask.confirm.title}
        caution={[ask.confirm.caution]}
        confirmLabel={ask.confirm.ok}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        onConfirm={() => {
          choice.onPick(ask.id);
          onClose();
        }}
      />
    );
  return (
    <PickBox label={label} onClose={onClose}>
      {choice.options.map((o, i) => (
        <button
          key={o.id}
          ref={o.id === choice.value || (!known && i === 0) ? first : undefined}
          type="button"
          role="option"
          aria-selected={o.id === choice.value}
          className="k-select-item k-aitalk-option"
          onClick={() => pick(o)}
          onKeyDown={moveFocus}
        >
          <span>
            <b>{o.label}</b>
            {o.note ? <small>{o.note}</small> : null}
          </span>
          {o.id === choice.value ? <Check size={16} aria-hidden="true" /> : null}
        </button>
      ))}
    </PickBox>
  );
}

export const labelOf = (c: TalkChoice): string => c.options.find((o) => o.id === c.value)?.label ?? "選ぶ";
