// v1.0.7 K-1965「詰まっています」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K1965-…）は 11_tickets/K-1965.md の表に 1 対 1。詳細は k395-progress-kit、一覧は f7-list-mock の差し替え。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { mockMine } from "./f7-list-mock";
import { item, open, rowsOf, table } from "./list-mock";
import { openDetail, progressApi } from "./k395-progress-kit";

test.use({ timezoneId: "Asia/Tokyo" });

const mark = (page: Page) => page.locator('.k-detail-bands .k-f7-due-mark[data-kind="stuck"]');
const up = (page: Page) => page.getByRole("button", { name: "「詰まっています」と上げる", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "「詰まっています」と上げます" });
const why = (page: Page) => dialog(page).getByRole("textbox", { name: "何に詰まっているか" });
const go = (page: Page) => dialog(page).getByRole("button", { name: "上げる", exact: true });

test("K1965-UI-001 詳細：上げるボタン → 理由を書くまで「上げる」は押せない → 上げると口は 1 回（stuck_reason だけ）・印と理由が出る。「外す」で null を 1 回送り、ボタンに戻る", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing", stuck: null });
  await openDetail(page);
  await up(page).click();
  await expectDisabled(go(page));
  await why(page).fill(" 先方の返事が来ない ");
  await go(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(mark(page)).toHaveText("詰まっています");
  await expect(page.locator(".k-detail-bands")).toContainText("先方の返事が来ない");
  await expect.poll(() => p.patches).toEqual([{ stuck_reason: "先方の返事が来ない" }]);
  await page.locator(".k-detail-bands").getByRole("button", { name: "外す", exact: true }).click();
  await expect(up(page)).toBeVisible();
  await expect(mark(page)).toHaveCount(0);
  await expect.poll(() => p.patches[1]).toEqual({ stuck_reason: null });
});

test("K1965-UI-002 失敗：口が 503 なら小窓は開いたままで書いた字が残り、もう一度押すと通る", async ({ page }) => {
  const p = await progressApi(page, { stage: "doing", stuck: null });
  await openDetail(page);
  p.fail.push({ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
  await up(page).click();
  await why(page).fill("確認待ち");
  await go(page).click();
  await expect.poll(() => p.patches.length).toBe(1);
  await expect(why(page)).toHaveValue("確認待ち");
  await go(page).click();
  await expect(mark(page)).toHaveCount(1);
});

test("K1965-UI-003 自動の詰まり：保留が続いた・返事が無いの訳が出て「外す」は無い。見るだけの人・完了・答えに stuck が無いときは、上げるボタンが無い", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "hold", stuck: { by: "hold", reason: null, days: 7 } });
  await openDetail(page);
  await expect(mark(page)).toHaveCount(1);
  await expect(page.locator(".k-detail-bands")).toContainText("保留が 7 日続いています");
  await expect(page.getByRole("button", { name: "外す", exact: true })).toHaveCount(0);
  p.s = { stage: "doing", stuck: { by: "handover", reason: null, days: 3 } };
  await openDetail(page);
  await expect(page.locator(".k-detail-bands")).toContainText("渡しの返事が 3 日ありません");
  for (const s of [
    { stage: "doing", stuck: null, can: false },
    { stage: "done", stuck: null },
    { stage: "doing" },
  ] as const) {
    p.s = { ...s };
    await openDetail(page);
    await expect(up(page), JSON.stringify(s)).toHaveCount(0);
  }
});

test("K1965-UI-004 一覧：口の due_soon 4 は「あと 4 日」・null は印なし（2 日以内でも画面で数え直さない）・stuck の行に「詰まっています」と訳。押せない形ではない・幅 768 ではみ出さない", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-04T08:00:00+09:00"));
  await mockMine(page, {
    rows: () => [
      item(1, { due_on: "2026-11-08", due_soon: 4, stuck: null }),
      item(2, { due_on: "2026-11-05", due_soon: null, stuck: null }),
      item(3, { due_on: "2026-12-01", due_soon: null, stuck: { by: "hold", reason: null, days: 7 } }),
    ],
  });
  await open(page, "/tickets", 768);
  await expect(rowsOf(page)).toHaveCount(3);
  const rowOf = (n: string) => table(page).locator("tbody tr[data-ticket]", { hasText: n });
  await expect(rowOf("EG-101").locator('[data-kind="soon"]')).toHaveText("あと 4 日");
  await expect(rowOf("EG-102").locator(".k-f7-due-mark")).toHaveCount(0);
  const stuck = rowOf("EG-103").locator('[data-kind="stuck"]');
  await expect(stuck).toHaveText("詰まっています");
  await expect(stuck).not.toHaveAttribute("aria-disabled", "true");
  await expect(rowOf("EG-103")).toContainText("保留が 7 日続いています");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test("K1965-MK-001 下絵 v107-stuck：理由の小窓と 3 つの訳の印が出る・口は呼ばない", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto("/dev/mock/v107-gray/v107-stuck");
  await expect(page.locator('[data-mock="v107-stuck"]')).toBeVisible();
  await expect(page.locator('.k-f7-due-mark[data-kind="stuck"]')).toHaveCount(3);
  await up(page).click();
  await expect(dialog(page)).toBeVisible();
  expect(calls).toEqual([]);
});
