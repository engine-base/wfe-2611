// K-2068（P-13）：目標・仮説・ふりかえりの AI の案を、画面から頼み、出た案を人が採るまで端から端まで押す（PC の Chromium）。
//   作り物は AI の答えだけ：本物の Bridge の輪・口・DB を通し、CLI を JSON で答える偽物に差し替える（_lib/e2e-2-claude.mjs）。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import type { AgentBridge } from "../_lib/agent-bridge";
import { hideRealBridge } from "../_lib/api";
import {
  button,
  makeGoal,
  makeGroup,
  missedGoals,
  openWithPc,
  pane,
  rootScope,
  startJsonBridge,
  toast,
  treeRow,
} from "../_lib/e2e-2";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
/** AI の仕事が PC に渡り、答えが画面に出るまで */
const SLOW = { timeout: 60_000 };
const box = new Mailbox();
let bridge: AgentBridge | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(() => {
  bridge?.stop();
  bridge = null;
});

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 75);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}

test("K2068-UI-207 着地の読みと逆算の案を AI に頼むと、画面に出る。押すまで下の目標の数は変わらず、「この案で配る」で配れる。読み直しても残る", async ({
  page,
}) => {
  const me = await enter(page, "着地を読む");
  const goal = { owner_kind: "scope", title: "受注", unit: "件" };
  const root = await makeGoal(page, me, { ...goal, owner_scope_id: await rootScope(me), target_value: 120 });
  const under = { ...goal, parent_id: root, rollup_kind: "sum" };
  const sales = await makeGroup(page, me, "営業部", "EIG");
  await makeGoal(page, me, { ...under, owner_scope_id: sales, target_value: 60 });
  const dev = await makeGroup(page, me, "開発部", "DEV");
  await makeGoal(page, me, { ...under, owner_scope_id: dev, target_value: 40 });
  bridge = await startJsonBridge(me.token);

  await openWithPc(page, "/goals", button(page, "着地を読んでもらう"));
  await button(page, "着地を読んでもらう").click();
  await expect(toast(page, "着地を読むのを頼みました")).toBeVisible();
  const landing = page.getByText("このままだと 60 件に着地します", { exact: false });
  await expect(landing, "読みが画面に出る").toBeVisible(SLOW);
  await page.reload();
  await expect(landing, "読み直しても残る").toBeVisible();

  await page.goto(`/goals/${root}/edit`);
  const table = page.getByRole("table", { name: "逆算の案", exact: true });
  await expect(table, "頼む前は、今の割合の案").toContainText("開発部 › 受注 40 件 → 48 件");
  await button(page, "案を変えてもらう").click();
  await expect(toast(page, "案を頼みました")).toBeVisible();
  await expect(page.getByText(`${me.name}のAIの案：同じ数ずつ配るのがよいです`)).toBeVisible(SLOW);
  await expect(table, "案の数に替わる").toContainText("開発部 › 受注 40 件 → 60 件");
  await page.reload();
  await expect(table, "押すまで、今の数（40 件）は変わらない").toContainText("開発部 › 受注 40 件 → 60 件");
  await button(page, "この案で配る").click();
  await expect(toast(page, "逆算の案で配りました")).toBeVisible();
  await expect(button(page, "この案で配る")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("tab", { name: "改訂 · 逆算の案 0", exact: true })).toBeVisible();
  await expect(button(page, "この案で配る"), "読み直しても配り終えたまま").toHaveCount(0);
});

test("K2068-UI-208 仮説の候補とふりかえりの読みを AI に頼むと、候補と読みが並ぶ。採るまでチケットは作られず、採ると残る。読み直しても残る", async ({
  page,
}) => {
  const me = await enter(page, "案を頼む");
  const ai = `${me.name}のAI`;
  const hyp = "見積を当日に返せば受注が増える";
  await missedGoals(page, me, "商談");
  bridge = await startJsonBridge(me.token);

  await openWithPc(page, "/hypotheses", button(page, `${ai}に候補を出してもらう`));
  await button(page, `${ai}に候補を出してもらう`).click();
  await expect(toast(page, "候補を頼みました")).toBeVisible();
  await expect(treeRow(page, hyp), "候補が並ぶ").toBeVisible(SLOW);
  await expect(treeRow(page, hyp)).toContainText("候補");
  await treeRow(page, "見積のひな形を作る").click();
  await expect(
    pane(page, "見積のひな形を作る").getByRole("list", { name: "採るとチケットになる手順", exact: true }),
    "採るまで、手順はチケットになっていない",
  ).toContainText("ひな形を 1 つ作る");
  await treeRow(page, hyp).click();
  await button(pane(page, hyp), "採る").click();
  await expect(toast(page, "仮説を採りました。チケットを 1 件作りました")).toBeVisible();
  await page.reload();
  await treeRow(page, hyp).click();
  await expect(button(pane(page, hyp), "効いたかを残す"), "読み直しても採ったまま").toBeVisible();

  await openWithPc(page, "/review", button(page, `${ai}に読みを書いてもらう`));
  await button(page, `${ai}に読みを書いてもらう`).click();
  await expect(toast(page, "読みを頼みました")).toBeVisible();
  const summary = page.getByText("提案の数が足りず、目標値に届きませんでした");
  await expect(summary, "まとめが出る").toBeVisible(SLOW);
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(summary, again ? "読み直しても残る" : "まとめ").toBeVisible();
    await treeRow(page, "商談").click();
    await expect(pane(page, "商談")).toContainText(`なぜ届かなかったか（${ai}の読み）`);
    await expect(pane(page, "商談").getByRole("list", { name: "要因の候補", exact: true })).toContainText(
      "見積に時間がかかった",
    );
  }
});
