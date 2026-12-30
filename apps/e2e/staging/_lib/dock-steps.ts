// 統合テスト（staging）の外枠の 1 歩（K-2065）：右のパネル（aside#k-ai-dock・K-2061・K-2062）の開け閉めと、左のメニュー・スマホの下のタブで画面を移る。
//   字と役は apps/web/components/k の ai-dock.tsx・ai-dock-slot.tsx・shell.tsx・nav-link.tsx と同じ。web の試験の道具（tests/_lib/dock.ts）は読まない：
//   あちらは口の差し替えと決まった名前の人を前提にする。設定の保存状態は「パネルを閉じた人」（playwright.staging.config.ts の welcomeSeenState）なので、閉じた所から始まる
import { expect, type Locator, type Page } from "@playwright/test";
import { ANSWER_MS, pathOf } from "./steps";

export const dock = (page: Page): Locator => page.locator("#k-ai-dock");
/** サブヘッダーの右端の引き金「〈名〉のAIを開く」（開いている間は隠れる） */
export const dockTrigger = (page: Page): Locator => page.getByRole("button", { name: /のAIを開く$/ });
export const dockClose = (page: Page): Locator => dock(page).getByRole("button", { name: "閉じる", exact: true });
/** チケットの詳細だけに出るタブ（〈名〉のAI／やり取り） */
export const dockTabs = (page: Page): Locator =>
  dock(page).getByRole("navigation", { name: "右のパネルの切り替え", exact: true });

export const sideMenu = (page: Page): Locator => page.getByRole("navigation", { name: "メニュー", exact: true });
export const bottomTabs = (page: Page): Locator => page.getByRole("navigation", { name: "下のタブ", exact: true });
export const menuSheet = (page: Page): Locator =>
  page.getByRole("navigation", { name: "メニュー（全部）", exact: true });
/** 行き先のリンク。数の札（承認待ち 2 件）が後ろに付く事があるので、名前は頭で当てる */
export const goLink = (nav: Locator, label: string): Locator =>
  nav.getByRole("link", { name: new RegExp(`^${label}`) }).first();

/** 左のメニューのリンクで移る（頁は読み直さない）。着いた道と、いまの場所の印まで待つ */
export async function goBySideMenu(page: Page, label: string, path: string): Promise<void> {
  await goLink(sideMenu(page), label).click();
  await expect.poll(() => pathOf(page), { message: `「${label}」で移る`, timeout: ANSWER_MS }).toBe(path);
  await expect(goLink(sideMenu(page), label), `「${label}」がいまの場所`).toHaveAttribute("aria-current", "page");
}

/** パネルが閉じている：引き金が見えて（＝外枠が読み終わって）、パネルは見えない */
export async function expectDockClosed(page: Page, where: string): Promise<void> {
  await expect(dockTrigger(page), `${where}：引き金が見える`).toBeVisible();
  await expect(dock(page), `${where}：パネルは閉じている`).toBeHidden();
}
/** パネルが開いている：中の頭の「閉じる」が見えて、引き金は隠れている */
export async function expectDockOpen(page: Page, where: string): Promise<void> {
  await expect(dock(page), `${where}：パネルが開いている`).toBeVisible();
  await expect(dockClose(page), `${where}：パネルに「閉じる」がある`).toBeVisible();
  await expect(dockTrigger(page), `${where}：開いている間は引き金が隠れる`).toBeHidden();
}
