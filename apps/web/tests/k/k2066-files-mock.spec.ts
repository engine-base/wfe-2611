// K-2066「ファイルを付ける」の下見（/dev/mock/v107-gray）の 7 つの状態と、幅 375・768・1440。本番と同じ部品（components/k/talk/files.tsx）で動く。
//   行 ID は 11_tickets/K-2066.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { overflowX } from "./f12-mock-kit";
import { btn } from "./files-mock";

const open = async (page: Page, state: string, width = 1440): Promise<void> => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto(`/dev/mock/v107-gray/v107-files-${state}`))?.status()).toBe(200);
};
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const PLACES = ["チケットを作る画面", "やり取り"] as const;

test("K2066-UI-020 下見：上げている途中は進みと「やめる」、失敗は訳と「もう一度上げる」が、作る画面とやり取りで同じ形で出る", async ({
  page,
}) => {
  await open(page, "up");
  for (const p of PLACES) {
    await expect(part(page, p)).toContainText("上げています… 40%");
    await expect(btn(part(page, p), "議事録.docxを上げるのをやめる")).toBeVisible();
  }
  await open(page, "failed");
  for (const p of PLACES) {
    await expect(part(page, p).getByText("通信が切れて、上げられませんでした")).toHaveCount(2);
    await expect(btn(part(page, p), "見積書.pdfをもう一度上げる")).toBeVisible();
    await expect(btn(part(page, p), "見積書.pdfを外す")).toBeVisible();
  }
});

test("K2066-UI-020 下見：上限を超えた時は、付けられなかった訳が物ごとに出る。空の形には札が無い", async ({ page }) => {
  await open(page, "over");
  for (const p of PLACES) {
    await expect(part(page, p)).toContainText("「動画.mp4」は大きすぎます（3 MB）。1 つ 2 MB までです");
    await expect(part(page, p)).toContainText("「設定.exe」は、安全のため付けられない種類です");
    await expect(part(page, p)).toContainText("付けられるのは 2 個までです。1 個は付けていません");
    await expect(part(page, p)).toContainText("会社で使えるファイルの合計の量を超えます（あと 1 MB）");
    await expect(btn(part(page, p), "条件.txtを外す")).toBeVisible();
  }
  await open(page, "empty");
  await expect(btn(page, "ファイルを選ぶ")).toBeVisible();
  await expect(btn(page, "ファイルを添える")).toBeVisible();
  await expect(page.getByRole("list", { name: "付けた資料" })).toHaveCount(0);
});

test("K2066-UI-020 下見：付いた後は開けて、本文の物だけ外せる。閲覧だけの人とゲストには「外す」が出ない", async ({
  page,
}) => {
  const [open1, off] = ["11月分の請求書.pdfを開く", "11月分の請求書.pdfを外す"];
  await open(page, "on");
  await expect(btn(part(page, "本文"), open1)).toBeVisible();
  await expect(btn(part(page, "本文"), off)).toBeVisible();
  await expect(btn(part(page, "やり取り"), open1)).toBeVisible();
  await expect(btn(part(page, "やり取り"), off)).toHaveCount(0);
  for (const state of ["read", "guest"]) {
    await open(page, state);
    await expect(btn(page, open1).first()).toBeVisible();
    await expect(btn(page, off)).toHaveCount(0);
  }
});

for (const width of [375, 768, 1440]) {
  test(`K2066-UI-021 幅 ${width}：7 つの状態のどれも横にはみ出さない`, async ({ page }) => {
    for (const state of ["empty", "up", "failed", "over", "on", "guest", "read"]) {
      await open(page, state, width);
      await expect(page.locator("h1, h2").first()).toBeVisible();
      expect(await overflowX(page), state).toBeLessThanOrEqual(0);
    }
  });
}
