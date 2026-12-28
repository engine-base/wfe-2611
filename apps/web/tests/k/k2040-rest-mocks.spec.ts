// K-2040「まだ押せない所 8 つの下見を、本番の部品で作る」の画面の試験（実 Chrome）。
//   下見の頁 /dev/mock/v107-gray/v107-rest-* が描けて押せる事と、口を渡さない「今」の形では前と同じく押せない事だけを軽く見る（本番の画面はまだ変えない）。
//   行 ID（K2040-UI-…）は 11_tickets/K-2040.md の表に 1 対 1 で結ぶ
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";

test.use({ timezoneId: "Asia/Tokyo" });

const open = async (page: Page, id: string): Promise<string[]> => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`/dev/mock/v107-gray/${id}`);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  return calls;
};
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K2040-UI-001 一覧：今は選ぶ印が押せない。下見では 2 件が選ばれ、帯に件数と 3 つの操作が出る・「すべて選ぶ」で全部・「選ぶのをやめる」で帯が消える", async ({
  page,
}) => {
  await open(page, "v107-rest-list-now");
  await expectDisabled(page.getByRole("checkbox", { name: "すべて選ぶ", exact: true }));
  await expectDisabled(page.getByRole("checkbox", { name: "EG-126 を選ぶ", exact: true }));
  const calls = await open(page, "v107-rest-pick");
  const bar = page.getByRole("group", { name: "選んだチケットをまとめて変える", exact: true });
  await expect(bar.getByText("2 件を選んでいます", { exact: true })).toBeVisible();
  for (const name of ["担当者を変える", "期限を変える", "親チケットを変える"])
    await expect(bar.getByRole("button", { name, exact: true })).toBeEnabled();
  await page.getByRole("checkbox", { name: "すべて選ぶ", exact: true }).check();
  await expect(bar.getByText("6 件を選んでいます", { exact: true })).toBeVisible();
  await bar.getByRole("button", { name: "選ぶのをやめる", exact: true }).click();
  await expect(bar).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("K2040-UI-002 カレンダー：「開始日〜期限」では EG-126（11/3〜11/5）が 3 日ぶんの 1 本の帯になり、週をまたぐ EG-129 は 2 本に分かれる。並べる日付を「期限」に替えると帯が無くなる", async ({
  page,
}) => {
  const calls = await open(page, "v107-rest-calendar-span");
  const table = page.getByRole("table", { name: "2026年 11月", exact: true });
  await expect(table.locator('li[data-days="3"]', { hasText: "EG-126" })).toHaveCount(1);
  await expect(table.locator("li[data-to-after]", { hasText: "EG-129" })).toHaveCount(1);
  await expect(table.locator("li[data-from-before]", { hasText: "EG-129" })).toHaveCount(1);
  await page.getByRole("combobox", { name: /並べる日付/ }).click();
  await page.getByRole("option", { name: "期限", exact: true }).click();
  await expect(table.locator("li[data-days]")).toHaveCount(0);
  await expect(table.getByRole("link", { name: /EG-126/ })).toHaveCount(1);
  expect(calls).toEqual([]);
});

test("K2040-UI-003 カレンダーの「週」・幅 375：日が縦に並び、題名が字で読め、曜日が日付の横に出る", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page, "v107-gray-calendar-week");
  const cells = page.locator(".k-f7-calendar-table[data-span='week'] td");
  const [first, second] = [await cells.nth(0).boundingBox(), await cells.nth(1).boundingBox()];
  expect(second?.y ?? 0).toBeGreaterThan(first?.y ?? 0);
  await expect(cells.nth(1).getByText("（月）", { exact: true })).toBeVisible();
  await expect(cells.nth(1).getByText("EG-101 山田様に一次返信", { exact: true })).toBeVisible();
});

test("K2040-UI-004 メンバーの 1 人の画面：今は「詳しく」が押せない。下見では押すと「鈴木さんの使った量」の小窓が開く", async ({
  page,
}) => {
  await open(page, "v107-rest-member-now");
  await expect(page.getByRole("button", { name: "詳しく", exact: true })).toHaveAttribute("aria-disabled", "true");
  await open(page, "v107-rest-member");
  await page.getByRole("button", { name: "詳しく", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "鈴木さんの使った量", exact: true })).toBeVisible();
});

test("K2040-UI-005 ガント：まとめ方「担当者」は見出し「鈴木（3）」の下に鈴木の 3 枚、「マイルストーン」は最後に「マイルストーンなし（3）」", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "v107-rest-gantt-owner");
  const grid = page.locator(".k-f7-gantt-body .wx-grid");
  await expect(grid.getByText("鈴木（3）", { exact: true })).toBeVisible();
  await expect(grid.getByText("担当者なし（1）", { exact: true })).toBeVisible();
  await open(page, "v107-rest-gantt-milestone");
  await expect(grid.getByText("マイルストーンなし（3）", { exact: true })).toBeVisible();
});

test("K2040-UI-006 条件を組む：今は「＋ まとまり」が押せない。下見では押すとまとまりが増え、まとまりごと外せる", async ({
  page,
}) => {
  await open(page, "v107-rest-cond-now");
  await expect(page.getByRole("button", { name: "＋ まとまり", exact: true })).toHaveAttribute("aria-disabled", "true");
  await open(page, "v107-rest-cond");
  const groups = page.getByRole("list", { name: "まとまりの条件", exact: true });
  await expect(groups).toHaveCount(1);
  await page.getByRole("button", { name: "＋ まとまり", exact: true }).click();
  await expect(groups).toHaveCount(2);
  await page.getByRole("button", { name: "まとまりごと外す", exact: true }).first().click();
  await expect(groups).toHaveCount(1);
});

test("K2040-UI-007 会話の星：今は「星をつけた会話」が押せない。下見では星を付けて「星をつけた会話」を押すと、星の付いた会話だけになる", async ({
  page,
}) => {
  await open(page, "v107-rest-conv-now");
  const nav = page.getByRole("navigation", { name: "会話の一覧", exact: true });
  for (const name of ["星をつけた会話", "会話を探す"])
    await expect(nav.getByRole("button", { name, exact: true })).toHaveAttribute("aria-disabled", "true");
  await open(page, "v107-rest-conv-star");
  await expect(nav.locator(".k-room-conv")).toHaveCount(5);
  await nav.getByRole("button", { name: "「山田様への返信」に星をつける", exact: true }).click();
  await nav.getByRole("button", { name: "星をつけた会話", exact: true }).click();
  await expect(nav.locator(".k-room-conv")).toHaveCount(3);
});

test("K2040-UI-008 会話を探す：「見積」で 3 つに絞れて当たった所が目立つ。当たらない言葉では「…に当たる会話はありません」・空にすると全部に戻る", async ({
  page,
}) => {
  await open(page, "v107-rest-conv-find");
  const nav = page.getByRole("navigation", { name: "会話の一覧", exact: true });
  const box = nav.getByRole("searchbox", { name: "会話を探す", exact: true });
  await expect(nav.locator(".k-room-conv")).toHaveCount(3);
  await expect(nav.locator("mark").first()).toHaveText("見積");
  await box.fill("たとえば");
  await expect(nav.getByText("「たとえば」に当たる会話はありません", { exact: true })).toBeVisible();
  await box.fill("");
  await expect(nav.locator(".k-room-conv")).toHaveCount(5);
});

test("K2040-UI-009 幅 320・375・430・1280：どの下見の頁も横にはみ出さない", async ({ page }) => {
  for (const width of [320, 375, 430, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const id of [
      "v107-rest-pick",
      "v107-rest-calendar-span",
      "v107-gray-calendar-week",
      "v107-rest-gantt-owner",
      "v107-rest-cond",
      "v107-rest-member",
      "v107-rest-conv-star",
      "v107-rest-conv-find",
    ]) {
      await open(page, id);
      expect(await overflow(page), `${id} 幅 ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
