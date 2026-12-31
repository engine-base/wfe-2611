// K-2068（P-10）：目標を立てて配る筋を、本物の口・本物の DB で端から端まで押す（PC の Chromium）。
//   会社の目標を作る → 配る → 受ける → 改訂して配り直す → 終える、の全部を画面で押し、頁を読み直して残る事まで見る。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import {
  button,
  choose,
  confirm,
  dialog,
  makeGoal,
  makeGroup,
  pageOf,
  pane,
  rootScope,
  tab,
  toast,
  treeRow,
} from "../_lib/e2e-2";
import { makeTicket } from "../_lib/f4-flow";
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
  await ownIp(page.context(), 71);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}
const ROOT = "受注";
const TEAM = "営業部";

/** 「目標につながっていないもの」から、チケットを目標に結ぶ */
async function linkTicket(page: Page, title: string, goal: string): Promise<void> {
  await tab(page, /^目標につながっていないもの/).click();
  await page.getByRole("button", { name: new RegExp(`${title} を目標につなぐ$`) }).click();
  const d = dialog(page, "目標を選ぶ");
  await d.getByRole("radio", { name: goal, exact: true }).check();
  await button(d, "決める").click();
  await expect(d).toHaveCount(0);
  await expect(toast(page, "目標を決めました")).toBeVisible();
}

test("K2068-UI-201 左のメニューの「目標」から会社の目標を作り、実績を入れ、チケットを結ぶ。見方のタブを替えても読め、読み直しても残る", async ({
  page,
}) => {
  const me = await enter(page, "目標を作る");
  const watch = watchPage(page);
  const ticket = `提案書を送る ${uniq()}`;
  await makeTicket(page, me, ticket);
  const left = page.getByRole("navigation", { name: "メニュー", exact: true });
  const group = left.getByRole("button", { name: "目標", exact: true });
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await group.click();
  const row = left
    .getByRole("list", { name: "目標の中", exact: true })
    .getByRole("link", { name: "目標", exact: true });
  await row.click();
  await expectArrived(page, (u) => u.pathname === "/goals", { message: "左のメニューから目標の画面へ着く" });
  await expect(row).toHaveAttribute("aria-current", "page");

  await expect(page.getByText("まだ目標がありません")).toBeVisible();
  await button(page, "目標を作る").click();
  const add = dialog(page, "目標を足す");
  await add.locator('input[name="title"]').fill(ROOT);
  await add.getByRole("textbox", { name: "目標値", exact: true }).fill("100");
  await add.getByRole("textbox", { name: "単位", exact: true }).fill("件");
  await button(add, "足す").click();
  await expect(add).toHaveCount(0);
  await expect(toast(page, "目標を足しました")).toBeVisible();

  await treeRow(page, ROOT).click();
  await button(pane(page, ROOT), "実績を入れる").click();
  const put = dialog(page, "実績を入れる");
  await put.locator('input[name="value"]').fill("30");
  await button(put, "入れる").click();
  await expect(put).toHaveCount(0);
  await expect(treeRow(page, ROOT)).toContainText("30 件 ／ 100 件");

  await linkTicket(page, ticket, ROOT);
  await expect(page.getByRole("button", { name: new RegExp(`${ticket} を目標につなぐ$`) })).toHaveCount(0);
  for (const name of ["配分と実績", "タイムライン", "投資と成果"]) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
  }
  await page.reload();
  await expect(tab(page, "投資と成果"), "読み直しても同じ見方に戻る").toHaveAttribute("aria-selected", "true");
  await tab(page, "階層で見る").click();
  await expect(treeRow(page, ROOT), "読み直しても数が残る").toContainText("30 件 ／ 100 件");
  await expect(page.getByRole("tabpanel").getByText(ticket).first(), "結んだチケットが木に出る").toBeVisible();
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-202 目標をグループと人へ配り、受ける側の人が画面で受ける。見せる相手を会社の全員にすると、その人にも会社の目標が見える。読み直しても残る", async ({
  page,
  browser,
}) => {
  const me = await enter(page, "目標を配る");
  const mate = await teammate(me);
  await makeGroup(page, me, TEAM, "EIG");
  await makeGoal(page, me, {
    owner_kind: "scope",
    owner_scope_id: await rootScope(me),
    title: ROOT,
    target_value: 100,
    unit: "件",
  });
  await page.goto("/goals");
  await treeRow(page, ROOT).click();
  await pane(page, ROOT).getByRole("link", { name: "配る", exact: true }).click();
  await expectArrived(page, (u) => u.pathname.endsWith("/allocation"), { message: "配分の画面へ着く" });
  await page.getByRole("textbox", { name: new RegExp(`^${TEAM} に配る数`) }).fill("60");
  await page.getByRole("textbox", { name: /^同僚 に配る数/ }).fill("40");
  await button(page, "配る").click();
  await button(confirm(page), "配る").click();
  await expect(confirm(page)).toHaveCount(0);
  await expect(page.getByText("配りました", { exact: true })).toBeVisible();
  const table = page.getByRole("table", { name: "配る先", exact: true });
  const rowOf = (who: string) => table.getByRole("row").filter({ hasText: who });
  await expect(rowOf("同僚"), "受けるまでは合意待ち").toContainText("合意待ち");

  const other = await pageOf(browser, mate.token);
  try {
    await other.goto("/goals");
    await expect(treeRow(other, ROOT), "会社の目標は経営層だけに見える（自分の分だけが出る）").toHaveCount(1);
    await treeRow(other, ROOT).click();
    await button(pane(other, ROOT), "受ける").click();
    await expect(toast(other, "目標を受けました")).toBeVisible();
    await other.reload();
    await treeRow(other, ROOT).click();
    await expect(pane(other, ROOT)).toBeVisible();
    await expect(button(pane(other, ROOT), "受ける"), "読み直しても受けたまま").toHaveCount(0);

    await page.reload();
    await expect(rowOf("同僚"), "配った側にも成立と出る").toContainText("成立");
    await expect(page.getByRole("textbox", { name: new RegExp(`^${TEAM} に配る数`) })).toHaveValue("60");
    await tab(page, /^見せる範囲/).click();
    await page
      .getByRole("button", { name: /の見せる範囲を変える$/ })
      .first()
      .click();
    const show = dialog(page, "見せる範囲を変える");
    await choose(page, show, "この層の目標を見せる相手", "会社の全員");
    await button(show, "保存する").click();
    await expect(show).toHaveCount(0);
    await expect(toast(page, "見せる範囲を変えました")).toBeVisible();
    await other.goto("/goals");
    await expect(treeRow(other, ROOT), "会社の目標も見えるようになる").toHaveCount(2);
  } finally {
    await other.context().close();
  }
});

test("K2068-UI-203 目標値を理由つきで改訂し、逆算の案で配り直し、目標を終えて、結んだチケットの行き先を選ぶ。読み直しても版の履歴と数が残る", async ({
  page,
}) => {
  const me = await enter(page, "目標を直す");
  const ticket = `受注の見込みを洗い出す ${uniq()}`;
  await makeTicket(page, me, ticket);
  const team = await makeGroup(page, me, TEAM, "EIG");
  const root = await makeGoal(page, me, {
    owner_kind: "scope",
    owner_scope_id: await rootScope(me),
    title: ROOT,
    target_value: 100,
    unit: "件",
  });
  const child = {
    owner_kind: "scope",
    owner_scope_id: team,
    parent_id: root,
    rollup_kind: "sum",
    title: ROOT,
    unit: "件",
  };
  await makeGoal(page, me, { ...child, target_value: 100 });
  await page.goto("/goals");
  await linkTicket(page, ticket, ROOT);
  await tab(page, "階層で見る").click();
  await treeRow(page, ROOT).click();
  await pane(page, ROOT).getByRole("link", { name: "改訂する", exact: true }).click();
  await expectArrived(page, (u) => u.pathname === `/goals/${root}/edit`, { message: "改訂の画面へ着く" });

  const cascade = page.getByRole("table", { name: "逆算の案", exact: true });
  await page.getByRole("textbox", { name: "目標", exact: true }).fill("120");
  await expect(cascade, "数を変えると、下の数の案が出る").toContainText(`${TEAM} › ${ROOT} 100 件 → 120 件`);
  await page.getByRole("textbox", { name: "なぜ変えるか（版に残る）", exact: true }).fill("引き合いが増えた");
  await button(page, "改訂する").click();
  await expect(toast(page, "第 2 版として残しました")).toBeVisible();
  await button(page, "この案で配る").click();
  await expect(toast(page, "逆算の案で配りました")).toBeVisible();
  await expect(button(page, "この案で配る"), "配り終えると、変える物が無くなる").toHaveCount(0);

  await tab(page, "無くす・終える").click();
  await button(page, "終了する").click();
  await button(confirm(page), "終了する").click();
  await expect(toast(page, "目標を終えました")).toBeVisible();
  await tab(page, "無くす・終える").click();
  await page.getByRole("button", { name: new RegExp(`${ticket} を自主にする$`) }).click();
  await expect(toast(page, "自主のタスクにしました")).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`${ticket} を自主にする$`) })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("この目標は終えています。数は直せません。")).toBeVisible();
  await tab(page, "版の履歴 2").click();
  const history = page.getByRole("table", { name: "版の履歴", exact: true });
  await expect(history).toContainText("第 2 版");
  await expect(history).toContainText("100 件 → 120 件（引き合いが増えた）");
});
