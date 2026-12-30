// K-2069「自分に関わるもの」の見え方の残り（今週まで・自分が担当・承認するものの動き・表の分け方）の画面の試験（実 Chrome・D-220.4）。
//   口は網の手前で差し替える（f7-list-mock.ts の mockMine）。動きの読みは同じ口の limit=5 なので、表の読みと分けて数える。
//   行 ID は 11_tickets/K-2069.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { msg } from "./f5-more-kit";
import { COUNTS, SALES, item, mockMine, ok, queryOf, todayJst, type MineMock, type Reply } from "./f7-list-mock";
import { MINE_KEY, card, cards, settingsBtn, side, weekOf } from "./k478-filter-kit";
import { open, rowsOf, table } from "./list-mock";

const MOVES = "自分が担当・承認するものの動き";
const TODO = "55555555-0000-4000-8000-00000000000a";
const isMoves = (q: URLSearchParams) => q.get("limit") === "5";
const listOnly = (m: MineMock) => m.listCalls.filter((q) => !isMoves(q)).map(queryOf);
const movesOnly = (m: MineMock) => m.listCalls.filter(isMoves).map(queryOf);
const dialog = (page: Page) => page.getByRole("dialog", { name: "自分に関わるものの見え方", exact: true });
const movesBox = (page: Page) => side(page).getByRole("region", { name: MOVES, exact: true });
const splitBtn = (page: Page, name: string) =>
  dialog(page).getByRole("group", { name: "表の分け方", exact: true }).getByRole("button", { name, exact: true });
async function ready(page: Page, o: Parameters<typeof mockMine>[1] = {}): Promise<MineMock> {
  const m = await mockMine(page, { counts: { ...COUNTS, week: 4 }, ...o });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  return m;
}

test("K2069-UI-020 「今週まで」の札：はじめは出ない。表示設定で選ぶと口の数（week）で出て、押すと期限が今日から今週の日曜まで・完了を除いた行を読む。もう一度押すと戻る。開き直しても札は残り、「はじめに戻す」で消える", async ({
  page,
}) => {
  const m = await ready(page);
  await expect(card(page, "今週まで")).toHaveCount(0);
  await settingsBtn(page).click();
  await dialog(page).getByRole("checkbox", { name: "今週まで", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(card(page, "今週まで")).toHaveText(/今週まで\s*4/);
  await expect(cards(page).getByRole("button")).toHaveCount(5);
  await card(page, "今週まで").click();
  const today = todayJst();
  await expect
    .poll(() => listOnly(m).at(-1))
    .toMatchObject({ view: "mine", due_from: today, due_to: weekOf(today).to, done: "false" });
  await page.reload();
  await expect(card(page, "今週まで")).toHaveCount(1);
  await settingsBtn(page).click();
  await dialog(page).getByRole("button", { name: "はじめに戻す", exact: true }).click();
  await expect(card(page, "今週まで")).toHaveCount(0);
  await expect(cards(page).getByRole("button")).toHaveCount(4);
});

test("K2069-UI-021 「自分が担当・承認するものの動き」：はじめは出ず口も読まない。選ぶと右の列に、最近変わった順の 5 件までを 1 回読んで出す（番号・日・状態・題名は詳細へのリンク）", async ({
  page,
}) => {
  const m = await ready(page, {
    rows: (q) =>
      isMoves(q)
        ? [item(7, { title: "請求の様式を決める", updated_at: "2026-11-15T03:00:00Z" })]
        : [item(1), item(2), item(3)],
  });
  await expect(movesBox(page)).toHaveCount(0);
  expect(movesOnly(m)).toEqual([]);
  await settingsBtn(page).click();
  await dialog(page).getByRole("checkbox", { name: MOVES, exact: true }).check();
  await page.keyboard.press("Escape");
  const link = movesBox(page).getByRole("link", { name: "請求の様式を決める", exact: true });
  await expect(link).toHaveAttribute("href", `/tickets/${item(7).id}`);
  await expect(movesBox(page)).toContainText("EG-107");
  await expect(movesBox(page)).toContainText("未着手");
  await expect.poll(() => movesOnly(m)).toEqual([{ view: "mine", sort: "updated_at", limit: "5" }]);
});

test("K2069-UI-022 動きが 0 件なら「まだ動きはありません」、口が落ちていれば読み込めない文を箱の中に出し、表はそのまま", async ({
  page,
}) => {
  let answer: Reply = ok([], { next_cursor: null });
  await ready(page, { reply: (q) => (isMoves(q) ? answer : undefined) });
  await settingsBtn(page).click();
  await dialog(page).getByRole("checkbox", { name: MOVES, exact: true }).check();
  await expect(movesBox(page)).toContainText("まだ動きはありません");
  answer = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
  await page.reload();
  await expect(movesBox(page)).toContainText(msg("E-PAGE-007"));
  await expect(rowsOf(page)).toHaveCount(3);
});

test("K2069-UI-023 表の分け方：「グループ」は group_by=scope でグループの名前の見出し、「状態」は group_by=stage で状態の見出し、「期限」に戻すと group_by が外れて期限の見出しに戻る。選びは覚える", async ({
  page,
}) => {
  const m = await ready(page, {
    reply: (q) => {
      const by = q.get("group_by");
      if (!by || isMoves(q)) return undefined;
      const id = by === "scope" ? SALES : TODO;
      const groups = [{ id, name: by === "scope" ? "営業" : "未着手", count: 3 }];
      return ok(
        [1, 2, 3].map((i) => item(i, { group_id: id })),
        { next_cursor: null, counts: COUNTS, groups },
      );
    },
  });
  const heads = table(page).locator("tr.k-list-section");
  await settingsBtn(page).click();
  await splitBtn(page, "グループ").click();
  await expect(heads).toHaveText([/営業\s*3 件/]);
  await expect.poll(() => listOnly(m).at(-1)?.["group_by"]).toBe("scope");
  await page.reload();
  await expect(heads).toHaveText([/営業\s*3 件/]);
  await settingsBtn(page).click();
  await expect(splitBtn(page, "グループ")).toHaveAttribute("aria-pressed", "true");
  await splitBtn(page, "状態").click();
  await expect(heads).toHaveText([/未着手\s*3 件/]);
  await expect.poll(() => listOnly(m).at(-1)?.["group_by"]).toBe("stage");
  await splitBtn(page, "期限").click();
  await expect(table(page).locator("tr.k-list-section[data-group]")).toHaveCount(0);
  await expect(table(page).locator("tr.k-list-section[data-section]")).not.toHaveCount(0);
  await expect.poll(() => listOnly(m).at(-1)?.["group_by"]).toBeUndefined();
  expect(await page.evaluate((k) => window.localStorage.getItem(k), MINE_KEY)).toContain('"split":"due"');
});
