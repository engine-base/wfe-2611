// K-2044「渡されたチケットを、一覧の自分に関わるものに出す」の画面の試験（実 Chrome）。行 ID（K2044-UI-…）は 11_tickets/K-2044.md の表と 1 対 1。
//   口は網の手前で差し替える（f7-list-mock.ts）。行の handed と meta.counts.handed は本物の口の形（apps/api/test/features/F8/handed-mine.test.ts が見る）。
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { COUNTS, mockMine } from "./f7-list-mock";
import { chip, chips, lastQueryCalls, settingsBtn } from "./k478-filter-kit";
import { item, open, overflowX, rowsOf } from "./list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const FROM = "佐藤 花子";
const LONG = "とても長い名前の人".repeat(8);
const handedItem = (name = FROM, o: Record<string, unknown> = {}) =>
  item(2, {
    title: "問い合わせに一次返信する",
    handed: {
      id: "77777777-0000-4000-8000-000000000001",
      from: { id: "77777777-0000-4000-8000-000000000002", display_name: name },
    },
    ...o,
  });
const rows = (q: URLSearchParams) =>
  q.get("handed") === "true" ? [handedItem()] : [item(1, { handed: null }), handedItem(), item(3)];
const marks = (page: Page) => page.locator('.k-f7-due-mark[data-kind="handed"]:visible');

test("K2044-UI-001 札「渡されたもの」：数は答えの handed。押すと handed=true・done=false で読み直して渡された行だけになり、道にも残る。もう一度押すと「すべて」に戻る", async ({
  page,
}) => {
  const m = await mockMine(page, { rows });
  await open(page);
  await expect(rowsOf(page)).toHaveCount(3);
  const c = chip(page, "渡されたもの");
  await expect(c).toHaveText(new RegExp(`^渡されたもの\\s*${COUNTS.handed}$`));
  await c.click();
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(c).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "すべて")).toHaveAttribute("aria-pressed", "false");
  await expectArrived(page, /[?&]handed=true(&|$)/);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ handed: "true", done: "false" });
  await c.click();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(chip(page, "すべて")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lastQueryCalls(m)["handed"]).toBeUndefined();
});

test("K2044-UI-002 数が 0 なら 0 を出して押せる。前の形の答え（handed が無い）でも、ほかの札の数はそのままで、渡されたものは数なしで押せる", async ({
  page,
}) => {
  await mockMine(page, { rows, counts: { ...COUNTS, handed: 0 } });
  await open(page);
  await expect(chip(page, "渡されたもの")).toHaveText(/^渡されたもの\s*0$/);
  await mockMine(page, { rows, counts: { overdue: 2, today: 3, assigned: COUNTS.assigned, ai: 5, approve: 2 } });
  await open(page);
  await expect(chip(page, "自分が担当")).toHaveText(new RegExp(`^自分が担当\\s*${COUNTS.assigned}$`));
  await expect(chip(page, "渡されたもの")).toHaveText("渡されたもの");
  await expect(chips(page).locator('[aria-disabled="true"]')).toHaveCount(0);
});

test("K2044-UI-003 行の印：渡された行だけに「渡された：〈渡した人〉」が題名の前に出る。題名のリンクは題名だけ。名前が読めなければ「渡された」", async ({
  page,
}) => {
  await mockMine(page, { rows });
  await open(page);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(marks(page)).toHaveCount(1);
  await expect(marks(page)).toHaveText(`渡された：${FROM}`);
  const row = rowsOf(page).filter({ has: marks(page) });
  const link = row.getByRole("link", { name: "問い合わせに一次返信する", exact: true });
  const [mark, title] = [(await marks(page).boundingBox())!, (await link.boundingBox())!];
  expect(mark.y < title.y || mark.x < title.x, "印は題名の前").toBe(true);
  await mockMine(page, { rows: () => [handedItem("")] });
  await open(page);
  await expect(marks(page)).toHaveText("渡された");
});

test("K2044-UI-004 スマホの幅の行にも渡した人の印が出る。長い名前でも幅 320・375・768・1440 で横にはみ出さない", async ({
  page,
}) => {
  await mockMine(page, { rows: () => [item(1), handedItem(LONG)] });
  for (const w of [320, 375, 768, 1440]) {
    await open(page, "/tickets", w);
    await expect(marks(page), `幅 ${w}`).toHaveCount(1);
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
    const box = (await marks(page).boundingBox())!;
    expect(box.x + box.width, `幅 ${w} の印の右端`).toBeLessThanOrEqual(w);
  }
});

test("K2044-UI-005 表示設定の「入れるもの」：「担当しているもの」と「承認するもの・渡されたもの」はチェックが付いて「固定」・外せない。準備中とは書かない", async ({
  page,
}) => {
  await mockMine(page, { rows });
  await open(page);
  await expect(rowsOf(page)).toHaveCount(3);
  await settingsBtn(page).click();
  const g = page.getByRole("group", { name: "入れるもの", exact: true });
  for (const name of ["担当しているもの", "承認するもの・渡されたもの"]) {
    const row = g.getByRole("listitem").filter({ hasText: name }).first();
    await expect(row.getByRole("checkbox"), name).toBeChecked();
    await expectDisabled(row.getByRole("checkbox"), name);
    await expect(row.getByText("固定", { exact: true }), name).toBeVisible();
    await expect(row.locator('[title*="準備中"]'), name).toHaveCount(0);
  }
});
