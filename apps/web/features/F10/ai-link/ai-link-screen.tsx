"use client";
// 自分の設定 › AI との連携（K-1953・画面 account・道 /account/ai-link・Kaname の中のチケット DEV-10）。
//   上のカード：AI ごとに 1 行（Claude＝PC でつなぐ／ChatGPT＝ChatGPT にログインして許可する。PC もインストールも要らない）。
//   下のカード：AI を動かす場所。見た目は通した下絵（/dev/mock/v107-gray の v107-ai-link）と同じ部品。
//   「ChatGPT と連携する」→ 口が返した URL へ移る → 許した後にこの道へ code と state つきで戻る → 口に送って、道から消す。
//   client ID の無い環境（available.chatgpt が偽）では、ChatGPT の行を「準備中」で出し、押す所は出さない（K-2041・D-199.10）
//   道に from=quota が付いていれば（会社の AI の枠切れで移されて来た・K-2042）、題の下に来た訳を 1 文で出す
import { useRouter, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Callout, ErrorState, LoadingBody, PAGE_ERROR } from "@/components/k";
import { MeShell } from "@/features/F10/account/me-shell";
import {
  AI_SCREEN_NAME,
  AiLink,
  AiRoute,
  CHATGPT_SOON,
  type AiId,
  type AiLinkItem,
} from "@/features/F3/connect-pc/ai-link";
import { QUOTA_MEMBER_NOTE, isFromQuota } from "@/features/F5/room/quota-stop";
import { jstShort } from "@/features/F10/members/use-invite-rows";
import { useAiLinks, type AiLinkActResult, type AiLinksView } from "./use-ai-links";

export const AI_LINK_PATH = "/account/ai-link";
const LOADING = "AI との連携を読み込んでいます…";
const LEAD = "あなたのプランで動かす AI を、ここでつなぎます";
const CHATGPT_DETAIL = "あなたの ChatGPT のプラン（Plus・Pro）で動きます。インストールは要りません";
const CLAUDE_DETAIL = "あなたの Claude のサブスクでログインします";
/** 一手がうまくいかなかった時に行の下へ出す文 */
export const AI_LINK_ERROR: Readonly<Record<Exclude<AiLinkActResult, "ok">, string>> = {
  unavailable: "この環境では、ChatGPT との連携はまだ使えません",
  refused: "ChatGPT との連携を確かめられませんでした。もう一度「ChatGPT と連携する」を押してください",
  expired: "連携の途中で時間が切れました。もう一度「ChatGPT と連携する」を押してください",
  upstream: "ChatGPT に届きませんでした。少し待ってから、もう一度押してください",
  failed: "うまくいきませんでした。少し待ってから、もう一度押してください",
};

export function itemsOf(v: AiLinksView, error: string | null): AiLinkItem[] {
  const claude: AiLinkItem = v.pcReady
    ? { id: "claude", state: "linked", detail: `${v.pcLabel ?? "PC"} でつないでいます` }
    : { id: "claude", state: "unlinked", detail: CLAUDE_DETAIL };
  if (!v.chatgptAvailable) return [claude, { ...CHATGPT_SOON, error }];
  const chatgpt: AiLinkItem =
    v.chatgpt.state === "linked"
      ? {
          id: "chatgpt",
          state: "linked",
          detail: v.chatgpt.linkedAt ? `${jstShort(v.chatgpt.linkedAt)} に連携しました` : "連携しています",
          error,
        }
      : // 途中の行（許す前に戻った・別のタブで始めた）も「まだ」の形で出し、もう一度始められるようにする
        { id: "chatgpt", state: "unlinked", detail: CHATGPT_DETAIL, error };
  return [claude, chatgpt];
}

/** note＝会話やチケットから枠切れで移されて来た訳（K-2042）。題のすぐ下に出す */
function Frame({ note, children }: { note?: string | undefined; children: ReactNode }) {
  return (
    <MeShell current="ailink">
      <section className="k-page k-me-page" aria-labelledby="ai-link-page-title">
        <header className="k-page-head">
          <h1 id="ai-link-page-title">{AI_SCREEN_NAME}</h1>
          <p className="k-desc">{LEAD}</p>
        </header>
        {note ? <Callout tone="warn">{note}</Callout> : null}
        {children}
      </section>
    </MeShell>
  );
}

/** 読み込み中の形 */
const WAITING = (
  <Frame>
    <LoadingBody label={LOADING} shape="list" />
  </Frame>
);

/** 頁の部品を読む間の仮の形（page.tsx の fallback）。読み込み中と同じ形（K-2036：前は空で、中のメニューごと消えていた） */
export function AiLinkLoading() {
  return WAITING;
}

export function AiLinkScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { load, reload, start, finish, remove } = useAiLinks();
  const [busy, setBusy] = useState<AiId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const took = useRef(false);
  const note = isFromQuota(params) ? QUOTA_MEMBER_NOTE : undefined;

  // 許した後の戻り：code と state を 1 回だけ送り、道から消す（読み直しで 2 回送らない）
  const code = params.get("code");
  const state = params.get("state");
  const denied = params.get("error");
  useEffect(() => {
    if (took.current || (!denied && (!code || !state))) return;
    took.current = true;
    router.replace(AI_LINK_PATH as Route);
    if (denied || !code || !state) {
      setError(AI_LINK_ERROR.refused);
      return;
    }
    setBusy("chatgpt");
    void finish(code, state).then((r) => {
      setBusy(null);
      setError(r === "ok" ? null : AI_LINK_ERROR[r]);
    });
  }, [code, state, denied, finish, router]);

  const onLink = (id: AiId) => {
    if (id === "claude") {
      router.push("/setup/bridge" as Route);
      return;
    }
    setBusy("chatgpt");
    setError(null);
    void start().then(({ result, url }) => {
      if (result === "ok" && url) {
        window.location.assign(url);
        return;
      }
      setBusy(null);
      setError(AI_LINK_ERROR[result === "ok" ? "failed" : result]);
    });
  };
  const onUnlink = (id: AiId) => {
    if (id !== "chatgpt") return;
    setBusy("chatgpt");
    setError(null);
    void remove().then((r) => {
      setBusy(null);
      setError(r === "ok" ? null : AI_LINK_ERROR.failed);
    });
  };

  if (load.state === "loading") return WAITING;
  if (load.state === "error")
    return (
      <Frame note={note}>
        <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => void reload()]} />
      </Frame>
    );
  return (
    <Frame note={note}>
      <AiLink
        items={itemsOf(load.view, error)}
        pcReady={load.view.pcReady}
        onLink={onLink}
        onUnlink={onUnlink}
        busy={busy}
      />
      <AiRoute />
    </Frame>
  );
}
