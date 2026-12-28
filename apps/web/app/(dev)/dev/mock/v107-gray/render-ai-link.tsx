"use client";
// 「AI との連携」の下絵の描き手（K-1948・Kaname の中のチケット DEV-10）：本番の部品 AiLink に見本の値を渡すだけ（口は呼ばない）
import type { ReactNode } from "react";
import { AI_SCREEN_NAME, AiLink, AiRoute, CHATGPT_SOON, type AiLinkItem } from "@/features/F3/connect-pc/ai-link";

const CLAUDE_LINKED: AiLinkItem = {
  id: "claude",
  state: "linked",
  detail: "MacBook Pro ・ 12/27 10:12 に確かめました",
};
const CLAUDE_UNLINKED: AiLinkItem = {
  id: "claude",
  state: "unlinked",
  detail: "あなたの Claude のサブスクでログインします",
};
const CHATGPT_UNLINKED: AiLinkItem = {
  id: "chatgpt",
  state: "unlinked",
  detail: "あなたの ChatGPT のプラン（Plus・Pro）で動きます。インストールは要りません",
};
const CHATGPT_WAITING: AiLinkItem = {
  id: "chatgpt",
  state: "waiting",
  detail: "あなたの ChatGPT のプラン（Plus・Pro）で動きます。インストールは要りません",
  url: "https://example.com/login",
};
const CHATGPT_LINKED: AiLinkItem = {
  id: "chatgpt",
  state: "linked",
  detail: "12/27 23:20 に連携しました",
};

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-ai-link-state">
      <header className="k-page-head">
        <h1 id="mock-v107-ai-link-state">自分の設定：{AI_SCREEN_NAME}</h1>
      </header>
      {children}
    </main>
  );
}

const noop = () => undefined;
const view = (items: readonly AiLinkItem[], pcReady = true, unlink = false) =>
  function AiLinkMock() {
    return (
      <Frame>
        <AiLink items={items} pcReady={pcReady} {...(unlink ? { onUnlink: noop } : {})} />
        <AiRoute />
      </Frame>
    );
  };

export const AI_LINK_VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v107-ai-link": view([CLAUDE_LINKED, CHATGPT_UNLINKED]),
  "v107-ai-link-waiting": view([CLAUDE_LINKED, CHATGPT_WAITING]),
  "v107-ai-link-done": view([CLAUDE_LINKED, CHATGPT_LINKED]),
  "v107-ai-link-no-pc": view([CLAUDE_UNLINKED, CHATGPT_UNLINKED], false),
  // 本番の頁の形（K-1953）：連携済みの ChatGPT の行に「連携を外す」
  "v107-ai-link-unlink": view([CLAUDE_LINKED, CHATGPT_LINKED], true, true),
  // OpenAI の設定が無い環境（K-2041）
  "v107-ai-link-soon": view([CLAUDE_LINKED, CHATGPT_SOON]),
};
