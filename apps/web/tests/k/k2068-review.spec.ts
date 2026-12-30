// K-2068（P-12）：終わった期間の目標のふりかえりを、本物の口・本物の DB で端から端まで読む（PC の Chromium）。
//   判定と繰り越しを読む → 見せる相手に担当者を足す → 担当者の画面には自分の分だけが出る → 読み直して残る。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { button, dialog, makeEntry, makeGoal, missedGoals, monthAt, pageOf, tab, toast, treeRow } from "../_lib/e2e-2";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { teammate } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

test("K2068-UI-206 ふりかえり：先月の判定と繰り越しを読み、月次を担当者にも見せると、担当者の画面には自分の分だけが出る。読み直しても残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const me = await newcomer(page, box, "ふりかえる");
  const mate = await teammate(me);
  const last = monthAt(-1);
  await missedGoals(page, me, "商談");
  const visit = await makeGoal(page, me, {
    owner_kind: "member",
    owner_member_id: mate.memberId,
    title: "訪問",
    unit: "件",
    target_value: 5,
    period_start: last.from,
    period_end: last.to,
  });
  await makeEntry(page, me, visit, last.mid, 5);
  const watch = watchPage(page);
  const visitRow = "button.k-v2tree-main";

  await page.goto("/review");
  await expect(tab(page, "月次")).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("heading", { level: 2, name: new RegExp(`(^|\\D)${last.month}月のふりかえり$`) }),
  ).toBeVisible();
  await expect(treeRow(page, "商談")).toContainText("未達 −6 件");
  await expect(page.locator(visitRow).filter({ hasText: "訪問" })).toContainText("達成 ±0 件");
  await tab(page, "繰り越し").click();
  const carry = page.getByRole("table", { name: "未達の繰り越し", exact: true });
  const row = carry.getByRole("row").filter({ hasText: "商談" });
  await expect(row).toContainText("10 件 + 6 件 = 16 件");
  await expect(row).toContainText("届かない");

  const other = await pageOf(browser, mate.token);
  try {
    await other.goto("/review");
    await expect(other.locator('[data-state="error"]').first(), "決める前の担当者には見えない").toBeVisible();
    await expect(other.getByRole("tab")).toHaveCount(0);

    await button(page, "見せる相手").click();
    const share = dialog(page, "ふりかえりを見せる相手");
    const monthly = share.getByRole("checkbox", { name: /^月次を担当者に見せる/ });
    await expect(monthly).not.toBeChecked();
    await monthly.check({ force: true });
    await button(share, "保存する").click();
    await expect(share).toHaveCount(0);
    await expect(toast(page, "見せる相手を保存しました")).toBeVisible();
    await page.reload();
    await button(page, "見せる相手").click();
    await expect(monthly, "読み直しても残る").toBeChecked();

    for (const again of [false, true]) {
      if (again) await other.reload();
      else await other.goto("/review");
      await expect(other.getByRole("tab"), "見せると決めた月次だけが出る").toHaveText(["月次"]);
      await expect(other.locator(visitRow).filter({ hasText: "訪問" })).toContainText("達成 ±0 件");
      await expect(other.locator(visitRow).filter({ hasText: "商談" }), "人の分は出ない").toHaveCount(0);
    }
  } finally {
    await other.context().close();
  }
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});
