// K-2065：登録してログインした人が、代表の流れを本物の口・本物の DB で押す（PC の Chromium）。書いた物は読み直しても残る事まで見る。
//   AI の答えだけは作り物：本物の Bridge の輪を回し、CLI を偽の物に差す（_lib/agent-bridge.ts）。行は 11_tickets/K-2065.md
import { expect, test, type Page } from "@playwright/test";
import { startAgentBridge } from "../_lib/agent-bridge";
import { mineOf, repliesOf } from "../_lib/agent-talk";
import { hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { dockBox, dockTalk, showDock } from "../_lib/dock";
import { fillAndCreate, openCreateFromMenu } from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { watchPage } from "../_lib/screen-watch";
import { expandBtn, moveLink } from "./peek-kit";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 66);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}

test("K2065-UI-004 チケットを作る：左のメニューから作り、一覧から開き、読み直しても題名と本文が残る", async ({
  page,
}) => {
  const me = await enter(page, "作る");
  const watch = watchPage(page);
  const title = `見積を送る ${uniq()}`;
  const body = "先方に出す見積のたたき台を作る";
  await openCreateFromMenu(page);
  const id = await fillAndCreate(page, me, title, { body });
  await page.goto("/tickets");
  await page.locator("#k-main").getByRole("link", { name: title }).first().click();
  await expectArrived(page, (u) => u.pathname === "/tickets" && Boolean(u.searchParams.get("open")), {
    message: "一覧の題名を押すと、一覧の上に窓が開く",
  });
  await expandBtn(page).click();
  await moveLink(page).click();
  await expectArrived(page, (u) => u.pathname === `/tickets/${id}`, { message: "窓から詳細へ移る" });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  await expect(page.locator(".k-detail-doc")).toContainText(body);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2065-UI-005 ナレッジを作る：題名を入れて書き始め、本文を書いて書き終える。読み直しても残る", async ({
  page,
}) => {
  await enter(page, "書く");
  const watch = watchPage(page);
  const title = `請求書の書き方 ${uniq()}`;
  const body = "請求書は税込を先に書く";
  await page.goto("/knowledge");
  await page.getByRole("button", { name: "自分の棚にページかフォルダを足す", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel(/^題名\*?$/).fill(title);
  await d.getByRole("button", { name: "書き始める", exact: true }).click();
  await expectArrived(page, /\/knowledge\/[0-9a-f-]{36}$/, { message: "書き始めるとそのページへ移る" });
  const writing = page.getByRole("article", { name: "ページを書いている", exact: true });
  await writing.getByRole("textbox", { name: "1 行の説明", exact: true }).fill("金額の書き方の決まり");
  const doc = writing.getByRole("textbox", { name: "本文", exact: true });
  await doc.click();
  await page.keyboard.type(body);
  await expect(doc).toContainText(body);
  await expect(writing.locator(".k-f9-saved"), "打った字が自動で保存される").toContainText("自動で保存しました");
  await writing.getByRole("button", { name: "書き終える", exact: true }).click();
  // 似たページが在ると言われたら、そのまま作る
  const h1 = page.getByRole("heading", { level: 1, name: title, exact: true });
  const anyway = page.getByRole("button", { name: "このまま作る", exact: true });
  await expect(h1.or(anyway)).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(h1).toBeVisible();
  await page.reload();
  await expect(h1, "読み直しても題名が残る").toBeVisible();
  await expect(page.getByRole("region", { name: "本文", exact: true })).toContainText(body);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2065-UI-006 会社の設定：名前を直すとすぐ保存され、読み直しても残る", async ({ page }) => {
  await enter(page, "直す");
  const watch = watchPage(page);
  const next = `直した会社 ${uniq()}`;
  await page.goto("/settings/company");
  const name = page.locator('input[name="ws-name"]');
  await name.fill(next);
  await name.press("Enter");
  await expect(page.getByText(/^✓ 保存しました/)).toBeVisible();
  await page.reload();
  await expect(name, "読み直しても残る").toHaveValue(next);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2065-UI-007 右のパネルで自分の AI に話すと答えが出て、読み直して開き直しても会話が残る", async ({ page }) => {
  const me = await enter(page, "話す");
  const bridge = await startAgentBridge(me.token);
  try {
    const talk = dockTalk(page);
    const write = dockBox(page, `${me.name}のAI`);
    // つないだ PC が画面に出るまで（最初の知らせが届くまで）開き直す
    await expect(async () => {
      await page.goto("/approvals");
      await showDock(page, "ai");
      await expect(write).toBeEnabled({ timeout: 3_000 });
    }, "PC をつなぐと書く欄が使える").toPass({ timeout: 45_000 });
    const text = `9 月の請求をまとめて ${uniq()}`;
    await write.fill(text);
    await write.press("Enter");
    await expect(write, "送ると欄が空になる").toHaveValue("");
    await expect(mineOf(talk).last()).toContainText(text);
    await expect(repliesOf(talk).last(), "AI の答えが出る").toContainText(/9 月の請求のまとめ|資料を受け取りました/, {
      timeout: 40_000,
    });
    await page.reload();
    await showDock(page, "ai");
    await expect(mineOf(talk).last(), "読み直しても自分の言葉が残る").toContainText(text);
    await expect(repliesOf(talk).last(), "読み直しても答えが残る").toBeVisible();
  } finally {
    bridge.stop();
  }
});
