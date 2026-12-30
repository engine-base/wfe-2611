// K-2068（P-14・P-33・iPhone の形）：台帳を作って 1 件を足して動かす・右の列の字から画面へ行く・概要の数とカレンダーの日の小窓。
//   流れは _lib/e2e-2-ledger.ts と _lib/e2e-2-overview.ts（PC の形と同じ手順を指で触る・WebKit）。ログイン・口・DB は本物。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { ledgerFlow } from "../_lib/e2e-2-ledger";
import { overviewFlow, sideFlow } from "../_lib/e2e-2-overview";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 150_000 });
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
  await ownIp(page.context(), 79);
  await hideRealBridge(page);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-216 iPhone の形で台帳の形を決めて保存し、メニューの台帳から 1 件を足し、直し、段階を動かす。読み直しても残る", async ({
  page,
}) => {
  await newcomer(page, box, "電話の台帳");
  await ledgerFlow({ page, phone: true });
});

test("K2068-UI-217 iPhone の形で、チケットの画面の下に続くはじめての案内と、下のタブ・メニューから、それぞれの画面に着く", async ({
  page,
}) => {
  await sideFlow({ page, phone: true }, await newcomer(page, box, "電話の右の列"));
});

test("K2068-UI-218 iPhone の形で概要の残りの量と分類ごとの数が合い、カレンダーの日の小窓からその日が期限のチケットを作る。読み直しても残る", async ({
  page,
}) => {
  await overviewFlow({ page, phone: true }, await newcomer(page, box, "電話の概要"));
});
