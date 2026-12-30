// K-2068 の端から端の試験（iPhone の形・WebKit・チケットまわりの 1）：今日やること（P-01）・渡されたもの（P-02）・0 件から AI と話して作る（P-03）。
//   流れは _lib/e2e-1.ts と _lib/e2e-1-ai.ts（PC の形と同じ手順を指で触る）。AI の答えだけは CI 用の PC の代わりが返す
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { dayFlow, handFlow } from "../_lib/e2e-1";
import { connectFromCreate, talkFlow } from "../_lib/e2e-1-ai";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { probeTalk, type TalkProbe } from "../_lib/talk-probe";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
let watch: Watch;
let probe: TalkProbe;

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
test.beforeEach(async ({ page, baseURL }) => {
  await openHttp(page.context(), baseURL ?? "http://127.0.0.1:3124");
  await ownIp(page.context(), 71);
  await hideRealBridge(page);
  watch = watchPage(page);
  probe = await probeTalk(page);
});
test.afterEach(async () => {
  await probe.save(test.info());
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-112 iPhone の形で今日やること：選んで確定し、1 件を終わりにし、残りを明日へ送って締める。読み直しても残る", async ({
  page,
}) => {
  await dayFlow({ page, phone: true }, await newcomer(page, box, "電話の今日"));
});

test("K2068-UI-113 iPhone の形で渡されたもの：渡した人の印つきで相手の一覧に出て、受けると担当者になる。読み直しても残る", async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await newcomer(page, box, "電話で渡す");
  await handFlow({ page, phone: true }, me, browser, baseURL ?? "http://127.0.0.1:3124");
});

// くり返しは原因を掴むまでの間だけ（K-2072・本線に入れる前に外す）
for (let n = 1; n <= 20; n++) {
  test(`K2068-UI-114 (${n}) iPhone の形で 0 件の一覧から AI と話し、案を入れて作る。一覧から開いて読み直しても残る`, async ({
    page,
  }) => {
    await talkFlow({ page, phone: true }, await newcomer(page, box, "電話で話す"));
  });
}

test("K2068-UI-115 iPhone の形で PC の無い人は、作る画面の［PC をつなぐ］で PC の設定に着く", async ({ page }) => {
  await newcomer(page, box, "電話で PC なし");
  await connectFromCreate({ page, phone: true });
});
