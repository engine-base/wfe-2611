// K-2061「どこでも開ける AI の右のパネル」の単体の試験（ブラウザなし）。行 ID（K2061-UN-…）は 11_tickets/K-2061.md の表と 1 対 1
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PageHeader, Shell, SubPage, type ShellAi } from "@/components/k";
import { WsHead } from "@/features/F10/invite/views";
import { RoomHead } from "@/features/F5/room/head";
import { ScopeHead } from "@/features/F7/overview/head";

vi.mock("next/navigation", () => ({
  usePathname: () => "/tickets",
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

const body = createElement("p", null, "会話の欄");
const head = createElement(PageHeader, { title: "見本の画面" });
const draw = (ai?: ShellAi, page: ReactNode = head): string =>
  renderToStaticMarkup(
    createElement(Shell, {
      role: "R1",
      screen: "tickets",
      crumbs: [{ label: "チケット" }],
      workspace: { name: "見本の会社", initial: "見" },
      member: { name: "見本", initial: "見" },
      bridgeConnected: true,
      theme: "light",
      children: page,
      ...(ai ? { ai } : {}),
    }),
  );
/** パネルの開きのタグだけ */
const dockTag = (html: string): string => /<aside[^>]*id="k-ai-dock"[^>]*>/.exec(html)?.[0] ?? "";

describe("どこでも開ける AI の右のパネル", () => {
  it("K2061-UN-001 会話の画面では引き金だけが在り、パネルは出ない", () => {
    const html = draw({ name: "見本のAI", body, here: true, defaultOpen: true });
    expect(html).toContain('aria-label="見本のAIに書く"');
    expect(dockTag(html)).toBe("");
    expect(html).not.toContain("会話の欄");
  });
  it("K2061-UN-002 初めて開くまで会話の欄を描かず（口を読まない）、引き金が閉じた印を持つ", () => {
    const html = draw({ name: "見本のAI", body, defaultOpen: false });
    expect(dockTag(html)).toContain("hidden");
    expect(html).not.toContain("会話の欄");
    expect(html).toMatch(/aria-label="見本のAIを開く"[^>]*aria-expanded="false"/);
  });
  it("K2061-UN-003 開いた時は引き金は隠れてパネルの × に替わり、画面が足したタブが出る", () => {
    const tab = { label: "やり取り", count: 2, body: createElement("p", null, "書き込み") };
    const html = draw({ name: "見本のAI", body, defaultOpen: true, tab });
    expect(dockTag(html)).not.toContain("hidden");
    expect(/<button[^>]*k-dock-open[^>]*>/.exec(html)?.[0]).toContain("hidden");
    expect(html).toContain('aria-label="閉じる"');
    expect(html).toContain("やり取り");
    expect(html).toContain("まだ読んでいない書き込み 2 件");
  });
  it("K2061-UN-004 AI を渡さない外枠には、引き金もパネルも出ない", () => {
    const html = draw();
    expect(html).not.toContain("k-dock-open");
    expect(dockTag(html)).toBe("");
  });
  it("K2061-UN-005 サブヘッダーの部品は、どれも引き金をちょうど 1 つ持つ", () => {
    const heads: Record<string, ReactNode> = {
      見出しの帯: head,
      足した帯: createElement(SubPage, { title: "見本", children: "中身" }),
      一覧の頭: createElement(ScopeHead, { title: "見本", tabs: null }),
      部屋の頭: createElement(RoomHead, { name: "見本のAI", initial: "見", sub: "見本", active: "talk" }),
      会社の帯: createElement(WsHead, { name: "見本の会社", initial: "見" }),
    };
    for (const [name, page] of Object.entries(heads)) {
      const html = draw({ name: "見本のAI", body, defaultOpen: false }, page);
      expect(html.match(/k-dock-open/g), name).toHaveLength(1);
      expect(html.indexOf("k-dock-open"), name).toBeGreaterThan(html.indexOf("<main"));
    }
  });
});
