"use client";
// 運営の画面の入れ物（K-946）。/ops の頁を運営の外枠（ops-shell）で包む。顧客の外枠は使わない（D-156.1）。
//   外枠の口（getOpsShell）を 1 回読み、401・403 FORBIDDEN（入っていない・役が違う）は運営のログインへ（顧客の画面へは送らない）、
//   403 MFA_REQUIRED（パスキーを付けるだけのセッション・K-945）は /ops/setup へ。ほかの失敗は数の印だけ出さない（文は足さない）。
//   /ops/login と /ops/setup は包まない（外枠の口を呼ばない）。右上の人はログインの人（認証の部品のセッションの名前）
//   左のメニューは、その人のできること（答えの operator.caps）に無い項目は出さない（D-192.1・K-1563・opsNavShow）。
//   答えを待つ間と答えが読めないとき（503・網の切れ・E-AUTH-010・caps の形が違う）は、この PC に残した運営の印（lib/shell-view の
//   kaname.shell-view-ops）の前回のできることで決めた項目だけを数の印なしで出す（後から増えも減りもしない・D-192.3）。
//   印が無い（印 kaname.token が無いときも）・caps を持たない古い印ならメニューの所に棒。待つ間の本文は棒で、頁は答えの後に描く（頁の口を答えの前に呼ばない）
import { ClipboardList, FileText, Route as RouteIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { PageLoading, Toaster } from "@/components/k";
import { routeOf } from "@/components/k/route-of";
import type { Crumb } from "@/components/k/shell";
import { getToken } from "@/lib/api/client";
import { signOut } from "@/lib/auth";
import { useSession } from "@/lib/auth/session";
import { clearOpsView, readOpsView, type OpsView } from "@/lib/shell-view";
import { THEME_COOKIE, parseTheme, type Theme } from "@/lib/theme";
import { OPS_NAV, OPS_TEAM_NAV, OpsShell, type OpsExtraNav, type OpsNavItem, type OpsScreen } from "./ops-shell";
import { opsBellHref, opsNavShow, opsSearchHref } from "./ops-nav-shape";
import { useOpsShell } from "./use-ops-shell";

/** 包まない道（ログインと、パスキーを付ける画面） */
export const OPS_OPEN_PATHS = ["/ops/login", "/ops/setup"] as const;
/** 左のバーの本番の行き先 */
export const OPS_HREFS: Record<OpsNavItem["key"], string> = {
  home: "/ops",
  support: "/ops/support",
  notices: "/ops/notices",
  billing: "/ops/billing",
  skills: "/ops/skills",
  plans: "/ops/plans",
  team: "/ops/team",
};

const HOME = "/ops";

/** 戻す先は /ops の中の道だけ（//・http・/login・/ops/login などは /ops・TP-AUTH-08） */
export function safeOpsNext(next: string | null): string {
  if (!next || next.includes("\\") || next.startsWith("//")) return HOME;
  const path = next.split(/[?#]/)[0]!;
  if (path !== HOME && !path.startsWith(`${HOME}/`)) return HOME;
  if (path === "/ops/login" || path.startsWith("/ops/login/")) return HOME;
  return next;
}

const isOpen = (path: string) => OPS_OPEN_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** 道から、左のバーの印を付ける画面を決める（ワークスペースの一覧と 1 社はワークスペース） */
export function opsScreenOf(path: string): OpsScreen {
  for (const it of [...OPS_NAV, OPS_TEAM_NAV])
    if (it.key !== "home" && under(path, OPS_HREFS[it.key])) return it.screens[0]!;
  return "ops-home";
}
const navOf = (screen: OpsScreen) =>
  [...OPS_NAV, OPS_TEAM_NAV].find((it) => it.screens.includes(screen)) ?? OPS_NAV[0]!;

/** 左のバーの、OPS_NAV の下に足す行（v2 で本体に入った画面。下見 /dev/mock/v2 の左のバーと同じ名前・同じ印・同じ置き場。
 *  運営の人なら誰でも読める頁なので、できることでは出し分けない・D-200.4・D-200.5・D-200.16）。画面が本体に入るたびに 1 行足す */
export const OPS_EXTRA: readonly Omit<OpsExtraNav, "current">[] = [
  { label: "運営の記録", href: "/ops/audit", icon: ClipboardList },
  { label: "AI の動かし方と使用量", href: "/ops/llm", icon: RouteIcon },
  { label: "開示資料", href: "/ops/disclosure", icon: FileText },
];
/** いまの道が、足した行の頁か（そうなら OPS_NAV のどの項目にも印を付けない） */
export const opsExtraOf = (path: string) => OPS_EXTRA.find((x) => under(path, x.href));
const extraNavOf = (path: string): OpsExtraNav[] => OPS_EXTRA.map((x) => ({ ...x, current: under(path, x.href) }));

/** 頁が渡した「いまの場所」と、その頁の道。道が違えば使わない（移った先に前の頁の字を残さない） */
interface PageCrumbs {
  path: string;
  crumbs: Crumb[];
}
/** 頁が外枠の「いまの場所」を渡す口（渡さなければ左のバーの項目の名前 1 つ） */
const CrumbsContext = createContext<((c: PageCrumbs | null) => void) | null>(null);
/** 描く前に渡す（描いた後に渡すと、既定の字が 1 回出てから替わる・K-2038） */
export function useOpsCrumbs(crumbs: Crumb[]): void {
  const set = useContext(CrumbsContext);
  const path = usePathname() ?? HOME;
  const key = JSON.stringify(crumbs);
  useLayoutEffect(() => {
    set?.({ path, crumbs: JSON.parse(key) as Crumb[] });
    return () => set?.(null);
  }, [set, path, key]);
}

const noSubscribe = () => () => {};
/** 見た目（cookie）。サーバーでは light */
function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${THEME_COOKIE}=`));
  return parseTheme(hit?.slice(THEME_COOKIE.length + 1));
}
const serverTheme = (): Theme => "light";

/** 印があるときだけ残した運営の印を読む（印が無ければ使わない＝運営でない人に運営のメニューを見せない） */
const keptOpsView = (): OpsView | null => (getToken() ? readOpsView() : null);
const noView = (): OpsView | null => null;
/** 答えのできること：字の並びのときだけ（data は形が違うとき operator を答えのまま持つ） */
const capsOfAnswer = (operator: unknown): string[] | undefined => {
  const caps = typeof operator === "object" && operator !== null ? (operator as { caps?: unknown }).caps : undefined;
  return Array.isArray(caps) && caps.every((c) => typeof c === "string") ? (caps as string[]) : undefined;
};

function Frame({ path, children }: { path: string; children: ReactNode }) {
  const router = useRouter();
  const shell = useOpsShell();
  const { session } = useSession();
  const [given, setGiven] = useState<PageCrumbs | null>(null);
  const kept = useSyncExternalStore(noSubscribe, keptOpsView, noView);
  const theme = useSyncExternalStore(noSubscribe, readTheme, serverTheme);
  /** ログアウト：手元の印と残した運営の印を消して運営のログインへ（頁ごと読み直すので問いの答えも捨てる） */
  const leave = () => {
    void signOut().finally(() => {
      clearOpsView();
      window.location.assign("/ops/login");
    });
  };
  const r = shell.data;
  useEffect(() => {
    if (r?.kind === "login") router.replace(`/ops/login?next=${encodeURIComponent(path + window.location.search)}`);
    else if (r?.kind === "setup") router.replace("/ops/setup");
  }, [r, router, path]);
  // 移る間は描かない（入っていない人に運営のメニューを見せない）
  if (r?.kind === "login" || r?.kind === "setup") return null;
  const extra = opsExtraOf(path);
  const screen = extra ? null : opsScreenOf(path);
  const here = extra?.label ?? navOf(screen ?? "ops-home").label;
  const extraNav = extraNavOf(path);
  const name = session?.user.name || session?.user.email || "";
  // 丸の色は人の id から決まる。答えの前も残した印の member_id で塗る（別の色からのちらつきを出さない・K-1690）
  const operator = { name, initial: name.slice(0, 1), ...(kept ? { id: kept.member_id } : {}) };
  // 残した前回のできること（印あり・caps ありのときだけ・D-192.3）
  const keptCaps = kept?.caps;
  const waiting = shell.isPending;
  // 待つ間も答えの後も、返す木の形は 1 つ（K-2038）。形を替えると外枠ごと作り直しになり、左のメニューと上の帯が消えて出直す。
  // 答えのできることが有ればそれで出し数の印は答えの数、無ければ残した前回のできること（数の印なし）、それも無ければ棒（D-192.1・D-192.3）
  const caps = r?.kind === "ok" ? capsOfAnswer(r.data.operator) : undefined;
  const nav = caps
    ? { show: opsNavShow(caps), badges: r?.kind === "ok" ? r.counts : {} }
    : keptCaps
      ? { show: opsNavShow(keptCaps), badges: {} }
      : { pending: true };
  // 上の帯（K-1915）：できることが分かっているときだけ探す欄を使える形に。鈴は問い合わせを見られる人だけ（数は答えの数）
  const show = caps ? opsNavShow(caps) : keptCaps ? opsNavShow(keptCaps) : undefined;
  const bell = opsBellHref(show);
  const unassigned = caps && r?.kind === "ok" ? r.counts.support : undefined;
  // 人の色の id は外枠の口の operator.member_id（members.id＝/ops/team の行の id と同じ）。ログインの id は渡さない（K-1487）
  const me = r?.kind === "ok" ? (r.data.operator as { member_id?: unknown } | undefined)?.member_id : undefined;
  return (
    <CrumbsContext.Provider value={setGiven}>
      <OpsShell
        screen={screen}
        crumbs={given?.path === path ? given.crumbs : waiting && !keptCaps ? [] : [{ label: here }]}
        {...nav}
        extraNav={extraNav}
        operator={{ ...operator, ...(typeof me === "string" ? { id: me } : {}) }}
        hrefs={OPS_HREFS}
        {...(show ? { onSearch: (q: string) => router.push(routeOf(opsSearchHref(q))) } : {})}
        {...(bell ? { noticesHref: bell, ...(unassigned ? { notices: unassigned } : {}) } : {})}
        onSignOut={leave}
        theme={theme}
      >
        {waiting ? <PageLoading /> : children}
      </OpsShell>
    </CrumbsContext.Provider>
  );
}

export function OpsFrame({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/ops";
  if (isOpen(path)) return <>{children}</>;
  // 小さな知らせ（notify）の置き場。頁は notify を呼ぶだけなので、顧客の外枠（ticket-shell）と同じく外枠が 1 つ置く
  return (
    <Toaster>
      <Frame path={path}>{children}</Frame>
    </Toaster>
  );
}
