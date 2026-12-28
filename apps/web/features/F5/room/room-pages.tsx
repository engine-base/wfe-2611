"use client";
// 分身の部屋の枠の置き場（K-2046）：外枠・頭（名前とタブ）をここで 1 回だけ描き、頁（ようす・話す・スレッド・やったこと）は中身だけを描く。
//   app/(work)/ai/layout.tsx が使う。layout は中の頁が替わっても作り直されないので、タブを替えても頭とタブは消えない・動かない。
//   いまどのタブかは道が決める。スキル（/ai/skills）は自分の題を持つので、この枠に入れない。
//   スマホで会話の画面を開いているかは中の頁だけが知るので、useMobileChat で伝える（描く前に届く・頁を離れると戻る）
import { usePathname } from "next/navigation";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import type { RoomTab } from "./head";
import { ROOM_LINKS, RoomFrame, type RoomFrameProps } from "./room-frame";

/** 会話（スレッド）の道。ここではタブの「話す」もこの道にし、いまの場所は名前だけにする（K-2015） */
const THREAD = "/ai/thread";
type Frame = Pick<RoomFrameProps, "tab" | "links" | "crumbTab">;
const FRAMES: Readonly<Record<string, Frame>> = {
  [ROOM_LINKS.now]: { tab: "now" },
  [ROOM_LINKS.talk]: { tab: "talk" },
  [ROOM_LINKS.done]: { tab: "done" },
  [THREAD]: { tab: "talk", links: { ...ROOM_LINKS, talk: THREAD } satisfies Record<RoomTab, string>, crumbTab: false },
};

const MobileChat = createContext<(on: boolean) => void>(() => undefined);

/** スマホで会話の画面を開いている間（頭を畳む・K-762） */
export function useMobileChat(on: boolean): void {
  const tell = useContext(MobileChat);
  useLayoutEffect(() => {
    tell(on);
    return () => tell(false);
  }, [tell, on]);
}

export function RoomPages({ children }: { children: ReactNode }) {
  const frame = FRAMES[usePathname().replace(/\/$/, "")];
  const [chat, setChat] = useState(false);
  if (!frame) return children;
  return (
    <MobileChat.Provider value={setChat}>
      <RoomFrame {...frame} mobileChat={chat}>
        {children}
      </RoomFrame>
    </MobileChat.Provider>
  );
}
