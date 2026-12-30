// K-2068（並び P-26・P-28・P-29）：請求書払い・AI との連携・招待とワークスペースとお気に入りを、本物の口で最後まで押す（PC の Chromium）。
//   決済会社は呼ばない（台に鍵が無い＝カードは準備中）。iPhone の形は k2068-phone-account.spec.ts。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { ON_PC, byMouse, h1, h2, inviteFrom, joinMakeFavorite, otherPc, payByInvoice } from "../_lib/e2e-3";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { pairedPc } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 73);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}

test("K2068-UI-304 請求書払いにする：カードは準備中で選べず、請求書払いで確定すると、読み直しても残る", async ({
  page,
}) => {
  const me = await enter(page, "請求書");
  const watch = watchPage(page);
  await payByInvoice(page, me, byMouse);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-305 AI との連携：PC をつなぐと Claude が連携済みになる。ChatGPT は準備中で押す所が無い。AI の経路は同じ画面にまとまっている", async ({
  page,
}) => {
  const me = await enter(page, "連携");
  const watch = watchPage(page);
  await page.goto("/account");
  const menu = page.locator('aside[aria-label="自分の設定の中"]');
  await menu.getByRole("link", { name: "AI との連携", exact: true }).click();
  await expectArrived(page, /\/account\/ai-link$/, { message: "自分の設定の中から開く" });
  await expect(h1(page, "AI との連携")).toBeVisible();
  await expect(menu.getByText("AI の経路"), "前の名前の行は無い").toHaveCount(0);
  const claude = page.locator('li.k-pc-row[data-ai="claude"]');
  const chatgpt = page.locator('li.k-pc-row[data-ai="chatgpt"]');
  await expect(claude).toContainText("まだ連携していません");

  const pc = await pairedPc(page, me.token, "試験の PC");
  try {
    const linked = async (): Promise<void> => {
      await page.reload();
      await expect(claude).toContainText("連携済み");
      await expect(claude).toContainText("試験の PC");
      await expect(chatgpt).toContainText("準備中");
      await expect(chatgpt).toContainText("まだ使えません");
      await expect(chatgpt.getByRole("button")).toHaveCount(0);
      await expect(h2(page, "AI を動かす場所")).toBeVisible();
      await expect(page.locator('li[data-route="pc"]')).toContainText("今の動かし方");
    };
    await linked();
    await linked();
  } finally {
    await pc.close();
  }
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-306 招待を受ける・ワークスペースを足す・お気に入り：届いた招待で参加し、新しいワークスペースを作り、グループをお気に入りに入れて外す。どれも読み直して残る", async ({
  page,
  browser,
}) => {
  const me = await enter(page, "招かれる側");
  const watch = watchPage(page);
  const hostPage = await otherPc(browser);
  const host = await inviteFrom(hostPage, box, me);
  await hostPage.context().close();
  await joinMakeFavorite(page, me, host, `新しい会社 ${uniq()}`, ON_PC);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});
