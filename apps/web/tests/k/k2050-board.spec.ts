// K-2050 チケットの画面の見え方「カンバン」（/tickets?view=board）の試験。実 Chrome。行 ID（K2050-UI-…）は 11_tickets/K-2050.md の行の表と 1 対 1。
//   口は網の手前で差し替える（一覧の試験の tests/k/list-mock.ts の mockList。窓で状態を替える試験だけ、詳細の道具 notion-detail-mock.ts）。固定の待ちは使わない。
//   状態の一覧はわざと並びを崩して答える（列は position の順・名前と色はマスタのまま、を見る）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kPick } from "../_lib/kselect";
import {
  ME,
  SALES,
  gate,
  idOf,
  item,
  mockList,
  ok,
  open,
  overflowX,
  views,
  type ListMock,
  type Reply,
} from "./list-mock";
import { NUMBER, TID, TITLE, mockNotion, props } from "./notion-detail-mock";
import { closeBtn, expectClosed, expectPeek, peek } from "./peek-kit";

const PATH = "/tickets?view=board";
const NOW = new Date("2026-12-28T00:00:00.000Z");
const stage = (n: number, name: string, key: string | null, color_key: string) => ({
  id: `55555555-0000-4000-8000-0000000000b${n}`,
  name,
  key,
  color_key,
  position: n,
  lock: null,
});
const TODO = stage(1, "未着手", "todo", "gray");
const DOING = stage(2, "作業中", "doing", "indigo");
const REVIEW = stage(3, "社内レビュー", null, "violet");
const DONE = stage(4, "完了", "done", "green");
const MASTER = [DONE, REVIEW, TODO, DOING];
const at = ({ id, name, key, color_key }: typeof TODO) => ({ id, name, key, color_key });

const ROWS = [
  item(1, { stage: at(TODO), due_on: "2026-12-20", overdue: true }),
  item(2, { stage: at(TODO), due_on: "2026-12-28", delegated_to_clone: true }),
  item(3, {
    stage: at(DOING),
    due_on: null,
    stuck: { by: "hold", reason: null, days: 7 },
  }),
];

const board = (page: Page): Locator => page.getByRole("group", { name: "状態ごとのチケット", exact: true });
const lanes = (page: Page): Locator => board(page).locator(":scope > section");
const lane = (page: Page, name: string, n: number): Locator =>
  board(page).getByRole("region", { name: `${name} ${n} 件`, exact: true });
const card = (page: Page, title: string): Locator =>
  board(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title, exact: true }) });
const main = (page: Page): Locator => page.getByRole("region", { name: "カンバン", exact: true });
const more = (page: Page): Locator => main(page).getByRole("button", { name: "もっと見る", exact: true });
const again = (page: Page): Locator => main(page).getByRole("button", { name: "もう一度", exact: true });
/** カンバンの読み（一覧の木の読み・会社に 1 件も無いかの読みと分ける） */
const boardCalls = (m: ListMock): URLSearchParams[] =>
  m.listCalls.filter((q) => q.get("view") === "all" && q.get("tree") === null && q.get("limit") !== "1");
const down: Reply = { status: 500, body: { error: "server_error", code: "INTERNAL" } };

/** 状態の一覧の口。読んだ数を返す（status を替えると断る） */
async function stagesApi(page: Page): Promise<{ reads: number; status: number }> {
  const s = { reads: 0, status: 200 };
  await page.route(/\/api\/v1\/ticket_stages(\?|$)/, (route) => {
    s.reads += 1;
    return route.fulfill({
      status: s.status,
      contentType: "application/json",
      body: JSON.stringify(s.status === 200 ? { data: MASTER, meta: { limit: 50 } } : down.body),
    });
  });
  return s;
}
async function setup(page: Page, o: Partial<ListMock> = {}) {
  const m = await mockList(page, { list: () => ok(ROWS, { next_cursor: null }), ...o });
  return { m, stages: await stagesApi(page) };
}

test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(NOW);
});

test("K2050-UI-001 タブ「カンバン」は「一覧」の次。一覧から押すと ?view=board に移り、左のメニュー・題・タブは同じ要素のまま。口の答えを待つ間も題とタブと検索条件が出ている", async ({
  page,
}) => {
  const hold = gate();
  await setup(page, {
    list: async (q) => {
      if (q.get("tree") === null) await hold.wait;
      return ok(ROWS, { next_cursor: null });
    },
  });
  await open(page, "/tickets?view=all");
  const names = await views(page).locator(".k-list-view").allInnerTexts();
  expect(names.indexOf("カンバン")).toBe(names.indexOf("一覧") + 1);
  const frame = await page.evaluateHandle(() =>
    ['nav[aria-label="メニュー"]', "#tickets-title", 'nav[aria-label="チケットの見え方"]'].map((s) =>
      document.querySelector(s),
    ),
  );
  const kept = () => page.evaluate((els) => els.map((e) => e?.isConnected === true), frame);
  expect(await kept()).toEqual([true, true, true]);
  await views(page).getByRole("link", { name: "カンバン", exact: true }).click();
  await expect(main(page).getByRole("region", { name: "検索条件" })).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("チケット");
  await expect(views(page).locator('[aria-current="page"]')).toHaveText("カンバン");
  expect(await kept()).toEqual([true, true, true]);
  hold.open();
  await expect(board(page)).toBeVisible();
  await expectArrived(page, (u) => u.pathname === "/tickets" && u.search === "?view=board");
  expect(await kept()).toEqual([true, true, true]);
});

test("K2050-UI-002 列は会社の状態の一覧の名前・色・並びのとおり（0 件の列も出る）。カードは番号・題名・期限（期限切れは赤）・担当・AI の印・詰まりの訳を出す", async ({
  page,
}) => {
  await setup(page);
  await open(page, PATH);
  await expect(lanes(page)).toHaveCount(4);
  expect(await lanes(page).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).toEqual([
    "未着手 2 件",
    "作業中 1 件",
    "社内レビュー 0 件",
    "完了 0 件",
  ]);
  expect(
    await lanes(page)
      .locator("header .k-color-tag")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-color"))),
  ).toEqual(["gray", "indigo", "violet", "green"]);
  await expect(lane(page, "未着手", 2).getByRole("listitem")).toHaveCount(2);
  await expect(card(page, "チケット 1")).toContainText("EG-101");
  await expect(card(page, "チケット 1")).toContainText("12/20");
  await expect(card(page, "チケット 1").getByLabel("期限切れ")).toBeVisible();
  await expect(card(page, "チケット 1")).toContainText("担当 高本");
  await expect(card(page, "チケット 2")).toContainText("今日");
  await expect(card(page, "チケット 2")).toContainText("AI");
  await expect(card(page, "チケット 3")).toContainText("詰まっています");
  await expect(card(page, "チケット 3")).toContainText("保留が 7 日続いています");
});

test("K2050-UI-003 カードを押すと、移らずにいつものチケットの窓が開く（道に open が付き、カードに今の印）。閉じると道が戻り、カンバンは残る。リンクの行き先はチケットの頁のまま", async ({
  page,
}) => {
  await setup(page);
  await open(page, PATH);
  const link = card(page, "チケット 3").getByRole("link");
  await expect(link).toHaveAttribute("href", `/tickets/${idOf(3)}`);
  await link.click();
  await expectArrived(page, /\/tickets\?view=board&open=EG-103$/);
  await expectPeek(page, "side");
  await expect(peek(page).locator("#ticket-side-title")).toHaveText("チケット 3");
  await expect(page.locator('.k-v2kb-card[aria-current="true"]')).toHaveCount(1);
  await expect(page.locator('.k-v2kb-card[aria-current="true"]')).toContainText("EG-103");
  await closeBtn(page).click();
  await expectClosed(page);
  await expectArrived(page, (u) => u.search === "?view=board");
  await expect(card(page, "チケット 3")).toBeVisible();
  await expect(page.locator('.k-v2kb-card[aria-current="true"]')).toHaveCount(0);
});

test("K2050-UI-004 絞り：グループ・帯の欄・言葉が一覧の口に届く。条件は一覧のタブへ引き継ぐ。絞った 0 件は列を残して「条件に合うチケットはありません」", async ({
  page,
}) => {
  const { m } = await setup(page, {
    list: (q) => ok(q.get("q") ? [] : ROWS, { next_cursor: null }),
  });
  await open(page, `${PATH}&scope=${SALES}&done=false&assignee_ids=${ME}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("営業");
  await expect(lanes(page)).toHaveCount(4);
  await expect
    .poll(() => Object.fromEntries(boardCalls(m).at(-1) ?? []))
    .toEqual({
      view: "all",
      scope_id: SALES,
      done: "false",
      assignee_ids: ME,
      limit: "50",
    });
  const list = await views(page).getByRole("link", { name: "一覧", exact: true }).getAttribute("href");
  const to = new URL(list ?? "", "http://x").searchParams;
  expect([to.get("view"), to.get("scope"), to.get("done"), to.get("assignee_ids")]).toEqual([
    "all",
    SALES,
    "false",
    ME,
  ]);
  await main(page).getByRole("searchbox", { name: "題名か番号で絞る" }).fill("請求");
  await expect.poll(() => boardCalls(m).at(-1)?.get("q")).toBe("請求");
  await expect(main(page).getByText("条件に合うチケットはありません")).toBeVisible();
  await expect(lanes(page)).toHaveCount(4);
  await expect(board(page).getByRole("listitem")).toHaveCount(0);
});

test("K2050-UI-005 続き：次が在る時だけ、読んだ分だけだと分かる字と［もっと見る］が出る。続きが読めない時は読んだカードを残して［もう一度］・読めたら足され、続きが無ければ字もボタンも消える", async ({
  page,
}) => {
  let bad = true;
  const { m } = await setup(page, {
    list: (q) => {
      if (q.get("cursor") === null) return ok(ROWS, { next_cursor: "next-1" });
      return bad ? down : ok([ROWS[0], item(4, { stage: at(DONE) })], { next_cursor: null });
    },
  });
  await open(page, PATH);
  await expect(main(page).getByText("読み込んだ 3 件を並べています。")).toBeVisible();
  await more(page).click();
  await expect(again(page)).toBeVisible();
  await expect(board(page).getByRole("listitem")).toHaveCount(3);
  bad = false;
  await again(page).click();
  await expect(lane(page, "完了", 1)).toBeVisible();
  // 読む間に動いて 2 回出た行は 1 枚だけ
  await expect(board(page).getByRole("listitem")).toHaveCount(4);
  await expect.poll(() => boardCalls(m).map((q) => q.get("cursor"))).toEqual([null, "next-1", "next-1"]);
  await expect(more(page)).toHaveCount(0);
  await expect(main(page).getByText(/^読み込んだ/)).toHaveCount(0);
});

test("K2050-UI-006 0 件：絞っていなければ空の形と［チケットを作る］（押すと作る面）。書けるグループが無い人には［チケットを作る］を出さない", async ({
  page,
}) => {
  const none = { list: () => ok([], { next_cursor: null }) };
  await setup(page, none);
  await open(page, PATH);
  await expect(main(page).getByText("カンバンに出すチケットがありません")).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await main(page).getByRole("button", { name: "チケットを作る" }).click();
  await expectArrived(page, (u) => u.searchParams.get("new") === "1");

  const viewer = await page.context().newPage();
  await setup(viewer, { ...none, writable: [] });
  await open(viewer, PATH);
  await expect(main(viewer).getByText("カンバンに出すチケットがありません")).toBeVisible();
  await expect(main(viewer).getByRole("button", { name: "チケットを作る" })).toHaveCount(0);
});

test("K2050-UI-007 読めない時：500 は本文だけが失敗の 1 件になり［もう一度］で出る。429 は待つ間［もう一度］を押せない。状態の一覧が読めない時も失敗の 1 件と［もう一度］", async ({
  page,
}) => {
  let reply: Reply = down;
  const { stages } = await setup(page, { list: () => reply });
  const failed = main(page).locator('.k-state[data-state="error"]');
  await open(page, PATH);
  await expect(failed).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("チケット");
  await expect(views(page).locator('[aria-current="page"]')).toHaveText("カンバン");
  reply = ok(ROWS, { next_cursor: null });
  await failed.getByRole("button").first().click();
  await expect(lanes(page)).toHaveCount(4);

  reply = { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 30 } };
  await page.reload();
  await expect(failed).toHaveAttribute("data-wait", "30");
  await expectDisabled(again(page));

  reply = ok(ROWS, { next_cursor: null });
  stages.status = 500;
  await page.reload();
  await expect(failed).toBeVisible();
  stages.status = 200;
  await failed.getByRole("button").first().click();
  await expect(lanes(page)).toHaveCount(4);
});

test("K2050-UI-008 初めの読みを増やさない：/tickets を開いても、カンバンの読みと状態の一覧の読みは 0 回。直に ?view=board を開いた時は、一覧の口と状態の口を 1 回ずつ", async ({
  page,
}) => {
  const a = await setup(page);
  await open(page, "/tickets");
  await expect(page.getByRole("table", { name: "チケットの一覧" })).toBeVisible();
  await expectArrived(page, (u) => u.pathname === "/tickets");
  expect([boardCalls(a.m).length, a.stages.reads]).toEqual([0, 0]);

  const other = await page.context().newPage();
  const b = await setup(other);
  await open(other, PATH);
  await expect(lanes(other)).toHaveCount(4);
  await expectArrived(other, (u) => u.search === "?view=board");
  await expect.poll(() => [b.m.listCalls.length, b.stages.reads]).toEqual([1, 1]);
});

test("K2050-UI-009 窓で状態を替えると、カンバンを読み直してカードが新しい列に移る", async ({ page }) => {
  const m = await mockNotion(page, { t: { stage: { key: "todo", name: "未着手" } } });
  await stagesApi(page);
  let reads = 0;
  await page.route(/\/api\/v1\/tickets(\?|$)/, (route) => {
    reads += 1;
    const now = MASTER.find((s) => s.key === m.t.stage?.["key"]) ?? TODO;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [item(1, { id: TID, number: NUMBER, title: TITLE, stage: at(now) })],
        meta: { next_cursor: null },
      }),
    });
  });
  await open(page, PATH);
  await expect(lane(page, "未着手", 1)).toBeVisible();
  const before = reads;
  await card(page, TITLE).getByRole("link").click();
  await expectPeek(page, "side");
  await kPick(page, props(peek(page)).getByRole("combobox", { name: "状態", exact: true }), "作業中");
  await expect.poll(() => m.patches).toEqual([{ stage_key: "doing" }]);
  await expect.poll(() => reads).toBeGreaterThan(before);
  await closeBtn(page).click();
  await expectClosed(page);
  await expect(lane(page, "作業中", 1).getByRole("listitem")).toHaveCount(1);
  await expect(lane(page, "未着手", 0)).toBeVisible();
});

for (const width of [320, 375, 430, 768, 1440])
  test(`K2050-UI-010 幅 ${width}：頁が横にはみ出さず、列は箱の中で横に流れる。題名とタブが見える`, async ({ page }) => {
    const long = "先方の担当者が異動したので新しい担当が決まるまで待っている見積もりの件";
    await setup(page, {
      list: () => ok([...ROWS, item(5, { title: long, stage: at(REVIEW) })], { next_cursor: "next-1" }),
    });
    await open(page, PATH, width);
    await expect(card(page, "チケット 1")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(views(page).getByRole("link", { name: "カンバン", exact: true })).toBeInViewport({ ratio: 0.9 });
    await expect(more(page)).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    const box = await board(page).evaluate((e) => ({ inner: e.scrollWidth, own: e.clientWidth }));
    if (width <= 430) expect(box.inner, "列は箱より広い").toBeGreaterThan(box.own);
    await card(page, long).scrollIntoViewIfNeeded();
    await expect(card(page, long)).toBeInViewport();
    expect(await overflowX(page), "横に流した後").toBeLessThanOrEqual(0);
  });
