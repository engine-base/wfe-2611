"use client";
// 会話の入力欄で選ぶ AI（K-1953）：
//   ChatGPT と連携した人にだけ選ぶ部品を出す（連携していない人・この環境で使えない時は今までどおり Claude だけで、部品は出さない）。
//   選んだ物は画面が覚える（最後に使った方・端末ごと）。連携が外れたら Claude に戻る。
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { call } from "@/lib/api/call";

export type AiChoice = "claude" | "chatgpt";
export const AI_CHOICE_LABEL: Record<AiChoice, string> = { claude: "Claude", chatgpt: "ChatGPT" };
export const AI_CHOICE_KEY = "kaname.talk.ai";
export const AI_LINKS_KEY = ["me", "ai-links"] as const;

interface LinkItem {
  provider?: string;
  state?: string;
}

/** ChatGPT が会話で使えるか（この環境で使えて、自分が連携済み）。読めなかった時は使えない扱い（今までどおり Claude で話せる） */
async function readChatgptReady(): Promise<boolean> {
  const r = await call("getMyAiLinks", { screenId: "account" });
  if (!r.ok) return false;
  const data = r.data as unknown as { available?: { chatgpt?: boolean }; items?: LinkItem[] } | null;
  if (data?.available?.chatgpt !== true) return false;
  return (data.items ?? []).some((i) => i.provider === "chatgpt" && i.state === "linked");
}

function remembered(): AiChoice {
  try {
    return window.localStorage.getItem(AI_CHOICE_KEY) === "chatgpt" ? "chatgpt" : "claude";
  } catch {
    // 覚える場所が使えない端末では、毎回 Claude から
    return "claude";
  }
}

export interface AiChoiceState {
  /** 選ぶ部品を出すか（ChatGPT が使える人だけ） */
  canPick: boolean;
  /** 今の送り先（使えない時はいつも claude） */
  value: AiChoice;
  pick: (v: AiChoice) => void;
}

export function useAiChoice(): AiChoiceState {
  const ready = useQuery({ queryKey: AI_LINKS_KEY, queryFn: readChatgptReady, staleTime: 60_000 });
  const [choice, setChoice] = useState<AiChoice>("claude");
  useEffect(() => {
    setChoice(remembered());
  }, []);
  const pick = useCallback((v: AiChoice) => {
    setChoice(v);
    try {
      window.localStorage.setItem(AI_CHOICE_KEY, v);
    } catch {
      // 覚えられなくても、この画面の間は選んだ方で送る
    }
  }, []);
  const canPick = ready.data === true;
  return { canPick, value: canPick ? choice : "claude", pick };
}
