// 外枠の右のパネル（aside#k-ai-dock・K-2061・K-2062）を使う試験の道具。場所と開き方はここ 1 か所。
//   試験の保存状態（welcome-seen.ts）は「パネルを閉じた人」なので、パネルを見る試験だけがここで開く：
//     startDock … 頁を開く前に呼ぶ。広い幅（1024 以上）で、開いた形・選んだタブで始まる（覚えを置くだけ・口は呼ばない）
//     showDock  … 頁を開いた後に呼ぶ。どの幅でも、閉じていれば引き金を押して開き、そのタブにする（1023 以下はいつも閉じて始まる）
//   固定の待ちは使わない
import { expect, type Locator, type Page } from "@playwright/test";
import { DOCK_CLOSED } from "./welcome-seen";

/** talk＝チケットの詳細の 2 つ目のタブ「やり取り」・ai＝「〈名〉のAI」（どの画面にも在る） */
export type DockTab = "talk" | "ai";
/** components/k/ai-dock.tsx の OPEN_KEY・TAB_KEY と同じ名前 */
export const DOCK_KEY = DOCK_CLOSED.name;
export const DOCK_TAB_KEY = "k-shell-ai-tab";

export const dock = (page: Page): Locator => page.locator("#k-ai-dock");
export const dockTabs = (page: Page): Locator =>
  dock(page).getByRole("navigation", { name: "右のパネルの切り替え", exact: true });
export const dockTalkTab = (page: Page): Locator => dockTabs(page).getByRole("button", { name: /^やり取り/ });
export const dockAiTab = (page: Page, name = "高本のAI"): Locator =>
  dockTabs(page).getByRole("button", { name, exact: true });
/** 新着の数の印（「やり取り」のタブの中） */
export const dockCount = (page: Page): Locator => dockTalkTab(page).locator(".k-dock-count");
/** サブヘッダーの右端の引き金（開いている間は隠れる） */
export const dockTrigger = (page: Page): Locator => page.locator(".k-dock-open");
export const dockClose = (page: Page): Locator => dock(page).getByRole("button", { name: "閉じる", exact: true });
/** パネルの中の AI との会話と、その書く欄 */
export const dockTalk = (page: Page): Locator => dock(page).getByRole("region", { name: "AI と話す", exact: true });
export const dockBox = (page: Page, name = "高本のAI"): Locator =>
  dockTalk(page).getByRole("textbox", { name: `${name} に話す`, exact: true });

/** 頁を開く前に：パネルを開いた人として始める。覚えを置くのはこのタブで 1 回だけ（試験の中で閉じた後の読み直しで、開いた覚えに戻さない） */
export async function startDock(page: Page, tab: DockTab): Promise<void> {
  await page.addInitScript(
    ([openKey, tabKey, value]) => {
      if (window.sessionStorage.getItem("k-test-dock") !== null) return;
      window.sessionStorage.setItem("k-test-dock", "1");
      window.localStorage.setItem(openKey, "1");
      window.localStorage.setItem(tabKey, value);
    },
    [DOCK_KEY, DOCK_TAB_KEY, tab === "talk" ? "more" : "ai"] as const,
  );
}

/** 頁を開いた後に：パネルを開き（開いていればそのまま）、そのタブにする。タブの無い画面では "ai" だけ */
export async function showDock(page: Page, tab: DockTab): Promise<void> {
  // 引き金は外枠の答え（役）の後に出る。開いた形で始まったときは、引き金でなくパネルが見えている
  //   開いた人の覚えは描いた後に効く（一瞬だけ引き金が見える）ので、開いて見えるまでを 1 まとまりでやり直す
  await expect(async () => {
    if (!(await dock(page).isVisible())) await dockTrigger(page).click({ timeout: 1_000 });
    await expect(dock(page)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  if (tab === "ai" && (await dockTabs(page).count()) === 0) return;
  const btn = tab === "talk" ? dockTalkTab(page) : dockTabs(page).getByRole("button").first();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-current", "true");
}
