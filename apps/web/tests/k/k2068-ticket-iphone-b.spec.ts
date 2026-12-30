// K-2068 の端から端の試験（iPhone の形・WebKit・チケットまわりの 2）：カンバン（P-04）・まとめて変える（P-05）・カレンダー（P-07）。
//   流れは _lib/e2e-1.ts（PC の形と同じ手順を指で触る）。ガントはスマホに出さない作りなので、案内の字が出る事を見る
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { boardFlow, bulkFlow, calendarFlow } from "../_lib/e2e-1";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
let watch: Watch;

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
test.beforeEach(async ({ page, baseURL }) => {
  await openHttp(page.context(), baseURL ?? "http://127.0.0.1:3124");
  await ownIp(page.context(), 75);
  await hideRealBridge(page);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-116 iPhone の形でカンバン：窓で状態を替えると列が移る。読み直しても残る", async ({ page }) => {
  await boardFlow({ page, phone: true }, await newcomer(page, box, "電話のカンバン"));
});

test("K2068-UI-117 iPhone の形で 3 件を選び、期限・担当者・親をまとめて変える。通らない物は訳つきで分かれ、読み直しても残る", async ({
  page,
}) => {
  await bulkFlow({ page, phone: true }, await newcomer(page, box, "電話でまとめて"));
});

test("K2068-UI-118 iPhone の形でカレンダーを帯・週にする。読み直しても同じ見え方と時刻。ガントは案内の字が出る", async ({
  page,
}) => {
  const s = await calendarFlow({ page, phone: true }, await newcomer(page, box, "電話のカレンダー"));
  expect((await page.goto(`/tickets?view=gantt&scope=${s.scope}`))?.status()).toBe(200);
  await expect(page.locator(".k-f7-gantt-phone-note")).toHaveText(
    /スマホではガントを出しません。カレンダーか一覧で見てください/,
  );
});
