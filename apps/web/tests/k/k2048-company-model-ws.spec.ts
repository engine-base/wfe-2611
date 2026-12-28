// K-2048「会社モデルを、左のメニューからワークスペースの管理の中へ移す」の画面の試験（実 Chrome）。
//   ログイン・外枠・役は本物（signupViaApi の管理者）。会社モデルの頁が呼ぶ口だけを網の手前で差し替える（k2020-kit.ts）。固定の待ちは使わない。
//   行 ID は 11_tickets/K-2048.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { setupDone, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { openAt } from "./f10-kit";
import { WAIT, WS, core, fail, h1, mock, openModel, overflowX } from "./k2020-kit";

const PATH = "/company-model";
const NAME = "会社モデル";
const ROWS = ["メンバー", "チケットの設定", "記録", "つないだ AI", "設定", NAME, "AI の動かし方", "退会する"];
const LEAD = "会社の決まりごとの今の姿を見る所です。中身は、それぞれの画面で作ります";
const left = (page: Page) => page.getByRole("navigation", { name: "メニュー", exact: true });
const sub = (page: Page) => page.locator('aside[aria-label="ワークスペースの管理の中"]');
const row = (page: Page) => sub(page).getByRole("link", { name: NAME, exact: true });
const body = (page: Page) => page.locator(".k-inv-fill");
const cards = (page: Page) => page.locator(".k-cm-all .k-v2-grid > *");

type Marked = Element & { __k2048?: boolean };
/** 左のメニューの要素に印を置く（作り直すか、頁を読み直すと消える） */
const mark = (page: Page) => left(page).evaluate((el) => void ((el as Marked).__k2048 = true));
const kept = (page: Page) => left(page).evaluate((el) => (el as Marked).__k2048 === true);

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS);
  await setupDone(owner);
});

test("K2048-UI-001 左のメニューに会社モデルの行が無く、いまの場所は「ワークスペースの管理」。中のメニューの「会社モデル」が光り、題・パンくず・頭の 1 行が出て、新規作成のボタンは無い", async ({
  page,
}) => {
  await mock(page);
  await openModel(page, owner.token);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(left(page).getByText(NAME, { exact: true })).toHaveCount(0);
  await expect(left(page).locator('a[aria-current="page"]')).toContainText("ワークスペースの管理");
  await expect(sub(page).locator(".k-me-sub-t")).toHaveText(ROWS);
  await expect(row(page)).toHaveAttribute("aria-current", "page");
  await expect(h1(page)).toHaveText(NAME);
  const crumbs = page.getByRole("navigation", { name: "いまの場所" });
  await expect(crumbs.getByRole("link", { name: "ワークスペースの管理" })).toHaveAttribute("href", "/members");
  await expect(crumbs).toContainText(NAME);
  await expect(body(page).getByText(LEAD)).toBeVisible();
  await expect(body(page).getByRole("button", { name: /新規|新しい|作成|作る|足す|追加/ })).toHaveCount(0);
});

test("K2048-UI-002 メンバーから行を押して移る：答えを待つ間も、左のメニューは同じ要素のまま・中のメニューと題が出ている", async ({
  page,
}) => {
  const m = await mock(page);
  const release = m.hold("model");
  await openAt(page, owner.token, "/members");
  await expect(row(page)).toBeVisible(WAIT);
  await mark(page);
  await row(page).click();
  await expectArrived(page, (u) => u.pathname === PATH);
  await expect.poll(() => m.n.model, WAIT).toBe(1);
  await expect(h1(page)).toHaveText(NAME);
  await expect(core(page)).toHaveCount(0);
  await expect(sub(page).locator(".k-me-sub-t")).toHaveText(ROWS);
  await expect(row(page)).toHaveAttribute("aria-current", "page");
  release();
  await expect(core(page)).toBeVisible(WAIT);
  await expect(sub(page).locator(".k-me-sub-t")).toHaveText(ROWS);
  expect(await kept(page)).toBe(true);
});

test("K2048-UI-003 読めない時（503）は題と中のメニューを出したまま・見る権限が無い時（403）は中のメニューを出さない", async ({
  page,
}) => {
  const m = await mock(page, { model: () => fail(503, "unavailable", "E-PAGE-003") });
  await openModel(page, owner.token);
  await expect(page.locator('[data-state="error"][data-code="E-PAGE-003"]')).toBeVisible(WAIT);
  await expect(h1(page)).toHaveText(NAME);
  await expect(sub(page).locator(".k-me-sub-t")).toHaveText(ROWS);
  m.reply.model = () => fail(403, "forbidden", "FORBIDDEN");
  await page.goto(PATH);
  await expect(page.locator('[data-state="error"][data-code="E-PAGE-002"]')).toBeVisible(WAIT);
  await expect(sub(page)).toHaveCount(0);
});

test("K2048-UI-004 箱から作る画面へ：台帳の形・チケット・スキル・メンバー・ナレッジ・自分のAI へつながり（目標は画面が在る時だけ）、押しても頁を読み直さない", async ({
  page,
}) => {
  await mock(page);
  await openModel(page, owner.token);
  await expect(core(page)).toBeVisible(WAIT);
  const links = cards(page).locator("a.k-link");
  const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  const want = ["/settings/ledgers", "/tickets", "/ai/skills", "/members", "/knowledge", "/ai/talk"];
  expect(hrefs).toEqual(isBuilt("/goals") ? ["/goals", ...want] : want);
  await mark(page);
  await cards(page).locator('a[href="/knowledge"]').click();
  await expectArrived(page, /\/knowledge(\/.*)?$/, WAIT);
  expect(await kept(page)).toBe(true);
});

test("K2048-UI-005 箱の段組は本文の幅で決まる：1440 は 3 列・375 は 1 列・どの幅でも箱が細くなりすぎず（240 以上）、横のはみ出しが 0", async ({
  page,
}) => {
  await mock(page);
  await openModel(page, owner.token);
  for (const width of [1440, 1280, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(core(page)).toBeVisible(WAIT);
    const boxes = await cards(page).evaluateAll((els) =>
      els.map((e) => ({ x: Math.round(e.getBoundingClientRect().x), w: e.getBoundingClientRect().width })),
    );
    const cols = new Set(boxes.map((b) => b.x)).size;
    expect(boxes, `幅 ${width}`).toHaveLength(7);
    if (width === 1440) expect(cols, `幅 ${width} の列`).toBe(3);
    if (width === 375) expect(cols, `幅 ${width} の列`).toBe(1);
    for (const b of boxes) expect(b.w, `幅 ${width} の箱の幅`).toBeGreaterThanOrEqual(240);
    expect(await overflowX(page), `幅 ${width}`).toBe(0);
  }
});

test("K2048-UI-006 幅 375：下のタブと「メニュー」の引き出しに会社モデルが無く、管理の中のメニュー（ボタン）から選べる", async ({
  page,
}) => {
  await mock(page);
  await openModel(page, owner.token, 375);
  await expect(core(page)).toBeVisible(WAIT);
  const tabs = page.getByRole("navigation", { name: "下のタブ" });
  await expect(tabs.getByText(NAME, { exact: true })).toHaveCount(0);
  await tabs.getByRole("button", { name: "メニュー" }).click();
  const sheet = page.getByRole("navigation", { name: "メニュー（全部）" });
  await expect(sheet.getByText("ワークスペースの管理", { exact: true })).toBeVisible();
  await expect(sheet.getByText(NAME, { exact: true })).toHaveCount(0);
  await tabs.getByRole("button", { name: "メニュー" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(sub(page).locator(".k-inv-sub-trigger")).toContainText(NAME);
});
