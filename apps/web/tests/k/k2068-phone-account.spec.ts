// K-2068（並び P-26・P-29）：iPhone の形（WebKit・402 の幅・指）で、請求書払いと、招待・ワークスペース・お気に入りを本物の口で最後まで押す。
//   流れは PC の形（k2068-my-account.spec.ts）と同じ物を _lib/e2e-3.ts から使う。決済会社は呼ばない。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { ON_PHONE, byTouch, inviteFrom, joinMakeFavorite, otherPc, payByInvoice } from "../_lib/e2e-3";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
let watch: Watch;

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
const BASE = "http://127.0.0.1:3124";
async function prepare(page: Page, base: string): Promise<void> {
  await openHttp(page.context(), base);
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
}
test.beforeEach(async ({ page, baseURL }) => {
  await prepare(page, baseURL ?? BASE);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-313 iPhone の形で請求書払いにする：カードは準備中で選べず、請求書払いで確定すると、読み直しても残る", async ({
  page,
}) => {
  const me = await newcomer(page, box, "電話の請求書");
  await payByInvoice(page, me, byTouch);
});

test("K2068-UI-310 iPhone の形で、届いた招待で参加し、新しいワークスペースを作り、グループをお気に入りに入れて外す。どれも読み直して残る", async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await newcomer(page, box, "電話で招かれる側");
  const hostPage = await otherPc(browser, undefined, (ctx) => openHttp(ctx, baseURL ?? BASE));
  const host = await inviteFrom(hostPage, box, me);
  await hostPage.context().close();
  await joinMakeFavorite(page, me, host, `電話の会社 ${uniq()}`, ON_PHONE);
});
