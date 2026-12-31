// K-2068（P-08・P-09・iPhone の形）：会話の星と探す・画面をまたいで使う右のパネル・作る画面の会話。
//   流れは _lib/e2e-2-talk.ts（PC の形と同じ手順を指で触る・WebKit）。Enter は改行になり、送るのはボタン。作り物は AI の答えだけ（CLI の偽物）。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { startTalkBridge, type Hand } from "../_lib/e2e-2";
import { createTalkFlow, dockFlow, starFlow } from "../_lib/e2e-2-talk";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { recordPage, type PageRecord } from "../_lib/page-record";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
let bridge: { stop: () => void } | null = null;
let record: PageRecord;

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
test.beforeEach(async ({ page, baseURL }) => {
  await openHttp(page.context(), baseURL ?? "http://127.0.0.1:3124");
  await ownIp(page.context(), 80);
  await hideRealBridge(page);
  record = recordPage(page);
});
test.afterEach(async () => {
  if (test.info().status !== "passed") await record.keep(test.info());
  bridge?.stop();
  bridge = null;
});

/** ログインした人と、つながった PC */
async function enter(page: Page, tag: string): Promise<[Hand, Newcomer]> {
  const me = await newcomer(page, box, tag);
  const hand = { page, phone: true };
  bridge = await startTalkBridge(hand, me);
  return [hand, me];
}

test("K2068-UI-219 iPhone の形で 2 つ話して片方に星を付け、星だけに絞り、話した中身の言葉で探す。読み直しても星が残る", async ({
  page,
}) => {
  await starFlow(...(await enter(page, "電話の星")));
});

test("K2068-UI-220 iPhone の形で、右のパネルの Enter は改行。書きかけのまま画面を移っても続き、チケットの詳細で 2 つのタブを使い、見ている物を外して送る。読み直しても、会話の画面でも読める", async ({
  page,
}) => {
  await dockFlow(...(await enter(page, "電話のパネル")));
});

test("K2068-UI-221 iPhone の形で、作る画面の会話も同じ右のパネルに出て、作ると会話がそのチケットに付く", async ({
  page,
}) => {
  await createTalkFlow(...(await enter(page, "電話で作る")));
});
