"use client";
// 外枠の左のメニューの行（K-25・K-2017 で shell.tsx から分けた）：絵・1 行・中を持つまとまり。
//   まとまり（台帳 → 台帳・台帳の形）は、通した下絵（/dev/mock/v2 の左のメニュー）と同じ動き：字を押すとまとまりの頭の画面へ、
//   右端の山形のボタンで中を開く・閉じる。最初はいまいるまとまりだけ開き、開閉は覚えない（画面が替わると元に戻る）
import {
  Building2,
  ChevronDown,
  ChevronRight,
  CircleUser,
  ClipboardList,
  Inbox,
  LifeBuoy,
  ListChecks,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import type { NavItem } from "./nav-model";
import { routeOf } from "./route-of";
import "./nav-link.css";

/** キャンバス（Main・MobileList）の絵の線をそのまま描く（flow の icon の名前と同じ鍵・K-138） */
const CANVAS_ICON: Record<string, ReactNode> = {
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  check: <path d="M20 6 9 17l-5-5" />,
  bot: (
    <>
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
    </>
  ),
  book: <path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5a2.5 2.5 0 0 0 0 5H20" />,
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </>
  ),
  building: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
};
/** キャンバスに絵が無い項目は部品の絵 */
const OTHER_ICON: Record<string, LucideIcon> = {
  "circle-user": CircleUser,
  inbox: Inbox,
  "life-buoy": LifeBuoy,
  // v2 で増えた主ナビ（K-2017・下絵 /dev/mock/v2 の左のメニューと同じ絵）
  "list-checks": ListChecks,
  "clipboard-list": ClipboardList,
  "building-2": Building2,
};
export const NavIcon = ({ name, size = 16 }: { name: string; size?: number }) => {
  const lines = CANVAS_ICON[name];
  if (lines)
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        {lines}
      </svg>
    );
  const C = OTHER_ICON[name] ?? CircleUser;
  return <C size={size} aria-hidden="true" strokeWidth={2} />;
};

/** 左のメニュー・下のタブの 1 行 */
export function NavLink({ it, compact }: { it: NavItem; compact?: boolean }) {
  const body = (
    <>
      <NavIcon name={it.icon} size={compact ? 20 : 16} />
      <span className="k-nav-label">{compact ? (it.tab ?? it.label) : it.label}</span>
      {it.badge ? (
        <b className="k-nav-badge" aria-label={`${it.badge} 件`}>
          {it.badge}
        </b>
      ) : null}
    </>
  );
  if (it.pending)
    return (
      <span
        className="k-nav-item"
        data-compact={compact || undefined}
        role="link"
        aria-disabled="true"
        tabIndex={0}
        title={`${it.label}（準備中）`}
      >
        {body}
      </span>
    );
  return (
    <Link
      className="k-nav-item"
      data-compact={compact || undefined}
      href={routeOf(it.href)}
      title={it.label}
      aria-current={it.current ? "page" : undefined}
    >
      {body}
    </Link>
  );
}

export interface NavGroupProps {
  it: NavItem;
  subs: readonly NavItem[];
  /** いま見ている画面。替わったら、押して決めた開閉を使わない */
  here: string;
}

/** 中を持つまとまり。いまの場所の印は中の行に付くので、閉じているあいだだけまとまりの行に付ける（印がどこにも無い形にしない） */
export function NavGroup({ it, subs, here }: NavGroupProps) {
  const subId = useId();
  const [memo, setMemo] = useState<{ here: string; open: boolean } | null>(null);
  const open = memo?.here === here ? memo.open : it.current;
  const Mark = open ? ChevronDown : ChevronRight;
  return (
    <>
      <div className="k-nav-parent" data-open={open || undefined} data-here={it.current || undefined}>
        <NavLink it={open ? { ...it, current: false } : it} />
        <button
          type="button"
          className="k-nav-more"
          aria-expanded={open}
          aria-controls={open ? subId : undefined}
          aria-label={`${it.label}の中を${open ? "閉じる" : "開く"}`}
          title={open ? "閉じる" : "開く"}
          onClick={() => setMemo({ here, open: !open })}
        >
          <Mark size={16} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <ul id={subId} className="k-nav-subs" aria-label={`${it.label}の中`}>
          {subs.map((s) => (
            <li key={s.key}>
              <SubLink it={s} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** まとまりの中の 1 行（絵は無い） */
function SubLink({ it }: { it: NavItem }) {
  const label = <span className="k-nav-label">{it.label}</span>;
  if (it.pending)
    return (
      <span className="k-nav-sub" role="link" aria-disabled="true" tabIndex={0} title={`${it.label}（準備中）`}>
        {label}
      </span>
    );
  return (
    <Link className="k-nav-sub" href={routeOf(it.href)} title={it.label} aria-current={it.current ? "page" : undefined}>
      {label}
    </Link>
  );
}
