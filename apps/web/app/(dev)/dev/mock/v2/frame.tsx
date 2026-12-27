"use client";
// まだ無い画面 25 個の下絵の外枠（K-2000）：社内の外枠（Shell）・運営の外枠（OpsShell）・外枠なし。
//   見本の値：顧客 ENGINE BASE・人は 高本 聖斗（R2）。葉（K-2001〜K-2012）は書き換えない（足したい物は K-2000 に足す）
//   左のメニュー：土台は本番の物そのまま（Shell に役 R2 を渡して lib/nav.ts ← flow.json の並びを出す：
//   「チケットを作る」・チケット・承認待ち・（名前）のAI・ナレッジ・届いた依頼・グループ・ワークスペースの管理）。
//   v2 で増える主ナビ（タスク・台帳・目標・会社モデル）は本番の項目のすぐ下（Shell の口 afterMain）。下見用の見出しは置かない。
//   見るための入口「下絵の一覧」だけ一番下（belowGroups）。Shell には口 afterMain を 1 つ足した（渡さなければ何も変わらない）
import type { ReactNode } from "react";
import { MeSub, Shell, Toaster, type Crumb, type Group, type MeSubExtra } from "@/components/k";
import { OpsShell, type OpsScreen } from "@/features/F12/ops/ops-shell";
import type { V2Screen, V2State } from "@/features/V2/types";
import type { Theme } from "@/lib/theme";
import { opsExtraNav, V2IndexLink, V2SideNav } from "./side-nav";
import { isWsScreen, V2WsFrame } from "./ws-sub";

const GROUPS: readonly Group[] = [
  { code: "EG", name: "営業", href: "/tickets?scope=eg", pending: true, tone: "teal" },
  { code: "JD", name: "受託開発", href: "/tickets?scope=jd", pending: true, tone: "plum" },
  { code: "KR", name: "経理", href: "/tickets?scope=kr", pending: true, tone: "amber" },
];
const MEMBER = { name: "高本", initial: "高", id: "taka" };
/** 自分の設定に属する下絵の画面：本番の 自分の設定 の中のメニュー（MeSub）に行を渡して、その中に置く */
const ME_SCREENS: Record<string, { head: string; label: string; icon: string }> = {
  "app-setup": { head: "アカウント", label: "アプリと通知", icon: "bell" },
};
const meExtra = (screen: string): MeSubExtra[] =>
  Object.entries(ME_SCREENS).map(([id, e]) => ({ ...e, href: `/dev/mock/v2/v2-${id}`, current: id === screen }));

/** 「チケットを作る」：下見では押しても何も開かない（見た目と場所を本番と同じにするために置く） */
const noCreate = (): void => undefined;

/** 運営の左のバーの「いまの場所」：配るもの（ops-catalog）は本番の「配るもの」の項目。プラン（ops-plans）は配るものの外の独立した行（決める人 2026-12-27）。ほかは v2 で増える行（V2OpsSide）がいまの場所になるので、本番の項目には印を付けない */
const opsScreenOf = (id: string): OpsScreen | null => (id === "ops-catalog" ? "ops-skills" : null);

export function Frame({
  screen,
  at,
  theme,
  children,
}: {
  screen: V2Screen;
  at?: V2State["at"];
  theme: Theme;
  children: ReactNode;
}) {
  const crumbs: Crumb[] = [...(at?.crumbs ?? screen.crumbs)];
  if (screen.frame === "outside") return <Toaster>{children}</Toaster>;
  if (screen.frame === "ops")
    return (
      <Toaster>
        <OpsShell
          screen={opsScreenOf(screen.id)}
          crumbs={crumbs}
          operator={{ name: "高本 聖斗", initial: "高" }}
          extraNav={opsExtraNav(screen.id)}
        >
          {children}
        </OpsShell>
      </Toaster>
    );
  // 管理に属する画面：左のメニューは本番の「ワークスペースの管理」をいまの場所にし、本文は管理の枠（会社の帯＋中のメニュー）の中に置く
  const ws = isWsScreen(screen.id);
  const me = screen.id in ME_SCREENS;
  return (
    <Toaster>
      <Shell
        role="R2"
        screen={ws ? "company-settings" : me ? "account" : screen.id}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={MEMBER}
        groups={[...GROUPS]}
        onCreate={noCreate}
        afterMain={<V2SideNav screen={screen.id} memberName={MEMBER.name} />}
        belowGroups={<V2IndexLink />}
        bridgeConnected
        theme={theme}
      >
        {ws ? (
          <V2WsFrame screen={screen.id}>{children}</V2WsFrame>
        ) : me ? (
          <div className="k-me-wrap">
            <MeSub {...(at ? { current: at.me } : {})} extra={meExtra(at ? "" : screen.id)} />
            {children}
          </div>
        ) : (
          children
        )}
      </Shell>
    </Toaster>
  );
}
