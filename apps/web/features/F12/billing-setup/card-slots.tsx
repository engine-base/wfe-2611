"use client";
// カードの欄の中身（K-2043）：決済の会社の埋め込みの部品を、Kaname の欄の枠（components/k の SlotField）の中に置く。
//   字の色・大きさ・書体は枠の今の値を読んで渡す（部品の中は別の頁なので、Kaname の見た目の値が届かない）
import { useEffect, useMemo, useRef, useState } from "react";
import type { CardErrors, SecretSlots } from "@/features/V2/billing-setup/card-fields";
import { openCardEmbed, type CardEmbed, type EmbedChange, type EmbedElement, type EmbedField } from "./card-embed";
import { fieldError } from "./setup-shape";

const FIELDS: readonly EmbedField[] = ["number", "expiry", "cvc"];
const BLANK: EmbedChange = { empty: true, complete: false };
const READY_MS = 20_000;

function Slot({ element }: { element: EmbedElement | undefined }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !element) return;
    const s = getComputedStyle(el);
    element.update({ style: { base: { color: s.color, fontSize: s.fontSize, fontFamily: s.fontFamily } } });
    element.mount(el);
    return () => element.unmount();
  }, [element]);
  return <div ref={box} />;
}

export interface CardSlotsState {
  slots: SecretSlots;
  embed: CardEmbed | null;
  /** 欄を用意している間 */
  waiting: boolean;
  /** 欄を用意できなかった（つながらない・読み込みを止められた） */
  broken: boolean;
  /** いまの欄の誤り（全部そろっていれば空） */
  check: () => CardErrors;
  /** 打ち直して正しくなった欄（出ている誤りを消す合図） */
  seen: Readonly<Record<EmbedField, EmbedChange>>;
}

/** on の間（カードの段）だけ欄を用意する。key は公開の鍵 */
export function useCardSlots(on: boolean, key: string | null, busy: boolean): CardSlotsState {
  const [embed, setEmbed] = useState<CardEmbed | null>(null);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [seen, setSeen] = useState<Record<EmbedField, EmbedChange>>({ number: BLANK, expiry: BLANK, cvc: BLANK });
  const started = useRef(false);

  useEffect(() => {
    if (!on || !key || started.current) return;
    started.current = true;
    openCardEmbed(key)
      .then((e) => {
        for (const f of FIELDS) {
          e.elements[f].on("change", (c) => setSeen((cur) => ({ ...cur, [f]: c })));
          e.elements[f].on("loaderror", () => setBroken(true));
        }
        e.elements.number.on("ready", () => setReady(true));
        setEmbed(e);
      })
      .catch(() => setBroken(true));
  }, [on, key]);
  // 読み込みを止められた（別の頁から画面の中の移動で来た など）と、欄は何も言わずに出ない。待つ長さを決めて知らせる
  useEffect(() => {
    if (!on || ready || broken) return;
    const t = setTimeout(() => setBroken(true), READY_MS);
    return () => clearTimeout(t);
  }, [on, ready, broken]);
  useEffect(() => {
    if (embed) for (const f of FIELDS) embed.elements[f].update({ disabled: busy });
  }, [embed, busy]);
  // 段を離れると欄は空になる（部品を外すため）。覚えている様子も空に戻す
  useEffect(() => {
    if (!on) setSeen({ number: BLANK, expiry: BLANK, cvc: BLANK });
  }, [on]);

  const slots = useMemo<SecretSlots>(
    () => ({
      number: <Slot element={embed?.elements.number} />,
      expiry: <Slot element={embed?.elements.expiry} />,
      cvc: <Slot element={embed?.elements.cvc} />,
    }),
    [embed],
  );
  const check = (): CardErrors => {
    const errors: CardErrors = {};
    for (const f of FIELDS) {
      const e = fieldError(f, seen[f]);
      if (e) errors[f] = e;
    }
    return errors;
  };
  return { slots, embed, waiting: on && !ready && !broken, broken, check, seen };
}
