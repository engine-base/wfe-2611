// 「AI との連携」の下絵（/dev/mock/v107-gray/v107-ai-link…）の画面の試験（実 Chrome）。行 ID（K1948-MK-…）は 11_tickets/K-1948.md の表に 1 対 1 で結ぶ。
//   下絵は本番の部品 AiLink に見本の値を渡すだけ（口は呼ばない）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";

const BASE = "/dev/mock/v107-gray";
type Id = "v107-ai-link" | "v107-ai-link-waiting" | "v107-ai-link-done" | "v107-ai-link-no-pc";
const state = async (page: Page, id: Id) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`${BASE}/${id}`);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  return calls;
};
const card = (page: Page) => page.getByRole("region", { name: "AI との連携", exact: true });
const row = (page: Page, ai: "claude" | "chatgpt") => card(page).locator(`li[data-ai="${ai}"]`);

test("K1948-MK-001 下絵 v107-ai-link：同じカードに Claude と ChatGPT の 2 行。Claude は「連携済み」でボタンなし・ChatGPT は「まだ連携していません」と押せる「ChatGPT と連携する」。口は呼ばない", async ({
  page,
}) => {
  const calls = await state(page, "v107-ai-link");
  await expect(card(page).getByRole("listitem")).toHaveCount(2);
  const claude = row(page, "claude");
  await expect(claude).toHaveAttribute("data-state", "linked");
  await expect(claude.getByText("連携済み", { exact: true })).toBeVisible();
  await expect(claude.getByText("MacBook Pro ・ 12/27 10:12 に確かめました", { exact: true })).toBeVisible();
  await expect(claude.getByRole("button")).toHaveCount(0);
  const gpt = row(page, "chatgpt");
  await expect(gpt).toHaveAttribute("data-state", "unlinked");
  await expect(gpt.getByText("まだ連携していません", { exact: true })).toBeVisible();
  await expect(gpt.getByRole("button", { name: "ChatGPT と連携する", exact: true })).toBeEnabled();
  await expect(card(page).locator("[data-ai-reason]")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("K1948-MK-002 下絵 v107-ai-link-waiting：ChatGPT は「連携の途中」・待っている文と入口のリンク（新しいタブ・https）と「やめる」。「ChatGPT と連携する」は出ない", async ({
  page,
}) => {
  await state(page, "v107-ai-link-waiting");
  const gpt = row(page, "chatgpt");
  await expect(gpt).toHaveAttribute("data-state", "waiting");
  await expect(gpt.getByText("連携の途中", { exact: true })).toBeVisible();
  await expect(
    gpt.getByText("ブラウザで ChatGPT にログインして、許可してください。終わると、ここが「連携済み」に変わります", {
      exact: true,
    }),
  ).toBeVisible();
  const link = gpt.getByRole("link", { name: "この入口", exact: true });
  await expect(link).toHaveAttribute("href", /^https:\/\//);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(gpt.getByRole("button", { name: "やめる", exact: true })).toBeEnabled();
  await expect(gpt.getByRole("button", { name: "ChatGPT と連携する", exact: true })).toHaveCount(0);
});

test("K1948-MK-003 下絵 v107-ai-link-done：Claude も ChatGPT も「連携済み」でボタンは無い", async ({ page }) => {
  await state(page, "v107-ai-link-done");
  for (const ai of ["claude", "chatgpt"] as const) {
    await expect(row(page, ai)).toHaveAttribute("data-state", "linked");
    await expect(row(page, ai).getByText("連携済み", { exact: true })).toBeVisible();
  }
  await expect(card(page).getByRole("button")).toHaveCount(0);
});

test("K1948-MK-004 下絵 v107-ai-link-no-pc：「Claude と連携する」は押せない形で、理由の 1 行がボタンに結ばれている。「ChatGPT と連携する」は PC が無くても押せる（インストールは要らない）", async ({
  page,
}) => {
  await state(page, "v107-ai-link-no-pc");
  const reason = card(page).locator("[data-ai-reason]");
  await expect(reason).toHaveText("先に「PC と使った量」で、この PC をつないでください");
  const id = await reason.getAttribute("id");
  expect(id).toBeTruthy();
  const claude = card(page).getByRole("button", { name: "Claude と連携する", exact: true });
  await expectDisabled(claude);
  await expect(claude).toHaveAttribute("aria-describedby", id ?? "");
  const chatgpt = card(page).getByRole("button", { name: "ChatGPT と連携する", exact: true });
  await expect(chatgpt).toBeEnabled();
  await expect(chatgpt).not.toHaveAttribute("aria-describedby", /.+/);
  await expect(row(page, "chatgpt").getByText("インストールは要りません")).toBeVisible();
});

test("K1948-MK-005 下絵 v107-ai-link・-waiting 幅 375・1440：頁が横にはみ出さない", async ({ page }) => {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const id of ["v107-ai-link", "v107-ai-link-waiting"] as const) {
      await state(page, id);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${id} 幅 ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test("K1948-MK-006 下絵 v107-ai-link・-no-pc：同じ頁に「AI を動かす場所」のカードが 1 つ。行は「あなたの PC」「今の動かし方」の 1 行だけでボタンなし。題は「自分の設定：AI との連携」で、「AI の経路」「準備中」の字は頁に無い", async ({
  page,
}) => {
  for (const id of ["v107-ai-link", "v107-ai-link-no-pc"] as const) {
    await state(page, id);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("自分の設定：AI との連携");
    await expect(card(page)).toHaveCount(1);
    const route = page.getByRole("region", { name: "AI を動かす場所", exact: true });
    await expect(route.locator("li")).toHaveCount(1);
    await expect(route.locator("li").getByText("あなたの PC", { exact: true })).toBeVisible();
    await expect(route.locator("li").getByText("今の動かし方", { exact: true })).toBeVisible();
    await expect(route.getByRole("button")).toHaveCount(0);
    await expect(page.getByText("AI の経路")).toHaveCount(0);
    await expect(page.getByText("準備中")).toHaveCount(0);
  }
});
