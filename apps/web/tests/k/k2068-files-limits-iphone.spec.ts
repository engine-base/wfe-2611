// K-2068（並び P-34）：iPhone の形（WebKit・402 の幅・指）で、付けられるファイルの上限と断り。運営の席だけは PC の形で開く。PC の形は k2068-files-limits.spec.ts。
//   流れと確かめの中身は _lib/e2e-5-limits.ts。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { openBucket, type Bucket } from "../_lib/bucket";
import { BASE, prepare } from "../_lib/e2e-5";
import { bigFlow, planFlow } from "../_lib/e2e-5-limits";
import { Mailbox } from "../_lib/mailbox";
import { newcomer } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let watch: Watch;
/** 4.4MB を超える物は、口が置き場の期限つきの住所へ送る。その先に居る台の置き場 */
let bucket: Bucket;
test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  bucket = await openBucket();
  await box.open();
});
test.afterAll(async () => {
  await box.close();
  await bucket?.close();
});
test.beforeEach(async ({ page, baseURL }) => {
  await prepare(page, true, baseURL ?? BASE);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-509 iPhone の形で、5MB のファイルが口を通って置き場まで届き、付けた後も同じ中身が開く。断る種類・空・数の上限は訳が出る。上げただけの物は本人だけが開けて、期限を過ぎると開けない", async ({
  page,
  baseURL,
}) => {
  const me = await newcomer(page, box, "大きいファイル");
  await bigFlow({ page, phone: true }, me, bucket, () => prepare(page, true, baseURL ?? BASE));
});

test("K2068-UI-510 iPhone の形で、運営がプランの「1 つのファイルの大きさ」を変えると、付けられていた大きさのファイルが会社の画面で訳つきで断られる。開き直しても同じ", async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await newcomer(page, box, "プランの上限");
  await planFlow({ page, phone: true }, me, browser, baseURL ?? BASE);
});
