// v1.0.7 K-1966「期限の時刻」の画面の試験（実 Chrome・実装より先に積む）。詳細の土台は due-mock.ts（K-484）・一覧は list-mock。
//   行 ID（K1966-…）は 11_tickets/K-1966.md の表に 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { AHEAD, NOW, dueValue, mockDue, openDetail, popup, reasonBox, timeBox } from "./due-mock";
import { mockMine } from "./f7-list-mock";
import { item, open, rowsOf, table } from "./list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const timeBtn = (page: Page, name: string) => dueValue(page).getByRole("button", { name, exact: true });
const go = (page: Page) => popup(page).getByRole("button", { name: "11/09 にする", exact: true });

test("K1966-UI-001 「時刻を決める」→ 今の期限の日のまま小窓が開き、時刻は空・同じままなら押せない。18:00 と理由で due_time を足して 1 回送り、行に「18:00」が出る", async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const d = await mockDue(page, { due: AHEAD, time: null });
  await openDetail(page);
  await timeBtn(page, "時刻を決める").click();
  await expect(timeBox(page)).toHaveValue("");
  await expect(go(page)).toHaveAttribute("aria-disabled", "true");
  await timeBox(page).fill("18:00");
  await reasonBox(page).fill("夕方までに");
  await go(page).click();
  await expect(timeBtn(page, "18:00")).toBeVisible();
  await expect
    .poll(() => d.patches.map((p) => p.body))
    .toEqual([{ due_on: AHEAD, due_reason: "夕方までに", expected_due_on: AHEAD, due_time: "18:00" }]);
});

test("K1966-UI-002 時刻のある期限：時刻を空にして送ると due_time は null。期限をなくすときは due_time を送らない", async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const d = await mockDue(page, { due: AHEAD, time: "18:00" });
  await openDetail(page);
  await timeBtn(page, "18:00").click();
  await expect(timeBox(page)).toHaveValue("18:00");
  await timeBox(page).fill("");
  await reasonBox(page).fill("終日でよい");
  await go(page).click();
  await expect.poll(() => d.patches.length).toBe(1);
  await expect.poll(() => d.patches[0]?.body["due_time"]).toBeNull();
  await timeBtn(page, "時刻を決める").click();
  await reasonBox(page).fill("いらない");
  await popup(page).getByRole("button", { name: "期限をなくす", exact: true }).click();
  await expect.poll(() => d.patches.length).toBe(2);
  await expect.poll(() => d.patches[1]?.body).toEqual({ due_on: null, due_reason: "いらない", expected_due_on: AHEAD });
});

test("K1966-UI-003 見るだけの人は字「18:00」だけで押せない・期限が無ければ時刻の入口は無い", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockDue(page, { due: AHEAD, time: "18:00", canDue: false });
  await openDetail(page);
  await expect(dueValue(page)).toContainText("18:00");
  await expect(dueValue(page).getByRole("button")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockDue(page, { due: null, time: null });
  await openDetail(page);
  await expect(timeBtn(page, "時刻を決める")).toHaveCount(0);
});

test("K1966-UI-004 一覧の期限のセル：時刻があれば「11/09 18:00」・無ければ日だけ", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockMine(page, {
    rows: () => [
      item(1, { due_on: "2026-11-09", due_time: "18:00" }),
      item(2, { due_on: "2026-11-10", due_time: null }),
    ],
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(2);
  const rowOf = (n: string) => table(page).locator("tbody tr[data-ticket]", { hasText: n });
  await expect(rowOf("EG-101")).toContainText("11/09 18:00");
  await expect(rowOf("EG-102")).toContainText("11/10");
  await expect(rowOf("EG-102")).not.toContainText(":");
});

test("K1966-MK-001 下絵 v107-due-time：時刻を書き直せる・口は呼ばない", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto("/dev/mock/v107-gray/v107-due-time");
  await expect(page.locator('[data-mock="v107-due-time"]')).toBeVisible();
  await timeBox(page).fill("09:30");
  await expect(timeBox(page)).toHaveValue("09:30");
  expect(calls).toEqual([]);
});
