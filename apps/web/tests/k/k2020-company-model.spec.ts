// K-2020「会社モデル /company-model を本物の口につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K2020-UI-001〜015）は 11_tickets/K-2020.md の表と 1 対 1。
//   ログイン・外枠・役は本物（signupViaApi＝会社を作った管理者）。頁が呼ぶ 6 つの口だけを網の手前（page.route）で差し替える：
//     getCompanyModel（GET /api/v1/company-model）・saveCompanyModelTemplate（POST /api/v1/company-model/templates）・
//     getMyClone（GET /api/v1/clones/me）・getServiceStatusForMember（GET /api/v1/service-status）・
//     listMySkills（GET /api/v1/me/skills・K-2021）・listTicketRepeats（GET /api/v1/ticket-repeats・K-2022）。
//   見た目の部品は下絵と同じ apps/web/features/V2/company-model/views.tsx の CompanyModelView。本人の Bridge（127.0.0.1:38617）には届かせない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import {
  MODEL,
  WS,
  WAIT,
  ok,
  fail,
  SAVED_V2,
  SAVED_V3,
  NONE,
  SOLO,
  status,
  mock,
  h1,
  core,
  CARDS,
  RECENT,
  UNREADABLE,
  tab,
  templates,
  saveButton,
  savedToast,
  overflowX,
  expectCards,
  openTemplates,
  openModel,
} from "./k2020-kit";

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS);
});

const open = (page: Page, width = 1440) => openModel(page, owner.token, width);

test("K2020-UI-001 管理者が /company-model を開く：見出し「会社モデル」が 1 つ・定義の箱・札 7 枚・タブ 3 つ・読む口は 1 回ずつ・書く口は呼ばない", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(h1(page)).toHaveCount(1);
  await expect(h1(page)).toHaveText("会社モデル");
  await expect(page.getByText("会社モデル · 第 3 版 · 12/10", { exact: true })).toBeVisible();
  await expectCards(page, true);
  await expect(page.getByText("3 段階 · 2 件（引合 2）", { exact: true })).toBeVisible();
  await expect(page.getByText("佐藤 花子 · 鈴木 一郎（招待中）", { exact: true })).toBeVisible();
  await expect(page.getByText("高本のAI · 佐藤のAI", { exact: true })).toBeVisible();
  await expect(page.getByText("メールを送る", { exact: true })).toBeVisible();
  await expect(page.getByText("承認が要る", { exact: true })).toBeVisible();
  await expect(page.getByText("発注ナビの案件を探す", { exact: true })).toBeVisible();
  await expect(page.getByText("06:00 ／ 06:30", { exact: true })).toBeVisible();
  await expect(page.getByText("京蟻は税込を先に", { exact: true })).toBeVisible();
  await expect(page.getByText("第 3 版で変更", { exact: true })).toBeVisible();
  await expect(page.getByText(RECENT, { exact: true })).toBeVisible();
  for (const name of ["全体", "版の履歴 3", "テンプレ 2"]) await expect(tab(page, name)).toBeVisible();
  await expect(tab(page, "全体")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => [m.n.model, m.n.clone, m.n.skills, m.n.repeats, m.n.save], WAIT).toEqual([1, 1, 1, 1, 0]);
  await expect.poll(() => m.n.status).toBeGreaterThanOrEqual(1);
  expect(m.writes).toEqual([]);
});

test("K2020-UI-002 タブを替える：版の履歴は表に 3 行・テンプレは保存した写しと「自社のいまの定義」の 2 行と注・口は呼び直さない", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await tab(page, "版の履歴 3").click();
  const table = page.getByRole("table", { name: "版の履歴（会社モデル全体）" });
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.locator("tbody tr").first()).toContainText("第 3 版");
  await expect(table.locator("tbody tr").first()).toContainText("12/10");
  await expect(table.locator("tbody tr").first()).toContainText("台帳の形「案件」");
  await expect(table.locator("tbody tr").first()).toContainText("高本 聖斗");
  await expect(table.locator("tbody tr").last()).toContainText("—");
  await tab(page, "テンプレ 2").click();
  const rows = templates(page).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(`${WS} の定義（第 2 版）`);
  await expect(rows.first()).toContainText("第 2 版の写し");
  await expect(rows.first()).toContainText("保存した写し");
  await expect(rows.last()).toContainText("自社のいまの定義");
  await expect(rows.last()).toContainText("第 3 版の写し");
  await expect(saveButton(page)).toBeVisible();
  await expect(page.getByText(/テンプレは勝手には共有されません/)).toBeVisible();
  await tab(page, "全体").click();
  await expect(core(page)).toBeVisible();
  await expect.poll(() => m.n.model).toBe(1);
  expect(m.n.save).toBe(0);
  expect(m.writes).toEqual([]);
});

test("K2020-UI-003 目標も台帳の形も無い会社：「まだ会社モデルがありません」が出て、札とタブは出ない", async ({
  page,
}) => {
  await mock(page, { model: () => ok(NONE) });
  await open(page);
  await expect(page.getByText("まだ会社モデルがありません", { exact: true })).toBeVisible(WAIT);
  await expect(h1(page)).toHaveText("会社モデル");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
  await expect(core(page)).toHaveCount(0);
});

test("K2020-UI-004 層が無い会社（1 人）：「会社（あなた）」と「あなた」と自分の AI の箱が出て、札 7 枚は出ない", async ({
  page,
}) => {
  await mock(page, { model: () => ok(SOLO) });
  await open(page);
  await expect(page.getByText("会社（あなた）", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByText("あなた", { exact: true })).toBeVisible();
  await expect(page.getByText("高本のAI", { exact: true })).toBeVisible();
  await expect(page.getByText("受注 10件", { exact: true })).toBeVisible();
  await expect(page.getByText("チケットを作る · メールを送る", { exact: true })).toBeVisible();
  await expect(
    page.getByText("人を招くと「層」が増え、目標は層ごとに配れるようになります。", { exact: true }),
  ).toBeVisible();
  await expectCards(page, false);
});

test("K2020-UI-005 AI が止まっている：帯「AI は止まっています」が出て、自分の AI の箱は出ない。定義の箱と札は出る", async ({
  page,
}) => {
  await mock(page, { status: () => ok(status("down")) });
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByText(RECENT, { exact: true })).toHaveCount(0);
  await expectCards(page, true);
});

test("K2020-UI-006 口が 403：正本 E-PAGE-002 の文「この画面を見る権限がありません」が出て、定義の箱も札もタブも出ない", async ({
  page,
}) => {
  await mock(page, { model: () => fail(403, "forbidden", "FORBIDDEN") });
  await open(page);
  const box = page.locator('[data-state="error"][data-code="E-PAGE-002"]');
  await expect(box).toBeVisible(WAIT);
  await expect(box).toContainText("この画面を見る権限がありません");
  await expect(core(page)).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
});

test("K2020-UI-007 口が 503 E-PAGE-003：正本の文「Kaname の調子が悪くなっています」が出て、作った数を出さない", async ({
  page,
}) => {
  await mock(page, { model: () => fail(503, "unavailable", "E-PAGE-003") });
  await open(page);
  const box = page.locator('[data-state="error"][data-code="E-PAGE-003"]');
  await expect(box).toBeVisible(WAIT);
  await expect(box).toContainText("Kaname の調子が悪くなっています");
  await expect(core(page)).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
});

test("K2020-UI-008 口の答えを待つ間：定義の箱も札も出さず、答えが返ったら出る", async ({ page }) => {
  const m = await mock(page);
  const release = m.hold("model");
  await open(page);
  await expect.poll(() => m.n.model, WAIT).toBe(1);
  await expect(core(page)).toHaveCount(0);
  await expectCards(page, false);
  await expect(page.getByText("まだ会社モデルがありません", { exact: true })).toHaveCount(0);
  release();
  await expect(core(page)).toBeVisible(WAIT);
  await expectCards(page, true);
  await expect.poll(() => m.n.model).toBe(1);
});

test("K2020-UI-009 脇の口が落ちても頁は出る：自分の AI の口が 500 なら箱の名前は「あなたのAI」・稼働状況の口が 500 なら帯は出ない", async ({
  page,
}) => {
  await mock(page, {
    clone: () => fail(500, "server_error", "INTERNAL"),
    status: () => fail(500, "server_error", "INTERNAL"),
  });
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(page.getByText("あなたのAI", { exact: true })).toBeVisible();
  await expect(page.getByText(RECENT, { exact: true })).toBeVisible();
  await expect(page.getByText("AI は止まっています", { exact: true })).toHaveCount(0);
  await expectCards(page, true);
});

for (const width of [375, 768, 1440]) {
  test(`K2020-UI-010 幅 ${width}：全体・版の履歴・テンプレのどれでも横のはみ出しが 0`, async ({ page }) => {
    await mock(page);
    await open(page, width);
    await expect(core(page)).toBeVisible(WAIT);
    expect(await overflowX(page)).toBe(0);
    await tab(page, "版の履歴 3").click();
    await expect(page.getByRole("table", { name: "版の履歴（会社モデル全体）" })).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    await tab(page, "テンプレ 2").click();
    await expect(templates(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}

test("K2020-UI-011 行き先：目標の画面の道がまだ無い間は目標の札をリンクにしない。組織の「2 人 を見る」は /members に移る", async ({
  page,
}) => {
  await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  const goalLink = page.getByRole("link", { name: "2 層 を見る", exact: true });
  if (isBuilt("/goals")) await expect(goalLink).toHaveAttribute("href", "/goals");
  else {
    await expect(goalLink).toHaveCount(0);
    await expect(page.getByText("2 層", { exact: true })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "2 ページ を見る", exact: true })).toHaveAttribute("href", "/knowledge");
  await expect(page.getByRole("link", { name: "6 件 を見る", exact: true })).toHaveAttribute("href", "/ai/talk");
  await page.getByRole("link", { name: "2 人 を見る", exact: true }).click();
  await expectArrived(page, /\/members$/, WAIT);
});

test("K2020-UI-012 「保存する」を押す：保存する口が 1 回・知らせが出て、読み直した表に保存した行が増える", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await openTemplates(page);
  await expect.poll(() => m.n.model, WAIT).toBe(1);
  // 口の答えを替える前に、前の頼みが着いている（上の poll）。この後の読み直しは保存した行が 1 つ増えた答え
  m.reply.model = () => ok({ ...MODEL, templates: [SAVED_V3, SAVED_V2] });
  await saveButton(page).click();
  await expect(savedToast(page)).toBeVisible(WAIT);
  await expect.poll(() => [m.n.save, m.n.model], WAIT).toEqual([1, 2]);
  await expect(tab(page, "テンプレ 3")).toBeVisible(WAIT);
  const rows = templates(page).locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText(`${WS} の定義（第 3 版）`);
  await expect(rows.last()).toContainText("自社のいまの定義");
  await expect.poll(() => m.n.skills).toBe(1);
  await expect.poll(() => m.n.repeats).toBe(1);
  expect(m.writes).toEqual([]);
});

for (const c of [
  { name: "503 E-PAGE-003", reply: fail(503, "unavailable", "E-PAGE-003"), text: "Kaname の調子が悪くなっています" },
  { name: "403", reply: fail(403, "forbidden", "FORBIDDEN"), text: "この画面を見る権限がありません" },
]) {
  test(`K2020-UI-013 「保存する」が ${c.name}：知らせに正本の文・表は 2 行のまま・読み直さない・また押せる`, async ({
    page,
  }) => {
    const m = await mock(page, { save: () => c.reply });
    await open(page);
    await openTemplates(page);
    await saveButton(page).click();
    await expect(page.getByText(c.text).first()).toBeVisible(WAIT);
    await expect.poll(() => m.n.save, WAIT).toBe(1);
    await expect(savedToast(page)).toHaveCount(0);
    await expect(templates(page).locator("tbody tr")).toHaveCount(2);
    await expect(tab(page, "テンプレ 2")).toBeVisible();
    await expect.poll(() => m.n.model).toBe(1);
    await expect(saveButton(page)).toBeEnabled();
  });
}

test("K2020-UI-014 2 回押し：答えを待つ間はボタンが押せず、保存する口は 1 回だけ・知らせは 1 つ", async ({ page }) => {
  const m = await mock(page);
  const release = m.hold("save");
  await open(page);
  await openTemplates(page);
  await saveButton(page).click();
  await expect.poll(() => m.n.save, WAIT).toBe(1);
  await expectDisabled(saveButton(page), WAIT);
  await saveButton(page).click({ force: true });
  release();
  await expect(savedToast(page)).toHaveCount(1, WAIT);
  await expect(saveButton(page)).toBeEnabled(WAIT);
  await expect.poll(() => m.n.save).toBe(1);
});

for (const c of [
  {
    key: "skills" as const,
    name: "スキルの口が 403",
    reply: fail(403, "forbidden", "FORBIDDEN"),
    still: "発注ナビの案件を探す",
  },
  {
    key: "repeats" as const,
    name: "くり返すチケットの口が 500",
    reply: fail(500, "server_error", "INTERNAL"),
    still: "メールを送る",
  },
]) {
  test(`K2020-UI-015 ${c.name}：その札だけ「読めませんでした」・ほかの札は値が出る`, async ({ page }) => {
    await mock(page, { [c.key]: () => c.reply });
    await open(page);
    await expect(core(page)).toBeVisible(WAIT);
    await expect(page.getByText(UNREADABLE, { exact: true })).toHaveCount(1, WAIT);
    await expect(page.getByText(c.still, { exact: true })).toBeVisible();
    await expect(page.getByText("3 段階 · 2 件（引合 2）", { exact: true })).toBeVisible();
    await expect(page.getByText("京蟻は税込を先に", { exact: true })).toBeVisible();
    for (const name of CARDS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  });
}
