"use client";
// 返事の一部を選ぶと、書く欄のすぐ上に「引用して続ける」「コピー」が出る（D-104.17）。引用も同じ所に札で出し、次の 1 回に添える
import { Copy, MessageSquareQuote, X } from "lucide-react";
import { useCallback, useState, type RefObject } from "react";
import type { TalkItem } from "@/components/k/talk";
import { copyText } from "./copy";

export interface Quote {
  text: string;
  message_id: string | null;
}

/** 会話の行の要素から、何番目の行かを読んで、その値を返す */
export function itemAt(el: Element | null, items: readonly TalkItem[]): TalkItem | null {
  const li = el?.closest(".k-aitalk-rows > li");
  const at = li?.parentElement ? [...li.parentElement.children].indexOf(li) : -1;
  return items[at] ?? null;
}

function readPicked(items: readonly TalkItem[]): Quote | null {
  const g = window.getSelection();
  const text = g?.toString().trim() ?? "";
  if (!g || !text || g.rangeCount === 0) return null;
  const range = g.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const item = itemAt(node instanceof Element ? node : node.parentElement, items);
  if (item?.kind !== "ai" || item.live) return null;
  return { text: text.slice(0, 2000), message_id: item.id };
}

/** rows は最後に描いた並び */
export function useQuote(rows: RefObject<readonly TalkItem[]>) {
  const [picked, setPicked] = useState<Quote | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const onSelect = () => setPicked(readPicked(rows.current));
  const clear = useCallback(() => setQuote(null), []);
  /** 送り始めに外す（続けて送った言葉に 2 度添えない）。返す関数は、送れなかった時に戻す */
  const take = () => {
    const was = quote;
    setQuote(null);
    return () => setQuote((cur) => cur ?? was);
  };
  const pop = picked ? (
    <p className="k-agent-quote" data-quote-pop>
      <span>選んだ字：「{picked.text}」</span>
      <button
        type="button"
        className="k-aitalk-act"
        // 押した時に選んだ字が外れないようにする
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setQuote(picked);
          setPicked(null);
          window.getSelection()?.removeAllRanges();
        }}
      >
        <MessageSquareQuote size={14} aria-hidden="true" />
        引用して続ける
      </button>
      <button
        type="button"
        className="k-aitalk-act"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          void copyText(picked.text);
          setPicked(null);
        }}
      >
        <Copy size={14} aria-hidden="true" />
        コピー
      </button>
    </p>
  ) : null;
  const chip = quote ? (
    <p className="k-agent-quote" data-quote>
      <MessageSquareQuote size={14} aria-hidden="true" />
      <span>「{quote.text}」</span>
      <button type="button" className="k-aitalk-icon" aria-label="引用を外す" onClick={clear}>
        <X size={14} aria-hidden="true" />
      </button>
    </p>
  ) : null;
  return { quote, take, onSelect, pop, chip };
}
