// K-2070「残りの 4 つの下絵」の画面の試験（実 Chrome）。
//   下絵 /dev/mock/v107-gray/v107-upper・v107-asked・v107-data・v107-words の状態が開く事と、押すと次へ進む事だけを軽く見る（本番の画面にはつながない）。
//   行 ID（K2070-UI-…）は 11_tickets/K-2070.md の表に 1 対 1 で結ぶ
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled, hydrated } from "../_lib/hydrated";

test.use({ timezoneId: "Asia/Tokyo" });

const open = async (page: Page, id: string): Promise<string[]> => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`/dev/mock/v107-gray/${id}`);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await hydrated(page);
  return calls;
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const queue = (page: Page) => page.getByRole("region", { name: "承認待ちの一覧", exact: true });
const band = (page: Page) => page.getByRole("region", { name: "承認と実行", exact: true });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K2070-UI-001 上位の承認：取り消せない物は「中身を見る」でチケットの帯へ移って「認める」。認めると一覧から消える", async ({
  page,
}) => {
  const calls = await open(page, "v107-upper");
  const row = queue(page).getByRole("row", { name: /JD-204/ });
  await expect(row.getByRole("button", { name: "認める", exact: true })).toHaveCount(0);
  await row.getByRole("link", { name: "中身を見る", exact: true }).click();
  await expect(band(page).getByText("上位の承認を待っています。認めますか", { exact: true })).toBeVisible();
  await expect(band(page).getByText(/見積が 100 万円を超えた/)).toBeVisible();
  await band(page).getByRole("button", { name: "認める", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "認める", exact: true }).click();
  await expect(band(page).getByText("高本が認めました", { exact: true })).toBeVisible();
  await button(page, "承認待ちに戻る").click();
  await expect(queue(page).getByRole("row", { name: /KR-040/ })).toBeVisible();
  await expect(queue(page).getByRole("row", { name: /JD-204/ })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("K2070-UI-002 上位の承認：行の「差し戻す」は理由が空だと送れず、書くと行が消えて「担当者に戻りました」と出る", async ({
  page,
}) => {
  await open(page, "v107-upper");
  const row = queue(page).getByRole("row", { name: /KR-040/ });
  await row.getByRole("button", { name: "差し戻す", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "差し戻す", exact: true });
  await dialog.getByRole("button", { name: "差し戻す", exact: true }).click();
  await expect(dialog.getByText("差し戻す理由を書いてください", { exact: true })).toBeVisible();
  await dialog.getByRole("textbox", { name: /差し戻す理由/ }).fill("相見積もりを取ってください");
  await dialog.getByRole("button", { name: "差し戻す", exact: true }).click();
  await expect(page.getByText(/KR-040 を差し戻しました。担当者に戻りました/)).toBeVisible();
  await expect(row).toHaveCount(0);
});

test("K2070-UI-003 判断を仰がれた：答えを選ぶと行が消え、AI の続きが動いて「続きができました」になる", async ({
  page,
}) => {
  const calls = await open(page, "v107-asked");
  await queue(page).getByRole("button", { name: "答える", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "判断を答える", exact: true });
  await dialog.getByRole("button", { name: "答える", exact: true }).click();
  await expect(dialog.getByText("答えを選んでください", { exact: true })).toBeVisible();
  await dialog.getByText("入れない（別の見積にする）", { exact: true }).click();
  await dialog.getByRole("button", { name: "答える", exact: true }).click();
  await expect(queue(page).getByText("「判断を仰がれた」で決めるものはありません", { exact: true })).toBeVisible();
  await button(page, "チケットを見る").click();
  await expect(band(page).getByText("続きができました", { exact: true })).toBeVisible();
  await expect(band(page).getByText(/高本の答え：入れない（別の見積にする）/)).toBeVisible();
  expect(calls).toEqual([]);
});

test("K2070-UI-004 判断を仰がれた：自分の言葉でも答えられ、書いた字がチケットに残る", async ({ page }) => {
  await open(page, "v107-asked");
  await queue(page)
    .getByRole("link", { name: /保守契約の見積を作る/ })
    .click();
  await band(page).getByRole("button", { name: "答える", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "判断を答える", exact: true });
  await dialog.getByText("自分の言葉で答える", { exact: true }).click();
  await dialog.getByRole("textbox", { name: /答え/ }).fill("半年ぶんだけ残す");
  await dialog.getByRole("button", { name: "答える", exact: true }).click();
  await expect(band(page).getByText(/高本の答え：半年ぶんだけ残す/)).toBeVisible();
});

test("K2070-UI-005 データを見る：押すと項目と値の小窓が開き、版を選び直すと値が替わる", async ({ page }) => {
  const calls = await open(page, "v107-data");
  await button(page, "データを見る").click();
  const dialog = page.getByRole("dialog", { name: "成果物のデータ", exact: true });
  await expect(dialog.getByRole("row", { name: /合計（税込）/ })).toContainText("1,683,000 円");
  await expect(dialog.getByText("前の版は 1,716,000 円", { exact: true })).toBeVisible();
  await dialog.getByRole("combobox", { name: /版/ }).click();
  await page.getByRole("option", { name: "版 1", exact: true }).click();
  await expect(dialog.getByRole("row", { name: /合計（税込）/ })).toContainText("1,716,000 円");
  await expect(dialog.getByText(/前の版は/)).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("K2070-UI-006 ことばで探す：「条件にする」で 3 つの条件が入り、期限を外してから当てると、直した条件で一覧が変わる", async ({
  page,
}) => {
  const calls = await open(page, "v107-words");
  const rows = page.getByRole("list", { name: "条件", exact: true }).getByRole("listitem");
  await button(page, "条件にする").click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByText(/「提案」は条件にできなかったので、入れていません/)).toBeVisible();
  await expect(page.getByRole("link", { name: "EG-124", exact: true })).toBeVisible();
  await button(page, "この条件で見る").click();
  await expect(page.getByText("この条件に当たるチケットは 1 件です", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "EG-126", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "EG-124", exact: true })).toHaveCount(0);
  await button(page, "外す：期限").click();
  await expect(rows).toHaveCount(2);
  await button(page, "この条件で見る").click();
  await expect(page.getByRole("link", { name: "EG-124", exact: true })).toBeVisible();
  expect(calls).toEqual([]);
});

test("K2070-UI-007 空・失敗・待ち：4 つとも、起きた事と次にする事が出る。承認待ちの失敗は「もう一度」で読み直せる", async ({
  page,
}) => {
  const texts: readonly (readonly [string, string | RegExp])[] = [
    ["v107-upper-empty", "「上位の承認」で決めるものはありません"],
    ["v107-asked-empty", "「判断を仰がれた」で決めるものはありません"],
    ["v107-data-empty", "項目に分かれたデータはありません"],
    ["v107-words-empty", /条件にできることばが見つかりませんでした/],
    ["v107-asked-failed", "承認待ちを読み込めませんでした。もう一度お試しください"],
    ["v107-data-failed", "データを読み込めませんでした。もう一度お試しください"],
    ["v107-words-failed", /AI から答えが返りませんでした/],
    ["v107-words-wait", "ことばから条件を組んでいます"],
  ];
  for (const [id, text] of texts) {
    await open(page, id);
    const found = typeof text === "string" ? page.getByText(text, { exact: true }) : page.getByText(text);
    await expect(found.filter({ visible: true }).first(), id).toBeVisible();
  }
  for (const id of ["v107-upper-wait", "v107-asked-wait", "v107-data-wait"]) {
    await open(page, id);
    await expect(page.locator('[data-state="loading"]').first(), id).toBeAttached();
  }
  await open(page, "v107-upper-failed");
  await button(page, "もう一度").click();
  await expect(queue(page).getByRole("row", { name: /JD-204/ })).toBeVisible();
});

test("K2070-UI-008 権限の無い人：決めるボタン・答えるボタン・データの表・ことばの箱が出ない", async ({ page }) => {
  await open(page, "v107-upper-denied");
  await expect(band(page).getByText("高本さんの承認を待っています", { exact: true })).toBeVisible();
  await expect(band(page).getByRole("button")).toHaveCount(0);
  await open(page, "v107-asked-denied");
  await expect(band(page).getByText("高本さんの答えを待っています", { exact: true })).toBeVisible();
  await expect(band(page).getByRole("button")).toHaveCount(0);
  await open(page, "v107-data-denied");
  const dialog = page.getByRole("dialog", { name: "成果物のデータ", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("table")).toHaveCount(0);
  await open(page, "v107-words-denied");
  await expect(button(page, "＋ 条件")).toBeVisible();
  await expect(page.getByRole("form", { name: "ことばで探す", exact: true })).toHaveCount(0);
});

test("K2070-UI-009 幅 375：20 の状態のどれも横にはみ出さず、承認待ちはカードで並んで「答える」が押せる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  for (const base of ["v107-upper", "v107-asked", "v107-data", "v107-words"])
    for (const state of ["", "-empty", "-failed", "-wait", "-denied"]) {
      await open(page, `${base}${state}`);
      expect(await overflow(page), `${base}${state}`).toBeLessThanOrEqual(0);
    }
  await open(page, "v107-asked");
  const cards = page.getByRole("region", { name: "承認待ちの一覧（スマホ）", exact: true });
  await cards.getByRole("button", { name: "答える", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "判断を答える", exact: true })).toBeVisible();
});

test("K2070-UI-010 下絵の箱を渡さない一覧では、「条件にする」は今までどおり押せない", async ({ page }) => {
  await open(page, "v107-rest-cond-now");
  await expectDisabled(button(page, "条件にする"));
});
