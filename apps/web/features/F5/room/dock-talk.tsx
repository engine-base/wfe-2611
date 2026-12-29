"use client";
// どの画面でも開ける右のパネルの中の会話（K-2062）：「話す」と同じ自分の AI との会話 1 本。動きは use-room-talk.tsx、見た目は AiTalk（下見 v107-dock- と同じ部品）。
//   開いている会話と書きかけは talk-keep.ts（「話す」の画面と同じ物）。まだ選んでいなければ、いちばん新しい会話。
//   外枠が初めて開いた時に描く。閉じている間は読まず、流れも開かない。開き直したら 1 回読み直す（閉じている間に終わった答えを拾う）
//   ほかの所から頼まれた文（確認項目の案・決定のまとめ・K-1969）は、そのチケットを見ている間だけ書く欄に入れる
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useContext, useEffect, useLayoutEffect, useState } from "react";
import { Callout } from "@/components/k";
import { AiDockContext } from "@/components/k/ai-dock-slot";
import { AiTalk, type TalkStart } from "@/components/k/talk";
import { readTicket, ticketKey } from "@/features/F5/approve-complete/band";
import { OPEN_AI_TAB_EVENT, addAsk, takeAsk, takeComposerFocus } from "@/features/F5/more/fills/talk";
import { idIn, seeingOf } from "./dock-seeing";
import { ADOPT_FAILED } from "./draft-words";
import { openTalk, useOpenTalk, type SetText } from "./talk-keep";
import { roomPort, roomView } from "./talk-port";
import { jstDay } from "./talk-words";
import { pcMissing, useCloneMe } from "./use-clone";
import { useRoomTalk } from "./use-room-talk";
import { TALK_KEY, TalkError, useConvs } from "./use-talk";
import "./talk-place.css";

/** 「話す」の画面の書きかけと同じ置き場（room-talk.tsx の keptAt） */
const KEPT_AT = "room/ai/talk";
const REGION = '#k-ai-dock [role="region"][aria-label="AI と話す"] textarea:not(:disabled)';
const START: TalkStart = {
  title: "何でも話せます",
  text: "いま見ている画面のことも、別の仕事のことも",
  picks: ["今日やることは？"],
};
const START_NO_PC: TalkStart = {
  title: "PC をつなぐと話せます",
  text: "つなぐと、いま見ている画面のことも、別の仕事のことも話せます",
};

/** 頼まれた文を書く欄へ（開いた時と、開いている間の合図で 1 回ずつ） */
function useAsked(ticketId: string | null, setText: SetText): void {
  useEffect(() => {
    if (!ticketId) return;
    const take = () => {
      const ask = takeAsk(ticketId);
      if (ask) setText((cur) => addAsk(cur, ask));
    };
    take();
    window.addEventListener(OPEN_AI_TAB_EVENT, take);
    return () => window.removeEventListener(OPEN_AI_TAB_EVENT, take);
  }, [ticketId, setText]);
}

/** 作る時の会話を、作ったチケットへ移せなかった知らせ（道 adopt=failed・K-767） */
function useAdoptFailed(path: string): boolean {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(new URLSearchParams(window.location.search).get("adopt") === "failed");
  }, [path]);
  return failed;
}

export function DockTalk({ name, crumbs }: { name: string; crumbs: readonly { label: string }[] }) {
  const dock = useContext(AiDockContext)?.dock;
  const active = dock !== undefined && dock.open && dock.tab === "ai" && dock.fill?.kind !== "own";
  const path = usePathname() ?? "/";
  const qc = useQueryClient();
  useLayoutEffect(() => {
    if (active) void qc.invalidateQueries({ queryKey: TALK_KEY, refetchType: "none" });
  }, [active, qc]);
  const me = useCloneMe();
  const pc = me.isSuccess ? me.data.pc : undefined;
  const chosen = useOpenTalk();
  const convs = useConvs(undefined, active && chosen === undefined);
  const newest = convs.data?.[0]?.id;
  // 最初に決まったいちばん新しい会話のまま続ける（ほかで新しい会話が始まっても、読んでいる物を替えない）
  useEffect(() => {
    if (chosen === undefined && convs.isSuccess) openTalk(newest ?? null);
  }, [chosen, convs.isSuccess, newest]);
  const openId = chosen === undefined ? (newest ?? null) : chosen;

  // チケットの題名は詳細が読んだ答えから（ここからは口を呼ばない）
  const ticketId = idIn(path, "tickets");
  const ticket = useQuery({
    queryKey: ticketKey(ticketId ?? ""),
    queryFn: () => readTicket<{ ticket: { title: string } }>(ticketId ?? ""),
    enabled: false,
  });
  const seeing = seeingOf(path, crumbs, ticketId ? ticket.data?.ticket.title : undefined);
  const adoptFailed = useAdoptFailed(path);
  const talk = useRoomTalk({
    openId,
    isNew: chosen === null,
    pc,
    today: jstDay(new Date().toISOString()),
    keptAt: KEPT_AT,
    active,
    seeing,
    onCreated: openTalk,
    onNew: () => openTalk(null),
  });
  useAsked(ticketId, talk.setText);
  // 画面の中のボタン（AI と話す・AI に頼む）から開いた時は、書く欄が描かれてから焦点を置く
  useEffect(() => {
    if (active && takeComposerFocus()) document.querySelector<HTMLTextAreaElement>(REGION)?.focus();
  }, [active]);

  const listError = chosen === undefined && convs.isError;
  const listing = chosen === undefined && !convs.isSuccess;
  const view = listing
    ? roomView({
        pending: !listError,
        status: listError ? (convs.error instanceof TalkError ? convs.error.status : 0) : null,
        gone: "この会話はありません",
        onRetry: () => void convs.refetch(),
      })
    : talk.input.view;
  return (
    <AiTalk
      port={roomPort({ ...talk.input, view })}
      label={`${name} に話す`}
      placeholder={`${name} に話す`}
      start={talk.input.mode === "no-pc" && pcMissing(pc) ? START_NO_PC : START}
      notice={
        <>
          {adoptFailed && ticketId ? <Callout tone="warn">{ADOPT_FAILED}</Callout> : null}
          {talk.notice}
        </>
      }
      {...(seeing ? { seeing: seeing.label } : {})}
      {...(talk.tools ? { tools: talk.tools } : {})}
    />
  );
}
