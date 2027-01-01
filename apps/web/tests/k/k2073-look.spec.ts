// K-2073 の下見の見た目を人が見るための一時のファイル（見本のデータだけ）。絵を記録に書き出す。見終わったら消す
import { expect, test } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";

for (const [name, id, width, height, press] of [
  ["sample", "map-sample", 1440, 900, ""],
  ["selected", "map-sample", 1440, 900, "YS-32"],
  ["many", "map-many", 1440, 900, ""],
  ["dark", "map-dark", 1440, 900, ""],
  ["phone", "map-phone", 375, 812, ""],
  ["nolinks", "map-no-links", 1440, 900, ""],
] as const)
  test(`見た目 ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/dev/mock/v2073-map/${id}`);
    await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
    await hydrated(page);
    if (press) await page.locator(`[data-map-id="${press}"]`).click();
    const text = (await page.screenshot({ type: "jpeg", quality: 60 })).toString("base64");
    for (let i = 0; i < text.length; i += 4000) console.log(`LOOK ${name} ${i / 4000} ${text.slice(i, i + 4000)}`);
  });
