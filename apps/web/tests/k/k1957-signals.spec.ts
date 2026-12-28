// K-1957「期限間近・詰まりの印を出す日数を会社が決める」の画面の試験（実 Chrome・行 ID は 11_tickets/K-1957.md の表と 1 対 1）。
//   ログイン・外枠・役は本物。設定の口だけを網の手前で差し替える（f10-ops-kit.ts）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { WS_NAME, openAt } from "./f10-kit";
import { err, mockOps, settings } from "./f10-ops-kit";

const PATH = "/settings/company";
const card = (page: Page) => page.getByRole("region", { name: "期限と詰まりの印", exact: true });
const box = (page: Page, name: string) => card(page).getByRole("combobox", { name: `${name}の日数` });
const choose = async (page: Page, name: string, days: string) => {
  await box(page, name).click();
  await page.getByRole("option", { name: days, exact: true }).click();
};
let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

test("K1957-UI-001 正常：3 つの行に今の日数（2 日・7 日・3 日）。期限間近を 5 日に変えると選んだ 1 つだけを 1 回送り、字が「5 日」になる（読み直さない）", async ({
  page,
}) => {
  const m = await mockOps(page);
  await openAt(page, owner.token, PATH, 1440);
  await expect(box(page, "期限間近")).toContainText("2 日");
  await expect(box(page, "保留が続いて詰まり")).toContainText("7 日");
  await expect(box(page, "返事が無くて詰まり")).toContainText("3 日");
  await choose(page, "期限間近", "5 日");
  await expect(box(page, "期限間近")).toContainText("5 日");
  await expect.poll(() => m.of("signals").map((c) => c.body)).toEqual([{ due_soon_days: 5 }]);
  await expect.poll(() => m.count("settings")).toBe(1);
});

test("K1957-UI-002 失敗：503 なら区画の赤い箱に正本の文・日数は前のまま・もう一度選べる", async ({ page }) => {
  const m = await mockOps(page);
  m.queue("signals", err(503, "E-PAGE-003"));
  await openAt(page, owner.token, PATH, 1440);
  await choose(page, "保留が続いて詰まり", "14 日");
  await expect(card(page).locator(".k-callout, [role=alert]").first()).toBeVisible();
  await expect(box(page, "保留が続いて詰まり")).toContainText("7 日");
  await choose(page, "保留が続いて詰まり", "14 日");
  await expect(box(page, "保留が続いて詰まり")).toContainText("14 日");
  await expect.poll(() => m.count("signals")).toBe(2);
});

test("K1957-UI-003 利用者の状態と境目：管理者でない人（access.admin が偽）は選べない。並びに無い 21 日の会社でも今の値が出る。幅 375 で横にはみ出さない", async ({
  page,
}) => {
  await mockOps(page, {
    settings: settings({
      access: { admin: false, billing: true, delete_workspace: false },
      signals: { due_soon_days: 21, stuck_hold_days: 7, stuck_reply_days: 3 },
    }),
  });
  await openAt(page, owner.token, PATH, 375);
  await expect(box(page, "期限間近")).toContainText("21 日");
  await expectDisabled(box(page, "期限間近"));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test("K1957-MK-001 下絵 v107-signals：3 つの日数が選べて字が変わる。口は呼ばない", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto("/dev/mock/v107-gray/v107-signals");
  await choose(page, "返事が無くて詰まり", "5 日");
  await expect(box(page, "返事が無くて詰まり")).toContainText("5 日");
  await expect.poll(() => calls.length).toBe(0);
});
