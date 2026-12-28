"use client";
// 分身の部屋の外枠（K-755）：承認待ちと同じ外枠（TicketShell）→ 頭（顔・名前・ひとこと・タブ）→ 本文。
//   話す（K-762・tab="talk"）・やったこと（K-756・tab="done"）も同じ外枠と同じ頭の読み（鍵 clone-me）を使う。
//   置くのは部屋の枠の置き場 room-pages.tsx の 1 か所だけ（タブを替えても頭とタブを作り直さない・K-2046）。
//   頭が読み中・読めないあいだは見出し「あなたのAI」・ひとことは空・タブは出す（本文が読み込み中か読めない箱を出す）。
//   PC の状態は頭の答え（pc.state）を外枠に渡す（外枠に PC の一覧を読ませない・二重に読まない）
import { useEffect, type ReactNode } from "react";
import { PageBody } from "@/components/k";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { getToken } from "@/lib/api/client";
import { BUILT_ROUTES } from "@/lib/built-routes";
import { RoomHead, type RoomExtraTab, type RoomTab } from "./head";
import { jstDate, roomName, roomSub, roomSubShort } from "./room-words";
import { useCloneMe } from "./use-clone";

/** 部屋のタブの道（1 か所） */
export const ROOM_LINKS: Record<RoomTab, string> = { now: "/ai", talk: "/ai/talk", done: "/ai/done" };
const SKILLS = "/ai/skills";
/** 3 つのタブと「知っていること」の間に足す「スキル」（K-2021・下絵 v2-skills の並び）。作っていない道は押させない */
export const SKILL_TAB: readonly RoomExtraTab[] = BUILT_ROUTES.includes(SKILLS)
  ? [{ label: "スキル", href: SKILLS }]
  : [];
export const KNOWLEDGE_HREF = "/knowledge";
const TAB_LABEL: Record<RoomTab, string> = { now: "ようす", talk: "話す", done: "やったこと" };

export interface RoomFrameProps {
  tab: RoomTab;
  /** スマホで会話の画面を開いている（頭を畳む・K-762） */
  mobileChat?: boolean;
  /** タブの道（渡さなければ ROOM_LINKS。K-2015） */
  links?: Record<RoomTab, string>;
  /** いまの場所にタブの名前を足すか（既定 true。false なら名前だけ） */
  crumbTab?: boolean;
  children: ReactNode;
}

export function RoomFrame({ tab, mobileChat = false, links, crumbTab = true, children }: RoomFrameProps) {
  const me = useCloneMe();
  const here = (links ?? ROOM_LINKS)[tab];
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(here)}`);
  }, [here]);
  const data = me.isSuccess ? me.data : undefined;
  const name = roomName(data);
  // 「話す」は会話だけが流れる（K-1880）
  const fixed = tab === "talk";
  return (
    <ShellFrame
      screen={tab === "talk" ? "clone-chat" : "ai-activity"}
      crumbs={crumbTab ? [{ label: name }, { label: TAB_LABEL[tab] }] : [{ label: name }]}
      bridgeConnected={data ? data.pc.state === "live" : null}
    >
      <PageBody labelledBy="room-title" fixed={fixed}>
        <RoomHead
          name={name}
          initial={data?.name.slice(0, 1) ?? ""}
          sub={data ? roomSub(data, jstDate(new Date())) : ""}
          subShort={data ? roomSubShort(data) : ""}
          active={tab}
          mobileChat={mobileChat}
          links={links ?? ROOM_LINKS}
          extraTabs={SKILL_TAB}
          knowledgeHref={KNOWLEDGE_HREF}
        />
        <div className={fixed ? "k-room-body k-fixed" : "k-room-body"}>{children}</div>
      </PageBody>
    </ShellFrame>
  );
}
