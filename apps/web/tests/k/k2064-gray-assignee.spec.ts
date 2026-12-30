// K-2064「準備中」の洗い出しの直しのうち、やり取りの書く欄の「担当 ▾」の画面の試験。行 ID は 11_tickets/K-2064.md の表と 1 対 1。
//   開く小窓（PassFlow）の中身と渡すところまでは K-411・K-415 の試験が見る。ここは書く欄から同じ小窓が開くことと、押せない人の訳だけ。
//   口は網の手前で差し替える（やり取りの道具 thread-mock.ts に、担当者・見ている人ができる種類・下見の口を足す）。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { ME, TICKET } from "../features/F5/approve-complete.harness";
import { SUZUKI, preview } from "./handover-mock";
import { mockThread, openThread, panel } from "./thread-mock";

/** 担当者と、見ている人ができる種類を決めて、やり取りを開く。返すのは下見の口が読まれた回数 */
async function openAs(
  page: Page,
  assigneeId: string,
  kinds: ("pass" | "distribute" | "offer")[],
): Promise<() => number> {
  let reads = 0;
  await mockThread(page, {
    extra: { assignee: { id: assigneeId, display_name: "高本 聖斗" }, handover: null, handover_kinds: kinds },
  });
  await page.route(`**/api/v1/tickets/${TICKET}/handover-preview*`, (route) => {
    reads++;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: preview({ kinds }) }),
    });
  });
  await openThread(page);
  return () => reads;
}
const assignee = (page: Page) => panel(page).getByRole("button", { name: /^担当 変えない/ });
const pick = (page: Page) => page.getByRole("dialog", { name: "担当者を選ぶ" });

for (const [who, id, kind] of [
  ["担当者本人（pass）", ME, "pass"],
  ["担当者でなく配る権限の人（distribute）", SUZUKI, "distribute"],
] as const) {
  test(`K2064-UI-121 書く欄の「担当 ▾」・${who}：押すと「担当者を選ぶ」の小窓が開く（下見は押してから 1 回）。やめても書いた字は残る`, async ({
    page,
  }) => {
    const reads = await openAs(page, id, [kind]);
    const box = panel(page).getByRole("textbox", { name: "書き込み" });
    await box.fill("書きかけ");
    expect(reads()).toBe(0);
    await assignee(page).click();
    await expect(pick(page)).toBeVisible();
    await expect.poll(reads).toBe(1);
    await page.keyboard.press("Escape");
    await expect(pick(page)).toHaveCount(0);
    await expect(box).toHaveValue("書きかけ");
  });
}

test("K2064-UI-122 担当を変えられない人（申し出だけの人）：「担当 ▾」は押せない形で、訳「担当を変えられるのは、担当者と配る権限のある人です」。押しても小窓は開かず、下見も読まない", async ({
  page,
}) => {
  const reads = await openAs(page, SUZUKI, ["offer"]);
  await expect(assignee(page)).toHaveAttribute("aria-disabled", "true");
  await expect(assignee(page)).toHaveAttribute("title", "担当を変えられるのは、担当者と配る権限のある人です");
  await assignee(page).click({ force: true });
  await expect(pick(page)).toHaveCount(0);
  expect(reads()).toBe(0);
});
