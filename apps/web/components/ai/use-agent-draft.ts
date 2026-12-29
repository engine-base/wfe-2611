"use client";
// 書きかけの字（D-104.11）：会話ごとに残す・空の欄で ↑ を押すと前に送った文を出す
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { TalkDraft } from "@/components/k/talk";
import { putBack } from "@/components/k/talk/rules";
import type { Agent } from "@/lib/agent";

const draftKey = (c: string | null) => `kaname.agent.draft.${c ?? "new"}`;
const readDraft = (c: string | null): string => {
  try {
    return window.sessionStorage.getItem(draftKey(c)) ?? "";
  } catch {
    return "";
  }
};
const writeDraft = (c: string | null, v: string): void => {
  try {
    if (v) window.sessionStorage.setItem(draftKey(c), v);
    else window.sessionStorage.removeItem(draftKey(c));
  } catch {
    /* 覚えられない窓 */
  }
};

export interface AgentDraft {
  draft: TalkDraft;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

/** 書きかけの持ち主（どの会話の書きかけか）を持つ。
 *  開いた直後（まだどの会話か分からない）と、まだ id の無い新しい会話で書き始めた文は、会話の id が決まっても消さない。
 *  別の会話へ移ったときだけ、その会話の書きかけに入れ替える（状態が届くのを待つと、その間に書いた文を消してしまう） */
export function useAgentDraft(agent: Agent): AgentDraft {
  const conv = agent.conversationId;
  const known = agent.state !== null;
  const [text, setText] = useState("");
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (owner === conv) return;
    if (owner === undefined && !known) return;
    const saved = readDraft(conv);
    const carry = owner === undefined || owner === null;
    // 新しい会話の書きかけは、id の決まった会話へ移った。残すと次の新しい会話に出てしまう
    if (owner === null) writeDraft(null, "");
    setText((t) => (carry && t.trim() ? t : saved));
    setOwner(conv);
  }, [conv, owner, known]);
  useEffect(() => {
    if (owner === conv) writeDraft(conv, text);
  }, [conv, owner, text]);

  /** いま開いている会話。画面を離れた後は undefined */
  const here = useRef<string | null | undefined>(conv);
  useEffect(() => {
    here.current = conv;
    return () => {
      here.current = undefined;
    };
  }, [conv]);
  // 送れなかった字は、送った会話の書きかけへ戻す。別の会話や別の画面へ移っていたら、覚えておく方に入れる
  const hold = () => {
    const from = conv;
    return (sent: string) => {
      // まだ id の無い会話から送った時は、その間に id が決まった会話が続き
      if (here.current !== undefined && (here.current === from || from === null)) setText((cur) => putBack(sent, cur));
      else writeDraft(from, putBack(sent, readDraft(from)));
    };
  };

  /** いま欄に出している前の文（何番目か・その字）。書き替えたら終わり */
  const past = useRef<{ at: number; text: string } | null>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const el = e.target;
    if (e.key !== "ArrowUp" || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (!(el instanceof HTMLTextAreaElement) || !el.closest(".k-aitalk-write")) return;
    const walking = past.current !== null && past.current.text === text;
    if (text !== "" && !walking) return;
    const mine = (agent.state?.messages ?? []).filter((m) => m.who === "me");
    if (mine.length === 0) return;
    const at = Math.min(walking && past.current ? past.current.at + 1 : 0, mine.length - 1);
    const said = mine[mine.length - 1 - at]?.text ?? "";
    e.preventDefault();
    e.stopPropagation();
    past.current = { at, text: said };
    setText(said);
  };
  return { draft: { text, onText: setText, hold }, onKeyDown };
}
