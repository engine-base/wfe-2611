// v1.0.7 K-1955「実行の記録の小窓の札（すべて・通った・落ちた）で並びを絞る」の画面の試験（実 Chrome・実装より先に積む）。
//   正の下絵：/dev/mock/v107-gray/v107-run-log-filter（本番の部品 RunLogDialog に見本の 4 件：動いている 1・通った 1・止まった 1・やめた 1）。
//   絞るのは読み終えた並びだけ（口は呼ばない）。行 ID（K1955-UI-…）は 11_tickets/K-1955.md の表に 1 対 1 で結ぶ。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Asia/Tokyo" });

const ID = "v107-run-log-filter";
const open = async (page: Page) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`/dev/mock/v107-gray/${ID}`);
  await expect(page.locator(`[data-mock="${ID}"]`)).toBeAttached();
  await expect(dlg(page)).toBeVisible();
  return calls;
};
const dlg = (page: Page) => page.getByRole("dialog", { name: "実行の記録" });
const chip = (page: Page, name: string | RegExp) =>
  dlg(page).getByRole("group", { name: "絞り込み", exact: true }).getByRole("button", { name });
const rows = (page: Page) => dlg(page).getByRole("listitem");

test("K1955-UI-001 開いた形：札は「すべて 4」「通った」「落ちた」の 3 つで、どれも押せる形（aria-disabled でない・Tab で止まる）。「すべて 4」が押された形・並びは 4 件。口は呼ばない", async ({
  page,
}) => {
  const calls = await open(page);
  const chips = dlg(page).getByRole("group", { name: "絞り込み", exact: true }).getByRole("button");
  await expect(chips).toHaveCount(3);
  await expect(chips).toHaveText(["すべて 4", "通った", "落ちた"]);
  for (let i = 0; i < 3; i++) {
    await expect(chips.nth(i)).not.toHaveAttribute("aria-disabled", "true");
    await expect(chips.nth(i)).not.toHaveAttribute("tabindex", "-1");
  }
  await expect(chip(page, "すべて 4")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "通った")).toHaveAttribute("aria-pressed", "false");
  await expect(rows(page)).toHaveCount(4);
  await expect.poll(() => calls.length).toBe(0);
});

test("K1955-UI-002 「通った」を押す：終わった実行（終わりました）の 1 件だけになり、「通った」が押された形・「すべて 4」は外れる（数は全部の件数のまま）", async ({
  page,
}) => {
  await open(page);
  await chip(page, "通った").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("終わりました");
  await expect(chip(page, "通った")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "すべて 4")).toHaveAttribute("aria-pressed", "false");
});

test("K1955-UI-003 「落ちた」を押す：止まりました・やめました の 2 件だけ（動いています・終わりました は出ない）。「すべて 4」を押すと 4 件に戻る。口は呼ばない", async ({
  page,
}) => {
  const calls = await open(page);
  await chip(page, "落ちた").click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText("止まりました");
  await expect(rows(page).nth(1)).toContainText("やめました");
  await expect(dlg(page).getByText("動いています")).toHaveCount(0);
  await expect(dlg(page).getByText("終わりました")).toHaveCount(0);
  await chip(page, "すべて 4").click();
  await expect(rows(page)).toHaveCount(4);
  await expect.poll(() => calls.length).toBe(0);
});

test("K1955-UI-004 キーボード：札に Tab で乗り、Enter で絞れる", async ({ page }) => {
  await open(page);
  await chip(page, "落ちた").focus();
  await page.keyboard.press("Enter");
  await expect(chip(page, "落ちた")).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(2);
});

test("K1955-UI-005 幅 375：札の列と板が横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});
