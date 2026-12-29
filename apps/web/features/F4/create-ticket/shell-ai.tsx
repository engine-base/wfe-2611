"use client";
// 外枠が、どの画面にも同じ形で渡す AI の右のパネル（K-2062・本人の言葉 2026-12-29「右のパネルを全画面に入れて」）。
//   渡すのは AI の部屋を開ける役の人だけ。名前は左のメニューと同じ物（外枠の答え）から作り、口を増やさない。
//   会話の中身（DockTalk）は、初めて開いた時に読む
import { usePathname } from "next/navigation";
import type { Crumb, ShellAi } from "@/components/k";
import { isTalkPath } from "@/features/F5/room/dock-seeing";
import { DockTalk } from "@/features/F5/room/dock-talk";
import { openTalk, useOpenTalk } from "@/features/F5/room/talk-keep";
import { NAV } from "@/lib/nav";

/** AI の部屋「話す」を開ける役か */
export const canTalk = (role: string | undefined): boolean =>
  role !== undefined && (NAV.byRole[role] ?? []).includes("clone-chat");

export function useShellAi(role: string | undefined, member: string, crumbs: readonly Crumb[]): ShellAi | undefined {
  const path = usePathname() ?? "/";
  const conv = useOpenTalk();
  if (!canTalk(role)) return undefined;
  const name = `${member || "あなた"}のAI`;
  return {
    name,
    here: isTalkPath(path),
    href: conv ? `/ai/talk?c=${conv}` : conv === null ? "/ai/talk?new=1" : "/ai/talk",
    onNew: () => openTalk(null),
    body: <DockTalk name={name} crumbs={crumbs} />,
  };
}
