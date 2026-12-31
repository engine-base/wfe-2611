// 調べるための一時の形（K-2072・本線へ入れない）：はじめての案内が出ない時の口の行き来を残す
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { recordPage, type PageRecord } from "../_lib/page-record";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 150_000 });
const box = new Mailbox();
let record: PageRecord;
test.beforeAll(async () => {
  test.setTimeout(INSTALL_MS + 60_000);
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
test.beforeEach(async ({ page, baseURL }) => {
  await openHttp(page.context(), baseURL ?? "http://127.0.0.1:3124");
  await ownIp(page.context(), 79);
  await hideRealBridge(page);
  record = recordPage(page);
});
test.afterEach(async () => {
  if (test.info().status !== "passed") await record.keep(test.info());
});
for (let i = 1; i <= 60; i++)
  test(`K2068-UI-217 調べ ${i}`, async ({ page }) => {
    await newcomer(page, box, `調べ ${i}`);
    for (let n = 0; n < 3; n++) {
      expect((await page.goto("/tickets"))?.status()).toBe(200);
      const side = page.getByRole("complementary", { name: "はじめての案内", exact: true });
      await expect(side.getByRole("link", { name: "メンバーを招く", exact: true })).toBeVisible();
    }
  });
