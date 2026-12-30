// K-2068（並び P-34）：iPhone の形（WebKit・402 の幅・指）で、ファイルを付ける。チケットを作る面・やり取り・AI との会話。PC の形は k2068-files.spec.ts。
//   流れと確かめの中身は _lib/e2e-5-files.ts。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { BASE, prepare } from "../_lib/e2e-5";
import { aiFlow, createFlow, messageFlow } from "../_lib/e2e-5-files";
import { Mailbox } from "../_lib/mailbox";
import { newcomer } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 240_000 });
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
  await prepare(page, true, baseURL ?? BASE);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-506 iPhone の形で、チケットを作る面でファイルと本文の画像を付けて作ると、詳細に出て同じ中身が開き、読み直しても残る。外すと消える", async ({
  page,
}) => {
  const me = await newcomer(page, box, "ファイル");
  await createFlow({ page, phone: true }, me);
});

test("K2068-UI-507 iPhone の形で、やり取りにファイルを付けて書き込むと、同じグループの人が自分の画面で同じ中身を開け、別のグループの人と、見られなくなった人は断られる", async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await newcomer(page, box, "やり取りのファイル");
  await messageFlow({ page, phone: true }, me, browser, baseURL ?? BASE);
});

test("K2068-UI-508 iPhone の形で、AI との会話にファイルを付けて話すと、会話に残って同じ中身が開き、PC に渡った仕事にも同じ中身が付く。同じグループの人は開けない", async ({
  page,
}) => {
  const me = await newcomer(page, box, "会話のファイル");
  await aiFlow({ page, phone: true }, me);
});
