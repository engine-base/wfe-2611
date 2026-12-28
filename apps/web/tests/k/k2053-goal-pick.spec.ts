// K-2053 「今日やること」の［目標を選ぶ］に、会社・グループ・自分の目標が並ぶ（実 Chrome）。土台は K-2037 の差し替え（k2037-today-mock.ts）。
//   行 ID（K2053-UI-…）は 11_tickets/K-2053.md の表と 1 対 1
import { expect, test } from "@playwright/test";
import { mockList, open } from "./list-mock";
import { DAY, NOW, PATH, btn, fail, ok, queue, queueRow, tid, todayApi } from "./k2037-today-mock";
import { BOARD, TEAM } from "./k2053-goals-sample";

const ORPHANS = queue("orphan", [queueRow(13)], { blocked: 0, pool: 0, orphan: 1 });

test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(NOW);
});

test("K2053-UI-030 目標の口は小窓を開いた時だけ 1 回読み、見える目標の全部と「自主目標にする」が並ぶ。目標を選ぶとその id が 1 回届く", async ({
  page,
}) => {
  await mockList(page);
  let read = 0;
  const goals = () => {
    read += 1;
    return ok(BOARD);
  };
  const calls = await todayApi(page, { day: () => ok(DAY), queue: () => ok(ORPHANS), goals });
  await open(page, `${PATH}&part=orphan`);
  await expect(btn(page, "目標を選ぶ")).toBeVisible();
  expect(read).toBe(0);
  await btn(page, "目標を選ぶ").click();
  const d = page.getByRole("dialog", { name: "目標を選ぶ" });
  await expect(d.getByRole("radio")).toHaveCount(BOARD.rows.length + 1);
  await d.getByRole("radio", { name: "営業：受注", exact: true }).check();
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => calls.mark).toEqual([{ id: tid(13), body: { goal_state: "goal", goal_id: TEAM } }]);
  expect(read).toBe(1);
});

test("K2053-UI-031 目標の口が読めない時は訳を知らせ、小窓は開いたまま「自主目標にする」を選べる", async ({ page }) => {
  await mockList(page);
  const goals = () => fail(503, "E-PAGE-003");
  await todayApi(page, { day: () => ok(DAY), queue: () => ok(ORPHANS), goals });
  await open(page, `${PATH}&part=orphan`);
  await btn(page, "目標を選ぶ").click();
  const d = page.getByRole("dialog", { name: "目標を選ぶ" });
  await expect(page.getByText(/Kaname の調子が悪くなっています/).first()).toBeVisible();
  await expect(d.getByRole("radio", { name: "自主目標にする" })).toBeVisible();
  // 小窓が開いている間、下の頁は読み上げから隠れる。隠れた物も含めて、頁が消えていないのを見る
  await expect(page.getByRole("region", { name: "今日やること", exact: true, includeHidden: true })).toBeAttached();
});
