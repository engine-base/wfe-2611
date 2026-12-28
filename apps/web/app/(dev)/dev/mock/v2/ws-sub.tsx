"use client";
// 下見（/dev/mock/v2）の「ワークスペースの管理」の中のメニュー（K-2000）。
//   本番の管理の画面は、会社の帯（WsHead）の下に、左に第 2 ナビ・右に本文を並べる（features/F10/ws/admin-frame.tsx）。
//   管理に属する v2 の画面は、左のメニューに別のまとまりとして並べず、この第 2 ナビの中に入れる（決める人 2026-12-27 の通話
//   「ワークスペースの管理とかの中にあるはずではないの？」）。
//   本番の第 2 ナビ（WsSub）は行を増やす口が無いので、同じ見た目の決まり（components/k/me-sub.css の k-me-sub-*）で
//   本番の 5 つの行（並び・名前はそのまま）の下に v2 の行を並べる。本番の部品は直していない。
//   グループを足す・直す・並べ替える（v2-layers）は、本番のメンバーの画面の上に小窓が開く形（D-128.47）なので、別の行「グループ」は置かず、
//   本番の行「メンバー」をいまの場所にする（題「メンバー」・パンくず「ワークスペースの管理 › メンバー」と同じ名前・決める人 2026-12-27）。
//   下見では、その行はメンバーの画面の下絵（v2-layers）へ行く（本体の道 /members はログインが要る）
import {
  Bot,
  Building2,
  ClipboardList,
  CreditCard,
  LogOut,
  Route,
  Settings,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import { routeOf } from "@/components/k/route-of";
import { WsHead } from "@/features/F10/invite/views";
import { isBuilt } from "@/lib/built-routes";
import { V2_INDEX } from "./nav";

interface WsEntry {
  /** 下絵の画面の id（本番の項目は空） */
  screen: string;
  label: string;
  icon: LucideIcon;
  href: string;
  /** 押せない（本物の道がまだ無い） */
  pending: boolean;
}

/** 本番の項目（並び・名前は本番の第 2 ナビのまま。道は本物） */
const real = (label: string, icon: LucideIcon, href: string): WsEntry => ({
  screen: "",
  label,
  icon,
  href,
  pending: !isBuilt(href),
});
/** 下絵が在る項目（下絵の道）：v2 で足す行と、本番の行のうち下絵が在る物（メンバー） */
const v2 = (screen: string, label: string, icon: LucideIcon): WsEntry => ({
  screen,
  label,
  icon,
  href: `${V2_INDEX}/v2-${screen}`,
  pending: false,
});

export const V2_WS_ENTRIES: readonly WsEntry[] = [
  v2("layers", "メンバー", Users),
  real("チケットの設定", SlidersHorizontal, "/workspace/ticket-settings"),
  real("記録", ClipboardList, "/audit"),
  real("つないだ AI", Bot, "/workspace/ai"),
  real("設定", Settings, "/settings/company"),
  v2("company-model", "会社モデル", Building2),
  v2("billing-setup", "支払い方法", CreditCard),
  v2("llm-routes", "AI の動かし方", Route),
  v2("account-close", "退会する", LogOut),
];

/** 管理に属する下絵の画面か */
export const isWsScreen = (screen: string): boolean =>
  V2_WS_ENTRIES.some((e) => e.screen !== "" && e.screen === screen);

function Row({ e, here }: { e: WsEntry; here: boolean }) {
  const Icon = e.icon;
  const inner = (
    <>
      <span className="k-me-sub-ic">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="k-me-sub-t">{e.label}</span>
    </>
  );
  if (e.pending)
    return (
      <a className="k-me-sub-i" role="link" aria-disabled="true" tabIndex={-1} title={`${e.label}（準備中）`}>
        {inner}
      </a>
    );
  return (
    <Link className="k-me-sub-i" href={routeOf(e.href)} title={e.label} aria-current={here ? "page" : undefined}>
      {inner}
    </Link>
  );
}

/** 管理の画面の枠：会社の帯 → 左に管理の中のメニュー・右に本文（767 以下はメニューが選ぶ箱 1 つになる） */
export function V2WsFrame({ screen, children }: { screen: string; children: ReactNode }) {
  const current = V2_WS_ENTRIES.find((e) => e.screen === screen);
  return (
    <>
      <WsHead name="ENGINE BASE" initial="E" />
      <div className="k-me-wrap">
        <aside aria-label="ワークスペースの管理の中" className="k-me-sub" data-v2nav="ws">
          <div className="k-me-sub-m">
            <Menu>
              <MenuTrigger
                className="k-btn k-inv-sub-trigger"
                label={`ワークスペースの管理 › ${current?.label ?? ""}（管理の中を選ぶ）`}
              >
                ワークスペースの管理 › {current?.label} ▾
              </MenuTrigger>
              <MenuPopup align="start" className="k-inv-sub-menu">
                {V2_WS_ENTRIES.map((e) =>
                  e.pending ? (
                    <MenuItem key={e.label} disabled>
                      {e.label}
                    </MenuItem>
                  ) : (
                    <MenuItem
                      key={e.label}
                      link={<Link href={routeOf(e.href)} aria-current={e.screen === screen ? "page" : undefined} />}
                    >
                      {e.label}
                    </MenuItem>
                  ),
                )}
              </MenuPopup>
            </Menu>
          </div>
          {V2_WS_ENTRIES.map((e) => (
            <Row key={e.label} e={e} here={e.screen === screen} />
          ))}
          <div className="k-me-sub-note">直せるのは管理者と、権限を付けた人</div>
        </aside>
        <div className="k-v2ws-main">{children}</div>
      </div>
    </>
  );
}
