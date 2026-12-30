// K-2068（P-33）：チケットの画面の右の列の字から画面へ行き、概要の残りの量と分類ごとの数を読み、カレンダーの日の小窓から作る（PC の Chromium）。
//   ログイン・口・DB は本物（作り物は無い）。流れは _lib/e2e-2-overview.ts（iPhone の形と同じ）。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { overviewFlow, sideFlow } from "../_lib/e2e-2-overview";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
let watch: Watch;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.beforeEach(async ({ page }) => {
  await ownIp(page.context(), 78);
  await hideRealBridge(page);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-214 チケットの画面の右の列の字から、メンバー・ナレッジ・チケットの設定・承認待ち・分身の部屋に着く", async ({
  page,
}) => {
  await sideFlow({ page, phone: false }, await newcomer(page, box, "右の列"));
});

test("K2068-UI-215 概要の残りの量と分類ごとの数がチケットと合い、分類の名前で絞った一覧へ移る。カレンダーの日の小窓から、その日が期限のチケットを作る。読み直しても残る", async ({
  page,
}) => {
  await overviewFlow({ page, phone: false }, await newcomer(page, box, "概要"));
});
