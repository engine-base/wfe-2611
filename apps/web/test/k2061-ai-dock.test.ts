// K-2061「どこでも開ける AI の右のパネル」の単体の試験（ブラウザなし）。行 ID（K2061-UN-…）は 11_tickets/K-2061.md の表と 1 対 1
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Shell, type ShellAi } from "@/components/k";

vi.mock("next/navigation", () => ({
  usePathname: () => "/tickets",
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

const body = createElement("p", null, "会話の欄");
const draw = (ai?: ShellAi): string =>
  renderToStaticMarkup(
    createElement(Shell, {
      role: "R1",
      screen: "tickets",
      crumbs: [{ label: "チケット" }],
      workspace: { name: "見本の会社", initial: "見" },
      member: { name: "見本", initial: "見" },
      bridgeConnected: true,
      theme: "light",
      children: "本文",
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
  it("K2061-UN-002 閉じている時も会話の欄は残り、引き金が閉じた印を持つ", () => {
    const html = draw({ name: "見本のAI", body, defaultOpen: false });
    expect(dockTag(html)).toContain("hidden");
    expect(html).toContain("会話の欄");
    expect(html).toMatch(/aria-label="見本のAIを開く"[^>]*aria-expanded="false"/);
  });
  it("K2061-UN-003 開いた時は引き金の印が開き、画面が足したタブが出る", () => {
    const tab = { label: "やり取り", count: 2, body: createElement("p", null, "書き込み") };
    const html = draw({ name: "見本のAI", body, defaultOpen: true, tab });
    expect(dockTag(html)).not.toContain("hidden");
    expect(html).toMatch(/aria-label="見本のAIを閉じる"[^>]*aria-expanded="true"/);
    expect(html).toContain("やり取り");
    expect(html).toContain("まだ読んでいない書き込み 2 件");
  });
  it("K2061-UN-004 AI を渡さない外枠には、引き金もパネルも出ない", () => {
    const html = draw();
    expect(html).not.toContain("k-dock-open");
    expect(dockTag(html)).toBe("");
  });
});
