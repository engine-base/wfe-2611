// 自分の設定の第 2 ナビ（K-220・キャンバス MePC の aside.kn-sub）。自分の設定の画面の本文の中に、本文の箱の左に置く。
//   並べ方はキャンバスどおり：アカウント（プロフィール・ログインと安全・つないだ AI＝K-1524・アプリと通知＝K-2036）／分身（PC と使った量・預けたログイン情報）／ワークスペースごと（知らせ）と、一番下に注
//   作った画面（BUILT_ROUTES に在る道）だけ押せる。ほかは出すが押せない（href なし・aria-disabled・Tab で止まらない・正本の使えない状態の薄さ・D-145.9）。
//   目に見える「準備中」の字は出さない（指を置くと title で読める・D-144.1）。件数は本当の数を返す口が無いので出さない（D-144.3）
//   幅：1024 以上は 232px・768〜1023 は 64px（絵だけ）・767 以下は本文の上の横 1 列（横に送れる）。見た目は me-sub.css
import { Menu as M } from "@base-ui/react/menu";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { isBuilt } from "@/lib/built-routes";
import "./me-sub.css";
import { SubPage } from "./page";
import { routeOf } from "./route-of";

/** キャンバス MePC の絵の線をそのまま描く */
const ICON: Record<string, ReactNode> = {
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  bot: (
    <>
      <path d="M12 8V4H8" />
      <rect x="4" y="8" width="16" height="12" rx="2" />
      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
    </>
  ),
  pc: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M10.8 12.2 20 3M16 7l3 3" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
};

export type MeSubKey = "profile" | "login" | "ai" | "app" | "ailink" | "bridge" | "credentials" | "notices";
/** v2 で増える行（K-2000）：渡した見出しのまとまりの末に並ぶ。渡さなければ何も変わらない */
export interface MeSubExtra {
  /** 入れるまとまりの見出し（アカウント／分身／ワークスペースごと） */
  head: string;
  label: string;
  /** 絵の名前（user・lock・bot・pc・key・bell） */
  icon: string;
  href: string;
  /** いま開いている行か */
  current?: boolean;
}
interface Item {
  key: string;
  label: string;
  icon: string;
  /** 行き先（画面がまだ無ければ isBuilt が偽になり、押せない形で出す） */
  href: string;
  /** 渡された行：道の一覧に無くても押せる・いまの場所は渡された値 */
  extra?: boolean;
  here?: boolean;
}
interface Section {
  head: string;
  items: Item[];
}
const SECTIONS: Section[] = [
  {
    head: "アカウント",
    items: [
      { key: "profile", label: "プロフィール", icon: "user", href: "/account" },
      { key: "login", label: "ログインと安全", icon: "lock", href: "/mfa-setup" },
      { key: "ai", label: "つないだ AI", icon: "bot", href: "/account/ai" },
      // どの頁でもいつも出す（K-2036：前はその頁にいる間だけ足していて、移るたびに行が増えたり消えたりした）
      { key: "app", label: "アプリと通知", icon: "bell", href: "/settings/app" },
    ],
  },
  {
    head: "分身",
    items: [
      { key: "ailink", label: "AI との連携", icon: "bot", href: "/account/ai-link" },
      { key: "bridge", label: "PC と使った量", icon: "pc", href: "/setup/bridge" },
      { key: "credentials", label: "預けたログイン情報", icon: "key", href: "/settings/credentials" },
    ],
  },
  {
    head: "ワークスペースごと",
    items: [{ key: "notices", label: "お知らせ", icon: "bell", href: "/notifications" }],
  },
];

/** 渡された行を、見出しが同じまとまりの末に足した並び */
const withExtra = (extra: readonly MeSubExtra[]): Section[] =>
  SECTIONS.map((s) => ({
    head: s.head,
    items: [
      ...s.items,
      ...extra
        .filter((e) => e.head === s.head)
        .map((e) => ({
          key: `extra-${e.label}`,
          label: e.label,
          icon: e.icon,
          href: e.href,
          extra: true,
          here: e.current === true,
        })),
    ],
  }));
/** 本体の行の行き先を差し替えた並び（下見用：差し替えた行は道の一覧に無くても押せる） */
const withHrefs = (
  sections: Section[],
  hrefs: Partial<Record<MeSubKey, string>>,
  current: MeSubKey | undefined,
): Section[] =>
  sections.map((s) => ({
    head: s.head,
    items: s.items.map((it) => {
      const href = it.extra === true ? undefined : hrefs[it.key as MeSubKey];
      return href ? { ...it, href, extra: true, here: it.key === current } : it;
    }),
  }));
/** いま開いている行か（渡された行は渡された値・本体の行は current と同じ key） */
const isHere = (it: Item, current: MeSubKey | undefined): boolean =>
  it.extra === true ? it.here === true : it.key === current;

const pageIf = (here: boolean): "page" | undefined => (here ? "page" : undefined);

function SubItem({ it, current }: { it: Item; current: boolean }) {
  const body = (
    <>
      <span className="k-me-sub-ic">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          {ICON[it.icon]}
        </svg>
      </span>
      <span className="k-me-sub-t">{it.label}</span>
    </>
  );
  if (!current && it.extra !== true && !isBuilt(it.href))
    return (
      <a className="k-me-sub-i" role="link" aria-disabled="true" tabIndex={-1} title={`${it.label}（準備中）`}>
        {body}
      </a>
    );
  return (
    <Link className="k-me-sub-i" href={routeOf(it.href)} title={it.label} aria-current={current ? "page" : undefined}>
      {body}
    </Link>
  );
}

/** 767 以下：横に流れる帯の代わりに「自分の設定 › いまの項目 ▾」のボタン 1 つ。押すと項目を全部、縦の一覧で開く（段 4 の下絵・代表の直し 2026-11-18） */
function MobileSub({ current, sections }: { current: MeSubKey | undefined; sections: Section[] }) {
  const now = sections.flatMap((s) => s.items).find((it) => isHere(it, current));
  return (
    <div className="k-me-sub-m">
      <M.Root>
        {/* 読み上げと声の操作の名前は、見えている字（自分の設定 › いまの項目）で始める。▾ は飾りなので名前に入れない */}
        <M.Trigger
          className="k-btn"
          data-variant="outlined"
          data-size="md"
          aria-label={`自分の設定 › ${now?.label ?? ""}（自分の設定の中を選ぶ）`}
        >
          自分の設定 › {now?.label ?? ""} ▾
        </M.Trigger>
        <M.Portal>
          <M.Positioner className="k-popup-layer" sideOffset={6} align="start">
            <M.Popup className="k-select-popup k-menu">
              {sections.map((s) => (
                <Fragment key={s.head}>
                  <div className="k-menu-head">{s.head}</div>
                  {s.items.map((it) =>
                    !isHere(it, current) && it.extra !== true && !isBuilt(it.href) ? (
                      <M.Item key={it.key} className="k-select-item" disabled title={`${it.label}（準備中）`}>
                        {it.label}
                      </M.Item>
                    ) : (
                      <M.Item
                        key={it.key}
                        className="k-select-item"
                        render={<Link href={routeOf(it.href)} aria-current={pageIf(isHere(it, current))} />}
                      >
                        {it.label}
                      </M.Item>
                    ),
                  )}
                </Fragment>
              ))}
            </M.Popup>
          </M.Positioner>
        </M.Portal>
      </M.Root>
    </div>
  );
}

export interface MeSubProps {
  current?: MeSubKey;
  extra?: readonly MeSubExtra[];
  hrefs?: Partial<Record<MeSubKey, string>>;
}

/** 自分の設定の画面の枠（K-2062）：サブヘッダー「自分の設定」・第 2 ナビ・本文。どの画面もこの 1 つを使う（帯とナビを画面ごとに組み立てない） */
export function MePage({ children, ...nav }: MeSubProps & { children: ReactNode }) {
  return (
    <SubPage title="自分の設定">
      <div className="k-me-wrap">
        <MeSub {...nav} />
        {children}
      </div>
    </SubPage>
  );
}

/** 自分の設定の第 2 ナビ。current は今いる項目。extra は v2 で増える行・hrefs は本体の行の行き先の差し替え（K-2000・どちらも渡さなければ何も変わらない） */
export function MeSub({ current, extra = [], hrefs }: MeSubProps) {
  const base = extra.length > 0 ? withExtra(extra) : SECTIONS;
  const sections = hrefs ? withHrefs(base, hrefs, current) : base;
  return (
    <aside aria-label="自分の設定の中" className="k-me-sub">
      <MobileSub current={current} sections={sections} />
      {sections.map((s) => (
        <Fragment key={s.head}>
          <div className="k-me-sub-h">{s.head}</div>
          {s.items.map((it) => (
            <SubItem key={it.key} it={it} current={isHere(it, current)} />
          ))}
        </Fragment>
      ))}
      <div className="k-me-sub-note">アカウントは 1 人 1 つ。預けたログイン情報とお知らせはワークスペースごと</div>
    </aside>
  );
}
