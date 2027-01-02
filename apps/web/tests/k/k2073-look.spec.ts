// K-2073 の下見の見た目を人が見るための一時のファイル（見本のデータだけ・本物の写しは撮らない）。絵を記録に書き出す。見終わったら消す
import { expect, test } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";

const PC = { width: 1440, height: 900 } as const;
const PHONE = { width: 375, height: 812 } as const;
interface Look {
  name: string;
  path: string;
  size: { width: number; height: number };
  hover?: string;
  press?: string;
  button?: string;
}
const LOOKS: readonly Look[] = [
  { name: "sample", path: "map-sample", size: PC },
  { name: "hover", path: "map-sample", size: PC, hover: "YS-26" },
  { name: "press26", path: "map-sample", size: PC, press: "YS-26" },
  { name: "press32", path: "map-sample", size: PC, press: "YS-32" },
  { name: "only32", path: "map-sample?pick=YS-32&path=1", size: PC },
  { name: "whole", path: "map-sample", size: PC, button: "全体を見る" },
  { name: "many", path: "map-many", size: PC },
  { name: "dark", path: "map-dark", size: PC, press: "YS-32" },
  { name: "phone", path: "map-phone", size: PHONE },
  { name: "phone-path", path: "map-sample?pick=YS-32&path=1", size: PHONE },
  { name: "nolinks", path: "map-no-links", size: PC, press: "YS-26" },
];

for (const look of LOOKS)
  test(`見た目 ${look.name}`, async ({ page }) => {
    await page.setViewportSize(look.size);
    await page.goto(`/dev/mock/v2073-map/${look.path}`);
    await expect(page.locator("[data-mock]")).toBeVisible();
    await hydrated(page);
    if (look.button) await page.getByRole("button", { name: look.button, exact: true }).click();
    if (look.hover) await page.locator(`[data-map-id="${look.hover}"]`).hover();
    if (look.press) await page.locator(`[data-map-id="${look.press}"]`).click();
    const text = (await page.screenshot({ type: "jpeg", quality: 60 })).toString("base64");
    for (let i = 0; i < text.length; i += 4000) console.log(`LOOK ${look.name} ${i / 4000} ${text.slice(i, i + 4000)}`);
  });
