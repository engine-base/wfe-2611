"use client";
// 外枠の左のメニューの行（K-25・K-2017 で shell.tsx から分けた）：絵・1 行・中を持つ行。
//   中を持つ行（台帳・K-2035）は行の全体が開け閉めのボタンで、中に会社の物の名前（台帳の名前）が並ぶ。中身は外枠の口 navInside で受ける
//   （部品は口を読まない）。下見 /dev/mock/v2 も同じ部品を使う
import {
  Building2,
  ChevronDown,
  ChevronRight,
  CircleUser,
  ClipboardList,
  Inbox,
  LifeBuoy,
  ListChecks,
  Target,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useState, type ReactNode } from "react";
import type { NavItem } from "./nav-model";
import { routeOf } from "./route-of";
import { NavSkel } from "./skeleton";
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
  target: Target,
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

/** 中の行の部品が「いまの場所の印は中の行に付いた」を伝える口 */
export type OnHere = (here: boolean) => void;
export interface NavGroupProps {
  it: NavItem;
  /** 中の行（NavSubs）。開いている間だけ描く＝口を読むのも開いた時だけ */
  inside: (onHere: OnHere) => ReactNode;
}

/** 中を持つ行（K-2035）：行のどこを押しても開く・閉じる（どこへも移らない）。最初は、いまいるまとまりだけ開く。
 *  押して決めた開閉は、まとまりを出入りした時だけ元に戻す（中のタブ・台帳を替えても変わらない）。
 *  いまの場所の印は 1 つだけ：中の行に付いていれば中、閉じている・まだ付けられない間（読む間・1 件の頁など）はこの行 */
export function NavGroup({ it, inside }: NavGroupProps) {
  const boxId = useId();
  const [now, setNow] = useState({ here: it.current, open: it.current });
  const [marked, setMarked] = useState(false);
  if (now.here !== it.current) setNow({ here: it.current, open: it.current });
  const { open } = now;
  const Mark = open ? ChevronDown : ChevronRight;
  return (
    <>
      <button
        type="button"
        className="k-nav-item k-nav-group"
        aria-expanded={open}
        aria-controls={open ? boxId : undefined}
        aria-current={it.current && !(open && marked) ? "page" : undefined}
        title={it.label}
        onClick={() => setNow({ here: it.current, open: !open })}
      >
        <NavIcon name={it.icon} />
        <span className="k-nav-label">{it.label}</span>
        <Mark className="k-nav-mark" size={16} aria-hidden="true" />
      </button>
      {open ? (
        <div id={boxId} className="k-nav-inside">
          {inside(setMarked)}
        </div>
      ) : null}
    </>
  );
}

/** 中の 1 行 */
export interface NavSubRow {
  key: string;
  label: string;
  href: string;
  current?: boolean;
  /** 行き先がまだ無い（押せない形・下見だけ） */
  pending?: boolean;
  onPick?: () => void;
}
export interface NavSubsProps {
  /** 並びの名前（読み上げ） */
  label: string;
  /** 行。まだ読んでいる間は null（棒を出す） */
  rows: readonly NavSubRow[] | null;
  /** 0 個の時の 1 行 */
  none: { label: string; href: string };
  /** 読めなかった時だけ渡す：押すと読み直す 1 行になる */
  onRetry?: (() => void) | undefined;
  onHere?: OnHere | undefined;
}

const RETRY = "読めません。もう一度読む";

/** 中の行の並び：読む間は棒・読めない時は読み直す 1 行・0 個は none の 1 行 */
export function NavSubs({ label, rows, none, onRetry, onHere }: NavSubsProps) {
  const here = !onRetry && (rows?.some((r) => r.current) ?? false);
  useLayoutEffect(() => {
    onHere?.(here);
    return () => onHere?.(false);
  }, [onHere, here]);
  if (onRetry)
    return (
      <ul className="k-nav-subs" aria-label={label}>
        <li>
          <button type="button" className="k-nav-sub" onClick={onRetry}>
            <span className="k-nav-label">{RETRY}</span>
          </button>
        </li>
      </ul>
    );
  if (rows === null)
    return (
      <div className="k-nav-subs" role="status" aria-label="読み込んでいます…">
        <NavSkel w="half" />
        <NavSkel w="wide" />
      </div>
    );
  const shown: readonly NavSubRow[] = rows.length > 0 ? rows : [{ key: "none", ...none }];
  return (
    <ul className="k-nav-subs" aria-label={label}>
      {shown.map((r) => (
        <li key={r.key}>
          <SubLink r={r} />
        </li>
      ))}
    </ul>
  );
}

/** 中の 1 行（絵は無い） */
function SubLink({ r }: { r: NavSubRow }) {
  const label = <span className="k-nav-label">{r.label}</span>;
  if (r.pending)
    return (
      <span className="k-nav-sub" role="link" aria-disabled="true" tabIndex={0} title={`${r.label}（準備中）`}>
        {label}
      </span>
    );
  return (
    <Link
      className="k-nav-sub"
      href={routeOf(r.href)}
      title={r.label}
      aria-current={r.current ? "page" : undefined}
      onClick={r.onPick}
    >
      {label}
    </Link>
  );
}
