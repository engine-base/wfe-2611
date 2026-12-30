// K-2068（P-25・PC）：2 段階認証で入れなくなった人が、ログインの画面から運営に問い合わせ、運営が 2 つの確かめをそろえて外すと入れる。
//   ログイン・口・DB は本物。メールは CI の受け箱で受ける。要る確かめの決まり（全部の会社に効く）は変えない。
//   筋の中身は _lib/e2e-4.ts の twoFactorHelp（iPhone の形は k2068-two-factor-help-iphone.spec.ts）。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { opsDesk, twoFactorHelp, type OpsDesk } from "../_lib/e2e-4";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let desk: OpsDesk | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(async () => {
  await desk?.close();
  desk = null;
});

test("K2068-UI-406 2 段階認証で入れなくなった人がログインの画面から問い合わせると、運営は番号と会社への確かめがそろった時だけ外せて、本人が入れるようになる。運営の記録と会社の記録に残る", async ({
  page,
  browser,
}) => {
  const boss = await browser.newContext();
  const bossPage = await boss.newPage();
  await ownIp(boss, 74);
  await ownIp(page.context(), 74);
  await hideRealBridge(bossPage);
  await hideRealBridge(page);
  const bossWatch = watchPage(bossPage);
  const watch = watchPage(page);
  const me = await newcomer(bossPage, box, "2 段階");
  desk = await opsDesk(browser, "2 段階");
  await twoFactorHelp({ box, boss: { me, page: bossPage }, page, press: (at) => at.click(), desk });
  expect(watch.take(), "本人の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(bossWatch.take(), "会社の管理者の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(desk.watch.take(), "運営の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  await boss.close();
});
