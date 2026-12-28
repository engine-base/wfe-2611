// v1.0.7 K-1956「一覧の期限のセルに、期限間近の印（今日まで・あと N 日）を出す」の画面の試験（実 Chrome・実装より先に積む）。
//   正の下絵：/dev/mock/v107-gray/v107-due-soon（差し込み口 DueMarkSlot に見本の行・今は 2026-12-06 12:00 日本時間）。
//   本番の一覧（/tickets）は口を網の手前で差し替え（tests/k/f7-list-mock.ts）、時計を止めて見る。印は一覧の行の値だけで決める（口は増えない）。
//   行 ID（K1956-UI-…）は 11_tickets/K-1956.md の表に 1 対 1 で結ぶ。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { item, open, rowsOf, table } from "./list-mock";
import { mockMine } from "./f7-list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const MOCK = "v107-due-soon";
const soon = (within: Locator) => within.locator('.k-f7-due-mark[data-kind="soon"]');
const mockRow = (page: Page, number: string) => page.locator(`tr[data-ticket="${number}"]`);
const openMock = async (page: Page) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`/dev/mock/v107-gray/${MOCK}`);
  await expect(page.locator(`[data-mock="${MOCK}"]`)).toBeVisible();
  return calls;
};

test("K1956-UI-001 下絵：今日が期限は「今日まで」・明日は「あと 1 日」・あさっては「あと 2 日」の印。押せない形でない（aria-disabled・data-pending が無い・title は「期限間近」）。口は呼ばない", async ({
  page,
}) => {
  const calls = await openMock(page);
  const want: [string, string][] = [
    ["EG-102", "今日まで"],
    ["EG-103", "あと 1 日"],
    ["EG-104", "あと 2 日"],
  ];
  for (const [n, label] of want) {
    const mark = soon(mockRow(page, n));
    await expect(mark, n).toHaveCount(1);
    await expect(mark, n).toHaveText(label);
    await expect(mark, n).not.toHaveAttribute("aria-disabled", "true");
    await expect(mark, n).not.toHaveAttribute("data-pending", /.*/);
    await expect(mark, n).toHaveAttribute("title", "期限間近");
  }
  await expect.poll(() => calls.length).toBe(0);
});

test("K1956-UI-002 下絵の境目：3 日先・終わっている物（明日が期限）・期限切れ（炎）には、期限間近の印が出ない。期限切れの炎は前のまま 1 つ", async ({
  page,
}) => {
  await openMock(page);
  for (const n of ["EG-101", "EG-105", "EG-106"]) await expect(soon(mockRow(page, n)), n).toHaveCount(0);
  await expect(mockRow(page, "EG-101").getByRole("img", { name: "期限切れ" })).toHaveCount(1);
});

test("K1956-UI-003 本番の一覧（/tickets・時計は 2026-11-04 08:00 日本時間）：期限 11/04 は「今日まで」・11/06 は「あと 2 日」・11/07 は印なし・完了の 11/05 は印なし・期限切れの 11/01 は炎だけ。一覧の口は 1 回のまま", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-04T08:00:00+09:00"));
  const m = await mockMine(page, {
    rows: () => [
      item(1, { overdue: true, due_on: "2026-11-01" }),
      item(2, { due_on: "2026-11-04" }),
      item(3, { due_on: "2026-11-06" }),
      item(4, { due_on: "2026-11-07" }),
      item(5, { due_on: "2026-11-05", stage: { id: "st", name: "完了", key: "done" } }),
    ],
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(5);
  const rowOf = (n: string) => table(page).locator("tbody tr[data-ticket]", { hasText: n });
  await expect(soon(rowOf("EG-102"))).toHaveText("今日まで");
  await expect(soon(rowOf("EG-103"))).toHaveText("あと 2 日");
  for (const n of ["EG-101", "EG-104", "EG-105"]) await expect(soon(rowOf(n)), n).toHaveCount(0);
  await expect(rowOf("EG-101").getByRole("img", { name: "期限切れ" })).toHaveCount(1);
  await expect.poll(() => m.listCalls.length).toBe(1);
});

test("K1956-UI-004 本番の一覧・幅 768（表が出るいちばん狭い幅。767 以下の自分に関わるものは表を隠す・K-478）：印が出ても頁が横にはみ出さない", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-04T08:00:00+09:00"));
  await mockMine(page, { rows: () => [item(2, { due_on: "2026-11-04" }), item(3, { due_on: "2026-11-06" })] });
  await open(page, "/tickets", 768);
  await expect(rowsOf(page)).toHaveCount(2);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});
