"use client";
// 分身の部屋「話す」の入れ物（K-762・clone-chat・/ai/talk）：道の状態・一覧・会話・書く欄・帯の出し分け。部品は talk.tsx（値で描く）。
//   道の状態（URL as state）：?c=<会話の id>＝開いている会話・?new=1＝新しく話す。どちらも無ければ、PC の幅では一覧のいちばん新しい会話を開いて ?c を付け、
//   スマホ（767 以下）では会話の一覧だけの画面（いちばん新しい会話に選んだ印・?c は付けない）。会話が 1 つも無いときと ?new=1 はスマホでも会話の画面。
//   会話の動き（流れ・送る・止める・断りの出し分け）は use-room-talk.tsx（右のパネルと同じ物・K-2062）。
//   開いている会話と書きかけは talk-keep.ts に置く（右のパネルでも同じ会話が続く）
//   会話の一覧の星と探すは use-conv-tools.tsx（K-2057）
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect } from "react";
import { useMobileChat } from "./room-pages";
import { roomName } from "./room-words";
import { TalkBody } from "./talk";
import { openTalk } from "./talk-keep";
import { jstDay, toConvItems, type ConversationRow, type ConversationView } from "./talk-words";
import { useCloneMe } from "./use-clone";
import { useConvTools } from "./use-conv-tools";
import { useRoomTalk, type TalkShape } from "./use-room-talk";
import { TALK_KEY, useConvs } from "./use-talk";

const TALK = "/ai/talk";
const MOBILE = "(max-width: 767px)";

export type { TalkShape } from "./use-room-talk";
export interface TalkPort {
  /** 頁の道（既定 /ai/talk） */
  base?: string;
  /** 一覧に並べる会話の種類（口 listConversations の kinds。渡さなければ今までどおり＝ふつうの会話だけ・K-2031） */
  kinds?: string;
  useShape?: (view: ConversationView | undefined, hasMore: boolean, rows: readonly ConversationRow[]) => TalkShape;
}

export function RoomTalkPage(port: TalkPort = {}) {
  const sp = useSearchParams();
  const c = sp.get("c");
  const isNew = sp.get("new") === "1";
  const qc = useQueryClient();
  // 会話の読みは自分では読み直さない（staleTime Infinity）。離れている間に終わった答えを拾うため、開いた時に古い印を付けて 1 回読む（K-1671）。
  //   読みが始まる（useEffect）より前に付ける。読み終えると印は消えるので、親と子の 2 か所で使っても読むのは 1 回
  useLayoutEffect(() => {
    void qc.invalidateQueries({ queryKey: TALK_KEY, refetchType: "none" });
  }, [qc]);
  const convs = useConvs(port.kinds);
  const rows = convs.data ?? [];
  // スマホで ?c も ?new も無く、会話が在る（読み中を含む）→ 一覧だけの画面
  const mview = !c && !isNew && (convs.isPending || rows.length > 0) ? "list" : "chat";
  useMobileChat(mview === "chat");
  return <RoomTalk c={c} isNew={isNew} mview={mview} port={port} />;
}

function RoomTalk({
  c,
  isNew,
  mview,
  port,
}: {
  c: string | null;
  isNew: boolean;
  mview: "list" | "chat";
  port: TalkPort;
}) {
  const base = port.base ?? TALK;
  const go = useCallback((q: string): Route => `${base}${q}` as Route, [base]);
  const router = useRouter();
  const me = useCloneMe();
  const name = roomName(me.isSuccess ? me.data : undefined);
  const convs = useConvs(port.kinds);
  const rows = convs.data ?? [];
  const today = jstDay(new Date().toISOString());

  // PC の幅で何も選んでいなければ、いちばん新しい会話を開く（スマホは一覧のまま）
  const newest = rows[0]?.id ?? null;
  useEffect(() => {
    if (c || isNew || !newest || window.matchMedia(MOBILE).matches) return;
    router.replace(go(`?c=${newest}`), { scroll: false });
  }, [c, isNew, newest, router, go]);

  const openId = c;
  const current = c ?? (isNew ? null : newest);
  // 右のパネルでも、ここで開いた会話が続く（チケットの会話も並ぶ頁では替えない）
  useEffect(() => {
    if (base !== TALK) return;
    if (isNew) openTalk(null);
    else if (openId) openTalk(openId);
  }, [base, isNew, openId]);
  const startNew = () => router.push(go("?new=1"), { scroll: false });
  const talk = useRoomTalk({
    openId,
    isNew,
    pc: me.isSuccess ? me.data.pc : undefined,
    today,
    rows,
    useShape: port.useShape,
    keptAt: `room${base}`,
    onCreated: (id) => router.replace(go(`?c=${id}`), { scroll: false }),
    onNew: startNew,
  });
  const { input, shape } = talk;
  const tools = useConvTools({ kinds: port.kinds, rows, view: talk.view, today, name });

  return (
    <TalkBody
      name={name}
      convs={shape.convs?.(toConvItems(rows, today, name)) ?? toConvItems(rows, today, name)}
      current={current}
      {...tools}
      entries={input.entries}
      mview={mview}
      threads={port.kinds !== undefined}
      view={input.view}
      older={input.older}
      notices={input.notices}
      tools={talk.tools}
      {...(talk.notice ? { notice: talk.notice } : {})}
      {...(talk.shapeOff ? { startNoPc: false } : {})}
      onPick={(id) => router.push(go(`?c=${id}`), { scroll: false })}
      onNew={startNew}
      onBack={() => router.push(go(""), { scroll: false })}
      composer={{
        text: input.text,
        mode: input.mode,
        label: `${name} に話す`,
        ...(shape.placeholder ? { placeholder: shape.placeholder } : {}),
        offPlaceholder: input.offPlaceholder,
        onText: input.onText,
        onSend: input.onSend,
        onOpenFile: input.onOpenFile,
        onStarter: input.onStarter,
        onStop: input.onStop,
        stopping: input.stopping,
      }}
    />
  );
}
