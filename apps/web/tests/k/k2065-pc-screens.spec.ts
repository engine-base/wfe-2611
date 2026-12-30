// K-2065：登録してログインした人が、外枠の中の画面を本物の口・本物の DB で一通り開く（PC の Chromium）。口は差し替えない（この PC の Bridge の口だけ塞ぐ）。
//   どの画面も：開ける・見出し 1 が在る・読み終わる・断りの箱が無い・横にはみ出さない・サブヘッダーのボタンで AI の右のパネルが開いて閉じる・
//   ブラウザの誤りと 5xx が 0。画面の一覧は _lib/all-screens.ts、1 画面の確かめは _lib/screen-watch.ts。行は 11_tickets/K-2065.md
import { expect, test, type Page } from "@playwright/test";
import { checkScreen, watchPage, type Screen } from "../_lib/screen-watch";
import { settingScreens, storeScreens, workScreens } from "../_lib/all-screens";
import { hideRealBridge } from "../_lib/api";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 65);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}
/** 1 つが赤でも残りを開き、赤の画面を全部並べる */
async function checkAll(page: Page, screens: readonly Screen[]): Promise<void> {
  const watch = watchPage(page);
  const bad: string[] = [];
  for (const s of screens) {
    await test
      .step(s.path, () => checkScreen(page, watch, s))
      .catch((e: unknown) => {
        watch.take();
        bad.push(`${s.path}：${e instanceof Error ? e.message : String(e)}`);
      });
  }
  expect(bad, "確かめを通らなかった画面").toEqual([]);
}

test("K2065-UI-001 チケット・AI・目標の 17 画面が開き、右のパネルが開いて閉じる", async ({ page }) => {
  const me = await enter(page, "仕事");
  await checkAll(page, await workScreens(page, me));
});
test("K2065-UI-002 ナレッジ・依頼・台帳・メンバー・記録・困ったときの 14 画面が開き、右のパネルが開いて閉じる", async ({
  page,
  browser,
}) => {
  const me = await enter(page, "置き場");
  await checkAll(page, await storeScreens(browser, page, me));
});
test("K2065-UI-003 会社の設定と自分の設定の 16 画面が開き、右のパネルが開いて閉じる", async ({ page }) => {
  await enter(page, "設定");
  await checkAll(page, settingScreens());
});
