// K-2068（並び P-16）：iPhone の形（WebKit・402 の幅・指）で、5MB のファイルを画面から Kaname の口を通して置き場まで本当に上げ、AI の案を直して書き終える。
//   流れと確かめの中身は _lib/e2e-3-knowledge.ts（PC の形は k2068-knowledge-upload.spec.ts）。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { openBucket, type Bucket } from "../_lib/bucket";
import { byTouch } from "../_lib/e2e-3";
import { uploadToKnowledge } from "../_lib/e2e-3-knowledge";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { pairedPc } from "../_lib/prep";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let watch: Watch;
/** 5MB の物は、口が置き場の期限つきの住所へ送る。その先に居る台の置き場 */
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

test("K2068-UI-311 iPhone の形でナレッジにファイルをアップロード：5MB のファイルが口を通って置き場まで届き、AI の案を直して書き終えると、読み直しても残る", async ({
  page,
  baseURL,
}) => {
  const me = await newcomer(page, box, "電話のファイル");
  const pc = await pairedPc(page, me.token, "試験の PC");
  try {
    await uploadToKnowledge(page, me, pc, `phone-${uniq()}`, {
      press: byTouch,
      narrow: true,
      editBody: false, // 本文の打ち込みは PC の形で見る（WebKit の台には本物の鍵盤が出ない）
      reroute: () => prepare(page, baseURL ?? BASE),
    });
  } finally {
    await pc.close();
  }
});
