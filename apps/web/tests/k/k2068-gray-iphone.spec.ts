// K-2068 の端から端の試験（iPhone の形・WebKit・K-2069 で動かした物）：一覧をまとめる・グループの既定・はじめにやることのパスキー・戻した後の自分で直す・はじめの設定の途中の人（P-36）。
//   流れは _lib/e2e-6.ts（PC の形と同じ手順を指で触る）。自分に関わるものの見え方はスマホの幅では出ないので、PC の形（k2068-gray-lists.spec.ts）だけ
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { backEditFlow, defaultFlow, groupFlow, passkeyFlow, setupFlow } from "../_lib/e2e-6";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 180_000 });
const BASE = "http://127.0.0.1:3124";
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
  await openHttp(page.context(), baseURL ?? BASE);
  await ownIp(page.context(), 79);
  await hideRealBridge(page);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-608 iPhone の形で一覧を状態・担当でまとめると、続きを読んでも見出しが切れず件数と中身が合う。読み直しても残る", async ({
  page,
}) => {
  await groupFlow({ page, phone: true }, await newcomer(page, box, "電話でまとめる"));
});

test("K2068-UI-609 iPhone の形でマネージャーがグループの既定の見え方を決めると同僚に効き、自分で変えると自分の物が勝ち、「はじめに戻す」で既定に戻る。読み直しても残る", async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await newcomer(page, box, "電話の既定");
  await defaultFlow({ page, phone: true }, me, browser, baseURL ?? BASE);
});

test("K2068-UI-610 iPhone の形で、はじめにやることの「付ける」からパスキーを付けると、済みになって数に入る。読み直しても残る", async ({
  page,
}) => {
  await passkeyFlow({ page, phone: true }, await newcomer(page, box, "電話のパスキー"));
});

test("K2068-UI-611 iPhone の形で差し戻して自分で直すを選んだ後、「自分で直す」で成果物を直すと新しい版になる。読み直しても残る", async ({
  page,
}) => {
  await backEditFlow({ page, phone: true }, await newcomer(page, box, "電話で直す"));
});

test("K2068-UI-612 iPhone の形で、登録した人も、はじめの設定の途中の人も、チケットの画面に着く。手順の画面からもチケットの画面へ出られる", async ({
  page,
}) => {
  await setupFlow({ page, phone: true }, await newcomer(page, box, "電話の途中"));
});
