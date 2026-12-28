"use client";
// まだ無い画面 27 個の下絵の外枠（K-2000）：社内の外枠（Shell）・運営の外枠（OpsShell）・外枠なし。
//   見本の値：顧客 ENGINE BASE・人は 高本 聖斗（R2）。葉（K-2001〜K-2012）は書き換えない（足したい物は K-2000 に足す）
//   左のメニュー：土台は本番の物そのまま（Shell に役 R2 を渡して lib/nav.ts ← flow.json の並びを出す：
//   「チケットを作る」・チケット・承認待ち・（名前）のAI・ナレッジ・届いた依頼・グループ・ワークスペースの管理）。
//   タスク・台帳・会社モデルは本番の項目（K-2017）で、行き先だけ下絵の道へ差し替える（NAV_HREFS）。まだ本番に無い 目標 は本番の項目のすぐ下
//   （Shell の口 afterMain）。下見用の見出しは置かない。「台帳」は押すと開く行で、中に見本の台帳の名前が並ぶ（ledger-side.tsx・K-2035）。
//   見るための入口「下絵の一覧」だけ一番下（belowGroups）。Shell には口 afterMain を 1 つ足した（渡さなければ何も変わらない）
import { useEffect, type ReactNode } from "react";
import { MeSub, Shell, Toaster, type Crumb, type Group, type MeSubExtra, type MeSubKey } from "@/components/k";
import { OpsShell, type OpsScreen } from "@/features/F12/ops/ops-shell";
import { mockHref } from "@/features/V2/soon";
import type { V2Screen, V2Viewer } from "@/features/V2/types";
import type { Theme } from "@/lib/theme";
import { opsExtraNav, V2IndexLink, V2SideNav } from "./side-nav";
import { isLedgerScreen, MockLedgerFrame, mockLedgerInside } from "./ledger-side";
import { isWsScreen, V2WsFrame } from "./ws-sub";

const GROUPS: readonly Group[] = [
  { code: "EG", name: "営業", href: "/tickets?scope=eg", pending: true, tone: "teal" },
  { code: "JD", name: "受託開発", href: "/tickets?scope=jd", pending: true, tone: "plum" },
  { code: "KR", name: "経理", href: "/tickets?scope=kr", pending: true, tone: "amber" },
];
const MEMBER: V2Viewer = { name: "高本", initial: "高", id: "taka" };
/** 自分の設定に属する下絵の画面：本番の 自分の設定 の中のメニュー（MeSub）に行を渡して、その中に置く */
const ME_SCREENS: Record<string, { head: string; label: string; icon: string }> = {
  "app-setup": { head: "アカウント", label: "アプリと通知", icon: "bell" },
};
/** 本体の 自分の設定 のメニューにもう行が在る画面の下絵（本体の画面を土台にした物）：その行を今の場所にする */
const ME_HERE: Record<string, MeSubKey> = { notices: "notices" };
/** 下見では、本体の行のうち下絵が在る物は下絵へ行く（本体の道はログインが要る） */
const ME_HREFS: Partial<Record<MeSubKey, string>> = { notices: mockHref("notices") };
const meExtra = (screen: string): MeSubExtra[] =>
  Object.entries(ME_SCREENS).map(([id, e]) => ({ ...e, href: `/dev/mock/v2/v2-${id}`, current: id === screen }));

/** 左のメニューに自分の行が無い画面：本番で置く場所の行を「いまの場所」にする（題・パンくず・左のメニューを食い違わせない・決める人 2026-12-27）。
 *  本番の項目（Shell）：チケットのくり返し＝チケット／スキル・会話のスレッド＝（名前）のAI／ナレッジの作成でアップロード＝ナレッジ */
const SHELL_HERE: Record<string, string> = {
  today: "tasks",
  "ticket-repeat": "tickets",
  skills: "clone-chat",
  "clone-thread": "clone-chat",
  "knowledge-upload": "knowledge",
};
/** 本番の左のメニューの行のうち、下絵が在る物の行き先（本体の道はログインが要るので、下見の中に留まる） */
const NAV_HREFS: Record<string, string> = {
  tasks: mockHref("tasks"),
  records: mockHref("records"),
  "company-model": mockHref("company-model"),
};

/** 「チケットを作る」：下見では押しても何も開かない（見た目と場所を本番と同じにするために置く） */
const noCreate = (): void => undefined;

/** 運営の左のバーの本番の行のうち、v2 の下絵が在る物の行き先（配るもの・プラン）。ほかは本番の外枠の下絵の道のまま */
const OPS_MOCK_HREFS = { skills: mockHref("ops-catalog"), plans: mockHref("ops-plans") } as const;

/** 運営の左のバーの「いまの場所」：配るもの（ops-catalog）は本番の「配るもの」の項目。プラン（ops-plans）は配るものの外の独立した行で、本番の「プラン」の項目（決める人 2026-12-27・K-2030）。ほかは v2 で増える行（V2OpsSide）がいまの場所になるので、本番の項目には印を付けない */
const opsScreenOf = (id: string): OpsScreen | null =>
  id === "ops-catalog" ? "ops-skills" : id === "ops-plans" ? "ops-plans" : null;

/** パンくず：tail（中身の側から渡された、いま開いている物の名前）が在る時だけ、終わりに足す。
 *  前の終わり（画面の名前）は、その画面へ戻るリンクにする（本体のチケットの詳細の頁「チケット › 名前」と同じ形）。無ければ今までどおり */
function crumbsOf(screen: V2Screen, tail: string | null): Crumb[] {
  const base: Crumb[] = [...screen.crumbs];
  if (tail === null) return base;
  const last = base[base.length - 1];
  const parents = last ? [...base.slice(0, -1), { ...last, href: last.href ?? mockHref(screen.id) }] : base;
  return [...parents, { label: tail }];
}

/** tail が在る間だけ：パンくずの親のリンクを押したら、道を移らずに onBack を呼ぶ（下絵は 1 件の頁を中の値で切り替えるので、同じ道へのリンクでは閉じない）。
 *  本体の外枠の部品には口を足さず、ここで押した事だけを受ける。tail が無い画面には何も付けない */
function useCrumbBack(on: boolean, onBack: (() => void) | undefined): void {
  useEffect(() => {
    if (!on || !onBack) return undefined;
    const onClick = (e: MouseEvent): void => {
      if (!(e.target instanceof Element) || !e.target.closest("nav.k-crumbs a")) return;
      e.preventDefault();
      onBack();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [on, onBack]);
}

export function Frame({
  screen,
  theme,
  tail = null,
  onBack,
  viewer,
  children,
}: {
  screen: V2Screen;
  theme: Theme;
  /** パンくずの終わりに足す名前（中身の側から。features/V2/types.ts の V2FrameIo） */
  tail?: string | null;
  /** パンくずの親を押した時（tail が在る間だけ効く） */
  onBack?: (() => void) | undefined;
  /** この状態で見ている人（features/V2/types.ts の V2State.viewer）。無ければ決まった人（高本） */
  viewer?: V2Viewer | undefined;
  children: ReactNode;
}) {
  const crumbs = crumbsOf(screen, tail);
  const member = viewer ?? MEMBER;
  useCrumbBack(tail !== null, onBack);
  if (screen.frame === "outside") return <Toaster>{children}</Toaster>;
  if (screen.frame === "ops")
    return (
      <Toaster>
        <OpsShell
          screen={opsScreenOf(screen.id)}
          crumbs={crumbs}
          operator={{ name: "高本 聖斗", initial: "高" }}
          extraNav={opsExtraNav(screen.id)}
          hrefs={OPS_MOCK_HREFS}
        >
          {children}
        </OpsShell>
      </Toaster>
    );
  // 管理に属する画面：左のメニューは本番の「ワークスペースの管理」をいまの場所にし、本文は管理の枠（会社の帯＋中のメニュー）の中に置く
  const ws = isWsScreen(screen.id);
  const here = ME_HERE[screen.id];
  const me = screen.id in ME_SCREENS || here !== undefined;
  return (
    <Toaster>
      <Shell
        role="R2"
        screen={ws ? "company-settings" : me ? "account" : (SHELL_HERE[screen.id] ?? screen.id)}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={member}
        groups={[...GROUPS]}
        onCreate={noCreate}
        afterMain={<V2SideNav screen={screen.id} memberName={member.name} />}
        navHrefs={NAV_HREFS}
        navInside={mockLedgerInside(screen.id)}
        belowGroups={<V2IndexLink />}
        bridgeConnected
        theme={theme}
      >
        {ws ? (
          <V2WsFrame screen={screen.id}>{children}</V2WsFrame>
        ) : me ? (
          <div className="k-me-wrap">
            <MeSub {...(here ? { current: here } : {})} extra={meExtra(screen.id)} hrefs={ME_HREFS} />
            {children}
          </div>
        ) : isLedgerScreen(screen.id) ? (
          <MockLedgerFrame screen={screen.id}>{children}</MockLedgerFrame>
        ) : (
          children
        )}
      </Shell>
    </Toaster>
  );
}
