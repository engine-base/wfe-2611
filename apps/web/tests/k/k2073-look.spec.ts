// K-2073 の下見の見た目を人が見るための一時のファイル（見本のデータだけ）。絵を記録に書き出す。見終わったら消す
import { expect, test, type Page } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";

const press = (name: string) => async (page: Page) => {
  await page.getByRole("button", { name, exact: true }).click();
};
/** 開いた時は見えていない箱も在るので、探す欄から選ぶ */
const pick = (number: string) => async (page: Page) => {
  const search = page.getByRole("searchbox", { name: "番号か題名で探す" });
  await search.fill(number);
  await expect(page.getByText("1 件（Enter で次へ）", { exact: true })).toBeVisible();
  await search.press("Enter");
  await expect(page.getByRole("complementary", { name: "選んだチケット", exact: true })).toBeVisible();
  await search.fill("");
};
const none = async (): Promise<void> => {};

for (const [name, id, width, height, act] of [
  ["sample", "map-sample", 1440, 900, none],
  ["selected", "map-sample", 1440, 900, pick("YS-32")],
  ["heads", "map-sample", 1440, 900, pick("YS-40")],
  ["smaller", "map-sample", 1440, 900, press("小さくする")],
  ["whole", "map-sample", 1440, 900, press("全体を見る")],
  ["many", "map-many", 1440, 900, none],
  ["manywhole", "map-many", 1440, 900, press("全体を見る")],
  ["dark", "map-dark", 1440, 900, none],
  ["phone", "map-phone", 375, 812, none],
  ["phonemap", "map-phone", 375, 812, press("地図")],
  ["nolinks", "map-no-links", 1440, 900, none],
] as const)
  test(`見た目 ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/dev/mock/v2073-map/${id}`);
    await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
    await hydrated(page);
    await act(page);
    // 地図は描き直しの後に撮る（押した直後の 1 枚を撮らない）
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const text = (await page.screenshot({ type: "jpeg", quality: 60 })).toString("base64");
    for (let i = 0; i < text.length; i += 4000) console.log(`LOOK ${name} ${i / 4000} ${text.slice(i, i + 4000)}`);
  });
