"use client";
// 見え方のタブ（K-251・キャンバス OnHome・Main の header nav）。今日やること・自分に関わるもの・概要・一覧・カンバン（K-2050）・カレンダー・ガントの 7 つ。
//   今いるものに aria-current="page"。概要・カレンダー・ガントは区画が本物になるまで（F7 の viewReady が false）出すが押せない
//   （span・aria-disabled・title に準備中・グレー・D-145.1）。本物になったらリンク（グループを選んでいれば scope を足す・K-600）
//   タブは data-view を持つ。スマホ（767 以下）はガントのタブを出さない（ticket-list.css・K-482）
//   一覧・カンバン・カレンダー・ガントのタブの道には、今の URL の絞りの組（extra）のうち検索条件の帯の欄（band-params.ts の BAND_KEYS）と
//   グループ（scope）を足す（K-1446・見え方を替えても同じ条件）。自分に関わるもの・概要には足さない
//   今日やること（K-2037）は自分の今日の分だけなので、グループも絞りも足さない
//   狭い幅で並びが横に流れるとき、今いるタブが見える所まで並びだけを流す（頁は動かさない・K-2050）
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { viewReady, type F7View } from "@/features/F7/list-slots";
import { carryBand } from "./band-params";
import type { ListExtra, ListView } from "./use-ticket-list";

type Tab = { label: string; view: ListView };
const TABS: Tab[] = [
  { label: "今日やること", view: "today" },
  { label: "自分に関わるもの", view: "mine" },
  { label: "概要", view: "overview" },
  { label: "一覧", view: "all" },
  { label: "カンバン", view: "board" },
  { label: "カレンダー", view: "calendar" },
  { label: "ガント", view: "gantt" },
];

const isF7 = (v: ListView): v is F7View => v === "overview" || v === "calendar" || v === "gantt";

/** 帯の条件を引き継ぐ見え方 */
const CARRY = new Set<ListView>(["all", "board", "calendar", "gantt"]);

/** タブのリンク。押せない見え方は null。一覧・カンバン・概要・カレンダー・ガントは、グループを選んでいれば scope を足す。
 *  一覧・カンバン・カレンダー・ガントは今の URL の帯の欄も足す（自分に関わるもの・概要は足さない） */
function hrefOf(view: ListView, scope: string | null, now: URLSearchParams): string | null {
  if (view === "mine") return "/tickets";
  if (view === "today") return "/tickets?view=today";
  if (isF7(view) && !viewReady(view)) return null;
  const q = new URLSearchParams({ view });
  if (scope) q.set("scope", scope);
  return `/tickets?${(CARRY.has(view) ? carryBand(q, now) : q).toString()}`;
}

const NONE: ListExtra = {};

export function ListViews({
  view,
  scope = null,
  extra = NONE,
}: {
  view: ListView;
  scope?: string | null;
  /** 今の URL の絞りの組（渡さない下絵は足さない） */
  extra?: ListExtra;
}) {
  const now = new URLSearchParams(extra);
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = row.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    const [n, t] = [nav.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (t.left < n.left || t.right > n.right) nav.scrollLeft += t.left - n.left - (n.width - t.width) / 2;
  }, [view]);
  return (
    <nav ref={row} className="k-list-views" aria-label="チケットの見え方">
      {TABS.map((t) => {
        const href = hrefOf(t.view, scope, now);
        return href ? (
          <Link
            key={t.label}
            className="k-list-view"
            data-view={t.view}
            href={href as Route}
            aria-current={t.view === view ? "page" : undefined}
            scroll={false}
          >
            {t.label}
          </Link>
        ) : (
          <span
            key={t.label}
            className="k-list-view"
            data-view={t.view}
            aria-disabled="true"
            title={`${t.label}（準備中）`}
          >
            {t.label}
          </span>
        );
      })}
    </nav>
  );
}
