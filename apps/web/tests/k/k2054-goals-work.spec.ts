// K-2054「仮説と施策・自分の目標・ふりかえり」の画面の試験（実 Chrome）。行 ID は 11_tickets/K-2054.md の表と 1 対 1。固定の待ちは使わない
import { expect, test } from "@playwright/test";
import { setupDone, signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { overflowX, toast } from "./f10-kit";
import {
  BOARD,
  LEFT,
  NO_GOAL,
  NO_HYP,
  RUNNING,
  SHARED,
  TITLE,
  WAIT,
  fail,
  h1,
  hyp,
  mock,
  ok,
  openAt,
} from "./k2054-kit";

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("QA 目標社");
  await setupDone(owner);
});
const button = (page: Parameters<typeof mock>[0], name: string) => page.getByRole("button", { name, exact: true });

test("K2054-UI-001 仮説が 0 件：「まだ仮説がありません」だけを出し、仮の行を出さない。「仮説を足す」で小窓が開き、空のままでは送らない", async ({
  page,
}) => {
  const m = await mock(page, { board: () => ok(NO_HYP) });
  await openAt(page, owner.token, "/hypotheses");
  await expect(page.getByText("まだ仮説がありません", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await button(page, "仮説を足す").click();
  const dlg = page.getByRole("dialog", { name: "仮説を足す" });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "足す", exact: true }).click();
  await expect(dlg.locator(".k-err").first()).toBeVisible();
  expect(m.sent.create).toEqual([]);
  await dlg.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dlg).toHaveCount(0);
});

test("K2054-UI-002 候補を採る：読んだ版で 1 回だけ送り、状態が「試している」に替わって、作ったチケットの数を知らせる", async ({
  page,
}) => {
  const m = await mock(page);
  await openAt(page, owner.token, "/hypotheses");
  await expect(button(page, "採る")).toBeVisible(WAIT);
  const release = m.hold("status");
  await button(page, "採る").click();
  await expectDisabled(button(page, "採る"), WAIT);
  release();
  await expect(toast(page)).toContainText("仮説を採りました。チケットを 1 件作りました", WAIT);
  await expect(button(page, "効いたかを残す")).toBeVisible();
  await expect.poll(() => m.sent.status).toEqual([{ version: 1, action: "adopt" }]);
  await expect.poll(() => m.sent.board).toHaveLength(1);
});

test("K2054-UI-003 効いたかを残す：結果を選ばないと送らない。選ぶと測った数といっしょに送り、小窓が閉じる", async ({
  page,
}) => {
  const m = await mock(page, { board: () => ok({ ...BOARD, items: [RUNNING] }) });
  await openAt(page, owner.token, "/hypotheses");
  await button(page, "効いたかを残す").click(WAIT);
  const dlg = page.getByRole("dialog", { name: "効いたかを残す" });
  await dlg.getByRole("button", { name: "残す", exact: true }).click();
  await expect(dlg.locator(".k-err").first()).toBeVisible();
  expect(m.sent.result).toEqual([]);
  await dlg.getByRole("radio", { name: "効いた", exact: true }).click();
  await dlg.getByLabel(/^測った数/).fill("１８");
  await dlg.getByRole("button", { name: "残す", exact: true }).click();
  await expect(dlg).toHaveCount(0, WAIT);
  await expect
    .poll(() => m.sent.result)
    .toEqual([expect.objectContaining({ version: 2, verdict: "worked", value: 18 })]);
});

test("K2054-UI-004 ほかの人が先に変えていた（409）：訳を知らせて読み直す。前の状態のまま残さない", async ({ page }) => {
  const m = await mock(page, { status: () => fail(409, "conflict", "E-HYP-001") });
  await openAt(page, owner.token, "/hypotheses");
  await expect(button(page, "採る")).toBeVisible(WAIT);
  m.reply.board = () => ok({ ...BOARD, items: [RUNNING] });
  await button(page, "採る").click();
  await expect(toast(page)).toContainText("ほかの人が先に変えました", WAIT);
  await expect(button(page, "効いたかを残す")).toBeVisible(WAIT);
  await expect.poll(() => m.sent.board).toHaveLength(2);
});

test("K2054-UI-005 見るだけの仮説：押す物を出さず、訳を 1 行出す", async ({ page }) => {
  await mock(page, { board: () => ok({ ...BOARD, items: [hyp({ can_edit: false })] }) });
  await openAt(page, owner.token, "/hypotheses");
  await expect(page.getByText(/^見るだけです。/)).toBeVisible(WAIT);
  for (const name of ["採る", "直す", "施策を足す"]) await expect(button(page, name)).toHaveCount(0);
});

for (const [path, title, key] of [
  ["/hypotheses", "仮説と施策", "board"],
  ["/my-progress", "自分の目標", "progress"],
  ["/review", "ふりかえり", "review"],
] as const) {
  test(`K2054-UI-006 ${title}：待つ間・403・503 のどれでも、題と左のメニューが出たまま。作った数は出ない`, async ({
    page,
  }) => {
    const m = await mock(page);
    const release = m.hold(key);
    await openAt(page, owner.token, path);
    await expect(h1(page)).toHaveText(title, WAIT);
    await expect(page.locator(LEFT)).toBeVisible();
    m.reply[key] = () => fail(503, "dependency", "E-PAGE-003");
    release();
    await expect(page.locator('[data-state="error"][data-code="E-PAGE-003"]')).toBeVisible(WAIT);
    await expect(h1(page)).toHaveText(title);
    m.reply[key] = () => fail(403, "forbidden", "FORBIDDEN");
    await page.reload();
    await expect(h1(page)).toHaveText(title, WAIT);
    await expect(page.locator(LEFT)).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.getByText(TITLE, { exact: true })).toHaveCount(0);
  });
}

test("K2054-UI-007 自分の目標：目標とチケットと数の要約が出て、「実績を入れる」「自主目標を足す」の小窓が開く。0 件なら仮の行を出さない", async ({
  page,
}) => {
  const m = await mock(page);
  await openAt(page, owner.token, "/my-progress");
  await expect(
    page.getByRole("region", { name: "自分の数の要約" }).getByText("4 件 ／ 10 件", { exact: true }),
  ).toBeVisible(WAIT);
  await expect(page.getByText("提案を送る", { exact: true }).first()).toBeVisible();
  await button(page, "実績を入れる").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "やめる", exact: true }).click();
  await button(page, "自主目標を足す").click();
  await expect(page.getByRole("dialog", { name: "自主目標を足す" })).toBeVisible();
  m.reply.progress = () => ok(NO_GOAL);
  await page.reload();
  await expect(page.getByText(/^目標が配られるか、自主目標を足すと/)).toBeVisible(WAIT);
  await expect(page.getByText("今日までのチケット", { exact: true })).toHaveCount(0);
});

test("K2054-UI-008 閲覧のみの人の自分の目標：渡された案件だけが出て、目標を足す物は出ない", async ({ page }) => {
  await mock(page, { progress: () => ok(SHARED) });
  await openAt(page, owner.token, "/my-progress");
  await expect(page.getByRole("cell", { name: "渡された案件" })).toBeVisible(WAIT);
  await expect(button(page, "自主目標を足す")).toHaveCount(0);
});

test("K2054-UI-009 ふりかえり：未達の差と数が出て、見せる相手を替えて保存すると、読んだ版と並びが送られる", async ({
  page,
}) => {
  const m = await mock(page);
  await openAt(page, owner.token, "/review");
  await expect(page.getByRole("heading", { name: "11月のふりかえり" })).toBeVisible(WAIT);
  await expect(page.getByText("未達 −3 件", { exact: true }).first()).toBeVisible();
  await button(page, "見せる相手").click();
  const dlg = page.getByRole("dialog", { name: "ふりかえりを見せる相手" });
  await dlg.getByRole("checkbox", { name: /^月次を担当者に見せる/ }).check({ force: true });
  await dlg.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(dlg).toHaveCount(0, WAIT);
  await expect
    .poll(() => m.sent.shares)
    .toEqual([
      {
        version: 3,
        items: [
          { key: "monthly", manager: true, member: true, viewer: false },
          { key: "carry", manager: true, member: false, viewer: false },
        ],
      },
    ]);
});

for (const width of [320, 375, 430, 1440]) {
  test(`K2054-UI-010 幅 ${width}：3 つの画面とどのタブでも横にはみ出さず、題が消えない`, async ({ page }) => {
    await mock(page);
    for (const [path, title] of [
      ["/hypotheses", "仮説と施策"],
      ["/my-progress", "自分の目標"],
      ["/review", "ふりかえり"],
    ] as const) {
      await openAt(page, owner.token, path, width);
      await expect(h1(page)).toHaveText(title, WAIT);
      if (path !== "/my-progress") await expect(page.getByRole("tab").first()).toBeVisible(WAIT);
      await expect.poll(() => overflowX(page), path).toBe(0);
      for (const t of await page.getByRole("tab").all()) {
        await t.click();
        await expect(t).toHaveAttribute("aria-selected", "true");
        await expect(h1(page)).toHaveText(title);
        await expect.poll(() => overflowX(page), `${path} ${await t.textContent()}`).toBe(0);
      }
    }
  });
}

test("K2054-UI-011 タブを押しても、左のメニューは同じ要素のまま（作り直さない）", async ({ page }) => {
  await mock(page);
  await openAt(page, owner.token, "/hypotheses");
  await expect(page.getByRole("tab")).toHaveCount(3, WAIT);
  await page.locator(LEFT).evaluate((el) => el.setAttribute("data-k2054", "same"));
  for (const t of await page.getByRole("tab").all()) {
    await t.click();
    await expect(page.locator(`${LEFT}[data-k2054="same"]`)).toBeVisible();
  }
});
