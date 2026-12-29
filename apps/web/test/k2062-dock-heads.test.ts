// K-2062「AI の右のパネルを本体の全画面につなぐ」の頭の試験（ブラウザなし）。行 ID（K2062-HD-…）は 11_tickets/K-2062.md の表と 1 対 1
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MePage, PageBody, PageHeader, PageLoading, Shell, SubPage, type ShellAi } from "@/components/k";
import { MeSubFrame } from "@/components/k/me-sub-frame";
import { AdminFrame } from "@/features/F10/ws/admin-frame";
import { LogPage } from "@/features/F10/ws/log";
import { CreateHead } from "@/features/F4/create-ticket/create-head";
import { ListHead } from "@/features/F4/ticket-list/list-page";
import { ApprovalsHead } from "@/features/F5/approve-complete/queue";
import { ListState } from "@/features/F11/requests/list-state";
import { SkillsView } from "@/features/V2/skills/views";

vi.mock("next/navigation", () => ({
  usePathname: () => "/tickets",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/features/F10/ws/use-is-admin", () => ({ useIsAdmin: () => true }));
vi.mock("@/features/F10/ws/use-company-name", () => ({
  useCompanyName: () => "見本の会社",
  useCompanyLogo: () => ({ url: null, coming: false }),
}));

const AI: ShellAi = { name: "見本のAI", body: createElement("p", null, "会話の欄"), defaultOpen: false };
const draw = (page: ReactNode, ai: ShellAi | null = AI): string =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(Shell, {
        role: "R1",
        screen: "tickets",
        crumbs: [{ label: "見本" }],
        workspace: { name: "見本の会社", initial: "見" },
        member: { name: "見本", initial: "見" },
        bridgeConnected: true,
        theme: "light",
        children: page,
        ...(ai ? { ai } : {}),
      }),
    ),
  );
const triggers = (html: string): number => html.match(/k-dock-open/g)?.length ?? 0;
/** 引き金を囲む帯の開きのタグ（引き金の直前の header） */
const headOf = (html: string): string =>
  html
    .slice(0, html.indexOf("k-dock-open"))
    .match(/<header[^>]*>/g)
    ?.at(-1) ?? "";

/** 中身の側の見出し（どれも、1 つ上に帯が在れば引き金を出さない） */
const inner: Record<string, ReactNode> = {
  見出しの帯: createElement(PageBody, { children: createElement(PageHeader, { title: "見本" }) }),
  読み込み中: createElement(PageLoading, { title: "見本" }),
  題だけの外枠: createElement(MeSubFrame, { titleId: "t", label: "見本", children: "中身" }),
};

describe("画面の頭の引き金", () => {
  const heads: Record<string, ReactNode> = {
    チケットの一覧: createElement(ListHead, { view: "all", scope: { state: "none" }, extra: {} }),
    "チケットの一覧（グループの答え待ち）": createElement(ListHead, {
      view: "all",
      scope: { state: "pending" },
      extra: {},
    }),
    チケットを作る: createElement(CreateHead, {}),
    "チケットを作る（読み込み中）": createElement(CreateHead, { loading: true }),
    承認待ち: createElement(ApprovalsHead, { total: 3 }),
    "承認待ち（読み込み中）": createElement(ApprovalsHead, { total: null }),
    スキル: createElement(SkillsView, { aiName: "見本のAI", skills: [], content: "中身" }),
    "スキル（権限なし）": createElement(SkillsView, { aiName: "見本のAI", skills: [], denied: true }),
    頁の読み込み中: createElement(PageLoading, { title: "見本" }),
    "頁の読み込み中（題がまだ）": createElement(PageLoading, {}),
    "届いた依頼（空・読めない）": createElement(ListState, { children: "中身" }),
  };
  for (const [name, page] of Object.entries(heads))
    it(`K2062-HD-001 ${name}：引き金がちょうど 1 つ、帯の中に在る`, () => {
      const html = draw(page);
      expect(triggers(html)).toBe(1);
      expect(headOf(html)).toContain("k-page-head");
    });

  it("K2062-HD-002 AI を渡さない外枠では、どの帯にも引き金が出ない", () => {
    for (const [name, page] of Object.entries({ ...heads, ...inner })) expect(triggers(draw(page, null)), name).toBe(0);
  });

  for (const [name, page] of Object.entries(inner)) {
    it(`K2062-HD-003 足した帯（SubPage）の中の ${name}：引き金は増えず、足した帯に 1 つだけ`, () => {
      const html = draw(createElement(SubPage, { title: "見本", children: page }));
      expect(triggers(html)).toBe(1);
      expect(headOf(html)).toContain("k-subbar");
    });
    it(`K2062-HD-004 会社の帯（AdminFrame）の下の ${name}：引き金は増えず、会社の帯に 1 つだけ`, () => {
      const html = draw(createElement(AdminFrame, { active: "settings", children: page }));
      expect(triggers(html)).toBe(1);
      expect(html.indexOf("k-dock-open")).toBeGreaterThan(html.indexOf("k-inv-ws"));
      expect(html.indexOf("k-dock-open")).toBeLessThan(html.indexOf("k-me-wrap"));
    });
  }

  it("K2062-HD-005 自分の設定の枠（MePage）：題「自分の設定」の帯に引き金が 1 つ・第 2 ナビと中身はその下に 1 組", () => {
    const html = draw(createElement(MePage, { current: "profile", children: inner["題だけの外枠"] }));
    expect(triggers(html)).toBe(1);
    expect(headOf(html)).toContain("k-subbar");
    expect(html).toContain("<b>自分の設定</b>");
    expect(html.match(/class="k-me-wrap"/g)).toHaveLength(1);
    expect(html.match(/<aside[^>]*class="k-me-sub"/g)).toHaveLength(1);
    expect(html.indexOf('class="k-me-wrap"')).toBeGreaterThan(html.indexOf("k-subpage-body"));
  });

  it("K2062-HD-006 記録：管理者は会社の帯に 1 つ、管理者でない人は足した帯に 1 つ", () => {
    const log = (manager: boolean) => createElement(LogPage, { entries: [], manager });
    const admin = draw(createElement(AdminFrame, { active: "log", children: log(false) }));
    const other = draw(createElement(SubPage, { title: "記録", children: log(true) }));
    expect(triggers(admin)).toBe(1);
    expect(triggers(other)).toBe(1);
    expect(headOf(other)).toContain("k-subbar");
  });
});

// ---------------------------------------------------------------- 字で読む見張り（新しい画面が帯を直に書いても漏れないように）
const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string): string => readFileSync(join(WEB, p), "utf8");
const sources = (dir: string): string[] =>
  readdirSync(join(WEB, dir)).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(join(WEB, p)).isDirectory()) return n === "(dev)" ? [] : sources(p);
    return p.endsWith(".tsx") ? [p] : [];
  });

const UNDER_ME = "自分の設定の帯（MePage）の下の見出し";
const UNDER_WS = "会社の帯（AdminFrame）の下の見出し";
/** 引き金を置かない見出しと、その訳。1 つ上の帯が引き金を持つか、社内の外枠の外の画面 */
const NO_SLOT: Record<string, string> = {
  "components/k/me-sub-frame.tsx": UNDER_WS,
  "features/F1/security/views.tsx": UNDER_ME,
  "features/F3/connect-pc/pc-frame.tsx": UNDER_ME,
  "features/F3/credentials/credentials-screen.tsx": UNDER_ME,
  "features/F3/credentials/views.tsx": UNDER_ME,
  "features/F9/members/views.tsx": "下絵だけが使う（会社の帯の下）",
  "features/F9/settings/views.tsx": UNDER_WS,
  "features/F10/account/login.tsx": UNDER_ME,
  "features/F10/account/notify.tsx": UNDER_ME,
  "features/F10/account/profile.tsx": UNDER_ME,
  "features/F10/ai/me-ai-screen.tsx": UNDER_ME,
  "features/F10/ai/ws-ai-screen.tsx": UNDER_WS,
  "features/F10/ai-link/ai-link-screen.tsx": UNDER_ME,
  "features/F10/member/views.tsx": UNDER_WS,
  "features/F10/members/views.tsx": UNDER_WS,
  "features/F10/ws/log.tsx": "会社の帯か、足した帯（題「記録」・管理者でない人）の下の見出し",
  "features/F10/ws/settings.tsx": UNDER_WS,
  "features/F12/ops/tenant-frame.tsx": "運営の画面（社内の外枠の外）",
  "features/V2/app-setup/views.tsx": UNDER_ME,
  "features/V2/llm-routes/views.tsx": UNDER_WS,
  "features/V2/today/flow.tsx": "下絵だけが使う（本物の画面は ticket-list/list-page.tsx の頭）",
};
/** チケットの詳細は外枠をつなぐ側が帯を上げる（K-2062 の分け方）。どちらの形でも、この見張りは止めない */
const DETAIL = new Set(["features/F4/create-ticket/detail-head.tsx", "features/F4/doc/detail-views.tsx"]);

describe("帯を直に書く所の見張り", () => {
  const writers = ["components", "features", "app"]
    .flatMap(sources)
    .filter((p) => /className=[{"`][^\n]*k-page-head(?![-\w])/.test(read(p)));

  it("K2062-HD-007 k-page-head を直に書くファイルは、引き金（AiDockSlot）を置くか、置かない訳の表に在る", () => {
    expect(writers.length).toBeGreaterThan(10);
    const missing = writers.filter((p) => !read(p).includes("<AiDockSlot />") && !(p in NO_SLOT) && !DETAIL.has(p));
    expect(missing).toEqual([]);
  });
  it("K2062-HD-008 置かない訳の表に、もう無いファイル・引き金を置いたファイルが残っていない", () => {
    const stale = Object.keys(NO_SLOT).filter((p) => !writers.includes(p) || read(p).includes("<AiDockSlot />"));
    expect(stale).toEqual([]);
  });
  it("K2062-HD-009 頭の無かった画面は、どれも足した帯（SubPage・MePage）を使う", () => {
    const uses: Record<string, RegExp> = {
      "features/F10/account/me-shell.tsx": /<MePage current=/,
      "features/F3/connect-pc/pc-frame.tsx": /<MePage current="bridge"/,
      "features/F3/credentials/credentials-screen.tsx": /<MePage current="credentials"/,
      "features/F1/security/security-screen.tsx": /<MePage current="login"/,
      "features/F9/knowledge/knowledge-page.tsx": /<SubPage title="ナレッジ"/,
      "features/F11/requests/requests-page.tsx": /<SubPage title=\{TITLE\}/,
      "features/F4/versions/versions-page.tsx": /<SubPage title="チケット"/,
      "features/F4/repeat/repeat-page.tsx": /<SubPage title="チケット"/,
      "features/F10/ws/audit-screen.tsx": /<SubPage title=\{SECTION_LABEL\}/,
    };
    for (const [p, mark] of Object.entries(uses)) expect(read(p), p).toMatch(mark);
  });
});
