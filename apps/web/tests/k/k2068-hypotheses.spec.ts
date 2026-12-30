// K-2068（P-11）：自分の目標と仮説の筋を、本物の口・本物の DB で端から端まで押す（PC の Chromium）。
//   自主目標を足して実績を入れる／仮説を足す → 採る（手順がチケットになる）→ 使ったお金と結果を残す → 投資と成果で読む。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import {
  button,
  choose,
  dialog,
  makeGoal,
  pageOf,
  pane,
  quickDay,
  rootScope,
  tab,
  toast,
  treeRow,
} from "../_lib/e2e-2";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { teammate } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 73);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}
const HYP = "見積を当日に返せば受注が増える";
const MEASURE = "見積のひな形を作る";
const STEP = "ひな形を 1 つ作る";

test("K2068-UI-204 自分の目標：自主目標を足して実績を入れると、数の要約が替わる。読み直しても残る", async ({
  page,
}) => {
  await enter(page, "自分の目標");
  const watch = watchPage(page);
  await page.goto("/my-progress");
  await expect(page.getByText("まだ配分がありません")).toBeVisible();
  await button(page, "自主目標を足す").first().click();
  const add = dialog(page, "自主目標を足す");
  await add.locator('input[name="title"]').fill("提案を出す");
  await add.locator('input[name="target_value"]').fill("10");
  await add.locator('input[name="unit"]').fill("件");
  await quickDay(page, add, "終わる日", "月末");
  await button(add, "足す").click();
  await expect(add).toHaveCount(0);
  await expect(toast(page, "自主目標を足しました")).toBeVisible();
  await button(page, "実績を入れる").click();
  const put = dialog(page, "実績を入れる");
  await put.locator('input[name="value"]').fill("4");
  await button(put, "入れる").click();
  await expect(put).toHaveCount(0);
  await expect(toast(page, "実績を入れました")).toBeVisible();
  const sum = page.getByRole("region", { name: "自分の数の要約" });
  await expect(sum.getByText("4 件 ／ 10 件", { exact: true })).toBeVisible();
  await page.reload();
  await expect(sum.getByText("4 件 ／ 10 件", { exact: true }), "読み直しても残る").toBeVisible();
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-205 仮説を足して採ると手順がチケットになり、使ったお金と測った数を残すと効き目と投資が読める。読み直しても残り、担当者には仮説の画面が見えない", async ({
  page,
  browser,
}) => {
  const me = await enter(page, "仮説を試す");
  const mate = await teammate(me);
  await makeGoal(page, me, {
    owner_kind: "scope",
    owner_scope_id: await rootScope(me),
    title: "受注",
    target_value: 100,
    unit: "件",
  });
  await page.goto("/hypotheses");
  await expect(page.getByText("まだ仮説がありません", { exact: true })).toBeVisible();
  await button(page, "仮説を足す").click();
  const add = dialog(page, "仮説を足す");
  await choose(page, add, /^つながる目標/, /受注$/);
  for (const [name, value] of [
    ["title", HYP],
    ["need", "提案が遅い"],
    ["metric", "受注の数"],
    ["unit", "件"],
    ["baseline", "10"],
    ["target", "20"],
    ["m_title", MEASURE],
    ["m_budget_yen", "50000"],
  ] as const)
    await add.locator(`input[name="${name}"]`).fill(value);
  await add.locator('textarea[name="m_steps"]').fill(STEP);
  await button(add, "足す").click();
  await expect(add).toHaveCount(0);
  await expect(toast(page, "仮説を足しました")).toBeVisible();

  await treeRow(page, HYP).click();
  await button(pane(page, HYP), "採る").click();
  await expect(toast(page, "仮説を採りました。チケットを 1 件作りました")).toBeVisible();
  await expect(button(pane(page, HYP), "効いたかを残す")).toBeVisible();

  await treeRow(page, MEASURE).click();
  await button(pane(page, MEASURE), "予算・期間・使ったお金を直す").click();
  const cost = dialog(page, "施策を直す");
  await cost.locator('input[name="cost_yen"]').fill("30000");
  await button(cost, "保存する").click();
  await expect(cost).toHaveCount(0);

  await treeRow(page, HYP).click();
  await button(pane(page, HYP), "効いたかを残す").click();
  const result = dialog(page, "効いたかを残す");
  await result.getByRole("radio", { name: "効いた", exact: true }).click();
  await result.locator('input[name="value"]').fill("18");
  await choose(page, result, "確度", "高");
  await button(result, "残す").click();
  await expect(result).toHaveCount(0);
  await expect(toast(page, "効いたかを残しました")).toBeVisible();

  await page.reload();
  await treeRow(page, HYP).click();
  await expect(button(pane(page, HYP), "もう 1 回残す"), "読み直しても判定が残る").toBeVisible();
  await tab(page, "検証の表").click();
  const table = page.getByRole("table", { name: "仮説と施策の検証の表", exact: true });
  await expect(table.getByRole("row").filter({ hasText: HYP })).toContainText("+80% · 確度 高");

  await page.goto("/goals?tab=spent");
  const spent = page.getByRole("table", { name: "施策ごとの投資と成果", exact: true });
  const row = spent.getByRole("row").filter({ hasText: MEASURE });
  await expect(row).toContainText("50,000 円");
  await expect(row).toContainText("30,000 円");
  await page.goto("/tickets");
  await expect(
    page.locator("#k-main").getByRole("link", { name: STEP }).first(),
    "採った手順がチケットの一覧に在る",
  ).toBeVisible();

  const other = await pageOf(browser, mate.token);
  try {
    await other.goto("/hypotheses");
    await expect(other.locator('[data-state="error"]').first(), "担当者には見えない訳が出る").toBeVisible();
    await expect(other.getByRole("heading", { level: 1, name: "仮説と施策", exact: true })).toBeVisible();
    await expect(other.getByRole("tab")).toHaveCount(0);
    await expect(other.getByText(HYP)).toHaveCount(0);
  } finally {
    await other.context().close();
  }
});
