"use client";
// ワークスペースの管理の枠（K-1690）：会社の帯（ロゴの印・会社名・「ワークスペースの管理 ・ あなたは管理者」）・第 2 ナビ・本文。
//   メンバー・メンバーの 1 人・チケットの設定・記録・つないだ AI・設定・会社モデル・AI の動かし方・退会するの全部のタブがこの 1 つを使う。タブごとに帯やナビを組み立てない
//   （組み立てを写すと、チケットの設定だけ「記録・つないだ AI・設定」が準備中のまま残ったように、タブごとにずれる）。
//   known＝false（頁の答えがまだ・読めない）：役が管理者と分かっていれば、帯の「あなたは管理者」と第 2 ナビは出したまま（K-2036：前は頁を移るたびに消えて出ていた）。
//     役がまだ分からない・管理者でない人には出さない（K-1404・K-1405）
import type { ReactNode } from "react";
import { AiDockBelow } from "@/components/k/ai-dock-slot";
import { useKeptMemberCount } from "@/features/F10/invite/use-members";
import { WsSub, type WsSubItemOverrides, type WsSubKey } from "@/features/F10/invite/views";
import { AdminHead } from "./admin-head";
import { useIsAdmin } from "./use-is-admin";

/** 「メンバー」はどのタブからも一覧の道へ（部品の既定 #members は下絵の中の道） */
const ITEMS: WsSubItemOverrides = { members: { href: "/members" } };

export interface AdminFrameProps {
  /** いま開いているタブ */
  active: WsSubKey;
  known?: boolean;
  /** 会社名の上書き（設定で名前を直した直後の字）。無ければ外枠と同じ「自分の情報」の名前 */
  company?: string;
  /** 「メンバー」の横の数。渡さなければ、手元に在る メンバーの並びの答えの数（どちらも無ければ出さない） */
  members?: number | undefined;
  children: ReactNode;
}

export function AdminFrame({ active, known = true, company, members, children }: AdminFrameProps) {
  const admin = useIsAdmin();
  // もう読んだ答えを見るだけで、ここからは読みに行かない（K-2036：前は数がタブによって出たり消えたりした）
  const kept = useKeptMemberCount();
  const count = members ?? kept;
  const show = known || admin;
  return (
    <>
      <AdminHead known={show} {...(company === undefined ? {} : { company })} />
      <div className="k-me-wrap">
        <AiDockBelow>
          {show ? <WsSub active={active} items={ITEMS} {...(count === undefined ? {} : { members: count })} /> : null}
          {children}
        </AiDockBelow>
      </div>
    </>
  );
}
