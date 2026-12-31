// K-2068（P-25・iPhone の形）：2 段階認証で入れなくなった人が、電話のログインの画面から問い合わせ、外してもらって電話で入る。
//   本人だけが iPhone の形（_lib/webkit-phone.ts の WebKit・402 の幅・指で触る）。運営と会社の管理者は PC の形で開く。
//   ログイン・口・DB は本物。メールは CI の受け箱で受ける。筋の中身は _lib/e2e-4.ts の twoFactorHelp。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { opsDesk, PC_FORM, twoFactorHelp, type OpsDesk } from "../_lib/e2e-4";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { sideways, watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let desk: OpsDesk | null = null;
let watch: Watch | null = null;
test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
test.afterEach(async () => {
  if (test.info().status !== "passed") await watch?.record.keep(test.info());
  await desk?.close();
  desk = null;
});

test("K2068-UI-407 iPhone の形で、2 段階認証で入れなくなった人がログインの画面から問い合わせ、運営が確かめをそろえて外すと、電話で入れる。運営の記録と会社の記録に残る", async ({
  page,
  browser,
  baseURL,
}) => {
  const base = baseURL ?? "http://127.0.0.1:3124";
  const boss = await browser.newContext(PC_FORM);
  const bossPage = await boss.newPage();
  await openHttp(boss, base);
  await openHttp(page.context(), base);
  await ownIp(boss, 74);
  await ownIp(page.context(), 74);
  await hideRealBridge(bossPage);
  await hideRealBridge(page);
  const bossWatch = watchPage(bossPage);
  watch = watchPage(page);
  const me = await newcomer(bossPage, box, "電話の 2 段階");
  desk = await opsDesk(browser, "電話の 2 段階", {
    context: PC_FORM,
    prepare: (p) => openHttp(p.context(), base),
  });
  await twoFactorHelp({ box, boss: { me, page: bossPage }, page, press: (at) => at.tap(), desk });
  await expect.poll(() => sideways(page), { message: "入った先が横にはみ出さない" }).toBeLessThanOrEqual(0);
  expect(watch.take(), "本人の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(bossWatch.take(), "会社の管理者の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(desk.watch.take(), "運営の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  await boss.close();
});
