// K-2068（P-21）：左のメニューの「プラン」から、プランを足す案と API の上限の案を出し、別の人が決めると、会社のプランの一覧に出る（PC）。
//   ログイン・口・DB は本物。人は 3 人：案を出す人・決める人・どちらも持たない人（メニューに出ない事を見る）。
//   足したプランは全部の会社の一覧に出るので、終わりにプランと案を消す。行は 11_tickets/K-2068.md。
//   2 本目（K-2071）は人数の上限なしのプラン：足しても会社の「プランと支払い」が読めて「人数の上限なし」と出る
import { expect, test, type Browser, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { dropPlanNamed, opsDesk, passKeyAgain, type OpsDesk } from "../_lib/e2e-4";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { btn, dialogOf } from "../_lib/ops-dpa";
import { openScreen, watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let desks: OpsDesk[] = [];
let planName: string | null = null;
const seat = async (browser: Browser, tag: string, caps: string[]): Promise<OpsDesk> => {
  const d = await opsDesk(browser, tag, { caps });
  desks = [...desks, d];
  return d;
};
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(async () => {
  if (planName) await dropPlanNamed(planName);
  planName = null;
  for (const d of desks) await d.close();
  desks = [];
});

const LIMIT = "300 万トークン相当";
const PROPOSAL = /\/ops\/plans\/proposals\/[^/]+$/;
const menu = (page: Page, label: string) =>
  page
    .locator('nav[aria-label="運営のメニュー"] .k-nav-item')
    .filter({ has: page.locator(".k-nav-label", { hasText: new RegExp(`^${label}$`) }) });
const says = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const planCard = (page: Page, name: string) => page.locator(".k-oq-plans .k-op-card").filter({ hasText: name });

test("K2068-UI-404 値段の案を出せる人が左のメニューの「プラン」からプランと API の上限の案を出し、別の人が決めると、運営と会社のプランの一覧に出る。自分の案は決められず、読み直しても残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const watch = watchPage(page);
  await newcomer(page, box, "プラン");
  const { page: maker } = await seat(browser, "案を出す", ["plan_propose"]);
  const { page: decider } = await seat(browser, "決める", ["plan_decide"]);
  const { page: other } = await seat(browser, "配る", ["distribute"]);
  await expect(menu(other, "配るもの")).toBeVisible();
  await expect(menu(other, "プラン"), "案も決めも持たない人には出ない").toHaveCount(0);

  // 案を出す人：プランを足す案（API の上限の行は写さない＝上限なしから始める）
  const name = `試験の少人数 ${uniq()}`;
  planName = name;
  await menu(maker, "プラン").click();
  await expectArrived(maker, /\/ops\/plans$/, { message: "左のメニューからプランに着く" });
  await btn(maker, "プランを足す").click();
  const add = dialogOf(maker, "プランを足す");
  await add.locator('[name="name"]').fill(name);
  await add.locator('[name="price_monthly"]').fill("8000");
  await add.locator('[name="member_limit"]').fill("12");
  await add.locator('[name="no_quotas"]').check();
  await add.locator('textarea[name="reason"]').fill("少人数の会社が入りやすくするため");
  await btn(add, "案として出す").click();
  await expect(says(maker, "新しいプランの案を出しました")).toBeVisible();
  await expect(planCard(maker, name), "決めるまでは増えない").toHaveCount(0);
  await maker.getByRole("link", { name: `${name} の案を見る`, exact: true }).click();
  await expectArrived(maker, PROPOSAL, { message: "案の頁に着く" });
  await expect(maker.getByText("自分の案は自分で決められません", { exact: true })).toBeVisible();
  await expect(btn(maker, "決める")).toHaveAttribute("aria-disabled", "true");

  // 決める別の人：本人確認を取り直して決める
  await openScreen(decider, { path: "/ops/plans", h1: "プラン" });
  await decider.getByRole("link", { name: `${name} の案を見る`, exact: true }).click();
  await expectArrived(decider, PROPOSAL, { message: "決める頁に着く" });
  await expect(
    decider.getByRole("heading", { level: 1, name: `新しいプラン「${name}」の案`, exact: true }),
  ).toBeVisible();
  await btn(decider, "決める").click();
  await passKeyAgain(decider);
  await expectArrived(decider, /\/ops\/plans$/, { message: "決めるとプランの一覧に戻る" });
  await expect(says(decider, "決めました")).toBeVisible();
  await expect(planCard(decider, name)).toContainText("v1 ・ 0 か所");
  await expect(planCard(decider, name)).toContainText("上限なし");

  // 案を出す人：API の上限を付ける案
  await openScreen(maker, { path: "/ops/plans", h1: "プラン" });
  await btn(maker.locator(".k-oq-plans .k-op-card").filter({ hasText: name }), "変える案を作る").click();
  await expectArrived(maker, (u) => u.pathname === "/ops/plans/new" && u.searchParams.has("plan"), {
    message: "変える案を作る頁に着く",
  });
  const cell = maker.locator('[data-testid="plan-shape-cell"]');
  await btn(cell, "上限と知らせを変える…").click();
  const shape = dialogOf(maker, "上限と知らせ");
  await shape.locator('[name="managed_none"]').uncheck();
  await shape.locator('[name="managed_amount"]').fill("300");
  await btn(shape, "この形にする").click();
  await expect(cell).toContainText(`運営が用意する API ${LIMIT}`);
  await maker.locator('textarea[name="reason"]').fill("使いすぎを止めるため");
  await btn(maker, "決める人に回す").click();
  await expectArrived(maker, PROPOSAL, { message: "回した案の頁に着く" });
  const path = new URL(maker.url()).pathname;

  await openScreen(decider, { path, h1: `${name} v1 → v2 の案` });
  await expect(decider.getByText(LIMIT, { exact: false }).first(), "前と後の上限が見える").toBeVisible();
  await btn(decider, "決める").click();
  await expectArrived(decider, /\/ops\/plans$/, { message: "決めるとプランの一覧に戻る" });
  await expect(says(decider, "決めました")).toBeVisible();
  await decider.reload();
  await expect(planCard(decider, name), "読み直しても残る").toContainText("v2 ・ 0 か所");
  await expect(planCard(decider, name)).toContainText(LIMIT);

  // 会社：設定の「プランを変える」の一覧に出る（読み直しても残る）
  for (const when of ["開いた時", "読み直した時"]) {
    await openScreen(page, { path: "/settings/company", h1: null, text: "プランを変える" });
    await btn(page, "プランを変える").click();
    const row = dialogOf(page, "プランを変える").locator('ul[aria-label="プラン"] li').filter({ hasText: name });
    await expect(row, when).toHaveCount(1);
    await expect(row).toContainText("12 人まで");
    await expect(btn(row, "このプランにする")).toBeVisible();
  }
  expect(watch.take(), "会社の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  for (const d of desks) expect(d.watch.take(), `${d.person.name}：ブラウザの誤りと 5xx が 0`).toEqual([]);
});

test("K2071-UI-001 人数の上限なしのプランを足して別の人が決めても、会社の設定の「プランと支払い」が読めて、プランの一覧に「人数の上限なし」と出る。読み直しても残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const watch = watchPage(page);
  await newcomer(page, box, "上限なし");
  const { page: maker } = await seat(browser, "上限なしの案を出す", ["plan_propose"]);
  const { page: decider } = await seat(browser, "上限なしを決める", ["plan_decide"]);

  // 案を出す人：人数の上限なしで足す
  const name = `試験の上限なし ${uniq()}`;
  planName = name;
  await openScreen(maker, { path: "/ops/plans", h1: "プラン" });
  await btn(maker, "プランを足す").click();
  const add = dialogOf(maker, "プランを足す");
  await add.locator('[name="name"]').fill(name);
  await add.locator('[name="price_monthly"]').fill("9000");
  await add.locator('[name="members_none"]').check();
  await add.locator('[name="no_quotas"]').check();
  await add.locator('textarea[name="reason"]').fill("人数で止めないプランが要るため");
  await btn(add, "案として出す").click();
  await expect(says(maker, "新しいプランの案を出しました")).toBeVisible();

  // 決める別の人
  await openScreen(decider, { path: "/ops/plans", h1: "プラン" });
  await decider.getByRole("link", { name: `${name} の案を見る`, exact: true }).click();
  await expectArrived(decider, PROPOSAL, { message: "決める頁に着く" });
  await btn(decider, "決める").click();
  await passKeyAgain(decider);
  await expectArrived(decider, /\/ops\/plans$/, { message: "決めるとプランの一覧に戻る" });
  await expect(planCard(decider, name)).toContainText("v1 ・ 0 か所");

  // 会社：「プランと支払い」が読めて、一覧に上限なしのプランが出る（読み直しても残る）
  for (const when of ["開いた時", "読み直した時"]) {
    await openScreen(page, { path: "/settings/company", h1: null, text: "プランを変える" });
    await btn(page, "プランを変える").click();
    const rows = dialogOf(page, "プランを変える").locator('ul[aria-label="プラン"] li');
    const row = rows.filter({ hasText: name });
    await expect(row, when).toHaveCount(1);
    await expect(row).toContainText("人数の上限なし");
    await expect(row).not.toContainText("null");
    await expect(btn(row, "このプランにする")).toBeVisible();
    await expect(rows.filter({ hasText: /\d+ 人まで/ }).first(), "ほかのプランの上限は数のまま").toBeVisible();
  }
  expect(watch.take(), "会社の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  for (const d of desks) expect(d.watch.take(), `${d.person.name}：ブラウザの誤りと 5xx が 0`).toEqual([]);
});
