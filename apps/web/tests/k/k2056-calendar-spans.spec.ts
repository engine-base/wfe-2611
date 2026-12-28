// K-2056「カレンダーの帯と週・ガントのまとめ方」のうち、カレンダーの画面の試験（実ブラウザ・口は網の手前で差し替え）。
//   行 ID（K2056-UI-001〜008）は 11_tickets/K-2056.md の表の行と 1 対 1。
//   口の作り物は、本物の口（apps/api/src/features/F4/ticket-list/spans.ts）と同じ形で答える：span_days_from は掛かる行と日ごとの件数、span_from・span_to は掛かる行。
//   時計は 2026-11-02（月）10:00 日本時間に固定。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { overflowX } from "./kit";
import { gate, item, ok, open } from "./list-mock";
import { SALES, mockMine, type Reply } from "./f7-list-mock";
import { kPick } from "../_lib/kselect";

test.use({ timezoneId: "Asia/Tokyo" });

const BASE = `/tickets?view=calendar&scope=${SALES}`;
type Row = Omit<ReturnType<typeof item>, "due_on"> & {
  due_on: string | null;
  start_on: string | null;
  due_time?: string | null;
};
const t = (i: number, start: string | null, due: string | null, o: Record<string, unknown> = {}): Row => ({
  ...item(i, { number: `EG-${i}`, title: `チケット ${i}`, ...o }),
  start_on: start,
  due_on: due,
});
const ROWS: Row[] = [
  t(201, "2026-10-28", "2026-11-03"), // 前の月から続く
  t(202, "2026-11-05", "2026-11-10"), // 週をまたぐ
  t(203, null, "2026-11-05", { due_time: "18:00" }), // 開始日なし・時刻つき
  t(204, "2026-11-05", "2026-11-06"),
  t(205, "2026-11-05", "2026-11-05"),
  t(206, "2026-11-28", "2026-12-15"), // 次の月へ続く
];

const startOf = (r: Row): string => r.start_on ?? r.due_on ?? "";
const covers = (r: Row, from: string, to: string): boolean => r.due_on !== null && startOf(r) <= to && r.due_on >= from;
const addDay = (ymd: string, n: number): string =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 帯の月の答え（行は全部返す。段に入らない行は画面が同じ決まりで「ほか N 件」に回す） */
function spanDays(rows: readonly Row[], from: string): Reply {
  const days = Array.from({ length: 42 }, (_, i) => addDay(from, i)).flatMap((d) => {
    const count = rows.filter((r) => covers(r, d, d)).length;
    return count > 0 ? [{ due_on: d, count }] : [];
  });
  return ok(
    rows.filter((r) => covers(r, from, addDay(from, 41))),
    { next_cursor: null, days },
  );
}

interface Asked {
  q: URLSearchParams[];
  /** 次の答えを待たせる */
  hold: (() => Promise<void>) | null;
}
async function setup(page: Page, rows: readonly Row[] = ROWS): Promise<Asked> {
  const asked: Asked = { q: [], hold: null };
  await mockMine(page, {
    reply: async (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      asked.q.push(q);
      await asked.hold?.();
      const first = q.get("span_days_from");
      if (first) return spanDays(rows, first);
      const [from, to] = [q.get("span_from"), q.get("span_to")];
      if (from && to)
        return ok(
          rows.filter((r) => covers(r, from, to)),
          { next_cursor: null },
        );
      const [a, b] = [q.get("due_from") ?? "", q.get("due_to") ?? "9999"];
      return ok(
        rows.filter((r) => r.due_on !== null && r.due_on >= a && r.due_on <= b),
        { next_cursor: null },
      );
    },
  });
  await page.clock.setFixedTime(new Date("2026-11-02T10:00:00+09:00"));
  return asked;
}
const table = (p: Page, name: string) => p.getByRole("table", { name, exact: true });
const cell = (p: Page, label: string): Locator =>
  p.getByRole("button", { name: `${label}を開く`, exact: true, includeHidden: true }).locator("xpath=ancestor::td");
const unit = (p: Page, name: "月" | "週") =>
  p.getByRole("group", { name: "月か週か", exact: true }).getByRole("button", { name, exact: true });
const basis = (p: Page) => p.getByRole("combobox", { name: "並べる日付", exact: true });
const field = (p: Page, name: string) => new URL(p.url()).searchParams.get(name);
const wide = async (l: Locator) => (await l.boundingBox())!.width;
const rightOf = (l: Locator) => l.evaluate((e) => e.getBoundingClientRect().right);

test("K2056-UI-001 並べる日付「開始日〜期限」：1 枚が開始日から期限までの 1 本の帯になる。前の月から続く物は格子の最初の日から・週をまたぐ物は次の週の頭から続く。段に入らない物は「ほか N 件」", async ({
  page,
}) => {
  await setup(page);
  await open(page, BASE);
  await expect(table(page, "2026年 11月")).toBeVisible();
  await kPick(page, basis(page), "開始日〜期限");
  await expect(table(page, "2026年 11月")).toHaveAttribute("data-basis", "range");
  const from = cell(page, "11月1日（日）").getByRole("listitem");
  await expect(from).toHaveCount(1);
  await expect(from).toHaveAttribute("data-days", "3");
  await expect(from).toHaveAttribute("data-from-before", "true");
  const day = cell(page, "11月5日（木）");
  await expect(day.locator('li[data-days="3"]')).toContainText("EG-202");
  await expect(day.locator('li[data-days="3"]')).toHaveAttribute("data-to-after", "true");
  await expect(cell(page, "11月8日（日）").locator('li[data-days="3"]')).toContainText("EG-202");
  // 帯は 3 日ぶんのセルに伸びる
  const bar = day.locator('li[data-days="3"]');
  await expect.poll(async () => (await wide(bar)) / (await wide(day))).toBeGreaterThan(2.5);
  // 11/5 は 4 件（段に 2 本・ほか 2 件）
  await expect(day.getByRole("button", { name: /ほか 2 件/ })).toBeVisible();
  await expect(cell(page, "11月28日（土）").getByRole("link", { name: /EG-206/ })).toHaveCount(1);
});

test("K2056-UI-002 帯の「ほか N 件」・日を押すと、その日に掛かる物の全部が日の小窓に出る（期限が別の日の物も）", async ({
  page,
}) => {
  const asked = await setup(page);
  await open(page, `${BASE}&cal_by=span`);
  await cell(page, "11月5日（木）")
    .getByRole("button", { name: /ほか 2 件/ })
    .click();
  const d = page.getByRole("dialog", { name: "11/5（木）", exact: true });
  for (const n of [202, 203, 204, 205]) await expect(d.getByText(`EG-${n}`).first()).toBeVisible();
  expect(asked.q.some((q) => q.get("span_from") === "2026-11-05" && q.get("span_to") === "2026-11-05")).toBe(true);
});

test("K2056-UI-003 「週」：今週の 7 日だけを、省かずに出す（4 件の日も 4 件・「ほか N 件」は無い）。期限の時刻は頭に付く。前の週・次の週・今日で動き、題が替わる", async ({
  page,
}) => {
  await setup(page, [...ROWS, t(207, null, "2026-11-05"), t(208, null, "2026-11-05")]);
  await open(page, BASE);
  await unit(page, "週").click();
  await expect(unit(page, "週")).toHaveAttribute("aria-pressed", "true");
  const week = table(page, "2026年 11/1 〜 11/7");
  await expect(week.locator("tbody td")).toHaveCount(7);
  const day = cell(page, "11月5日（木）");
  await expect(day.getByRole("link")).toHaveCount(4);
  await expect(day.getByRole("link", { name: /18:00 EG-203/ })).toBeVisible();
  await expect(week.getByRole("button", { name: /ほか/ })).toHaveCount(0);
  await page.getByRole("button", { name: "次の週", exact: true }).click();
  await expect(table(page, "2026年 11/8 〜 11/14").getByRole("link", { name: /EG-202/ })).toHaveCount(1);
  await page.getByRole("button", { name: "前の週", exact: true }).click();
  await page.getByRole("button", { name: "前の週", exact: true }).click();
  await expect(table(page, "2026年 10/25 〜 10/31")).toBeVisible();
  await page.getByRole("button", { name: "今日", exact: true }).click();
  await expect(table(page, "2026年 11/1 〜 11/7")).toBeVisible();
});

test("K2056-UI-004 選びは URL に残る：週・開始日〜期限・次の週を選んで読み直しても同じ所が出る。既定に戻すと欄が消える。ほかの欄（view・scope）は残る", async ({
  page,
}) => {
  await setup(page);
  await open(page, BASE);
  await expect(table(page, "2026年 11月")).toBeVisible();
  expect(field(page, "cal_by")).toBeNull();
  await unit(page, "週").click();
  await kPick(page, basis(page), "開始日〜期限");
  await page.getByRole("button", { name: "次の週", exact: true }).click();
  const next = table(page, "2026年 11/8 〜 11/14");
  await expect(next.getByRole("link", { name: /EG-202/ })).toHaveCount(1);
  expect([field(page, "cal_by"), field(page, "cal_unit"), field(page, "cal_at")]).toEqual([
    "span",
    "week",
    "2026-11-08",
  ]);
  await page.reload();
  await expect(next.getByRole("link", { name: /EG-202/ })).toHaveCount(1);
  await expect(unit(page, "週")).toHaveAttribute("aria-pressed", "true");
  await expect(basis(page)).toContainText("開始日〜期限");
  await page.getByRole("button", { name: "今日", exact: true }).click();
  await unit(page, "月").click();
  await kPick(page, basis(page), "期限");
  await expect.poll(() => ["cal_by", "cal_unit", "cal_at"].map((k) => field(page, k))).toEqual([null, null, null]);
  expect([field(page, "view"), field(page, "scope")]).toEqual(["calendar", SALES]);
});

test("K2056-UI-005 並べる日付を替えて待つ間：前の格子を前の形のまま薄く残し（data-stale）、道具は押せるまま。答えが届いたら帯の形になる", async ({
  page,
}) => {
  const asked = await setup(page);
  await open(page, BASE);
  // 待つ間の格子は押せない（inert）＝役では引けないことがあるので、組で引く
  const month = page.locator("table.k-f7-calendar-table");
  await expect(cell(page, "11月5日（木）").getByRole("link")).toHaveCount(2);
  const g = gate();
  asked.hold = () => g.wait;
  await kPick(page, basis(page), "開始日〜期限");
  await expect(page.locator(".k-f7-calendar-scroll")).toHaveAttribute("data-stale", "");
  await expect(month).not.toHaveAttribute("data-basis", "range");
  await expect(cell(page, "11月5日（木）").locator("a.k-f7-calendar-item")).toHaveCount(2);
  await expect(unit(page, "週")).toBeEnabled();
  g.open();
  asked.hold = null;
  await expect(month).toHaveAttribute("data-basis", "range");
  await expect(page.locator(".k-f7-calendar-scroll")).not.toHaveAttribute("data-stale", "");
});

test("K2056-UI-006 0 件：週・開始日〜期限を選んだ URL で開いても、格子と道具を出したまま（選びを戻せる）", async ({
  page,
}) => {
  await setup(page, []);
  await open(page, `${BASE}&cal_by=span&cal_unit=week`);
  await expect(table(page, "2026年 11/1 〜 11/7")).toBeVisible();
  await expect(page.getByText("カレンダーに出すチケットがありません", { exact: true })).toHaveCount(0);
  await expect(unit(page, "月")).toBeEnabled();
});

test("K2056-UI-007 週の読みが終わらないほど多い時は、続きを「もっと見る」で足す", async ({ page }) => {
  await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      const n = Number(q.get("cursor") ?? "0");
      return ok([t(300 + n, null, "2026-11-04")], { next_cursor: n < 6 ? String(n + 1) : null });
    },
  });
  await page.clock.setFixedTime(new Date("2026-11-02T10:00:00+09:00"));
  await open(page, `${BASE}&cal_unit=week`);
  const day = cell(page, "11月4日（水）");
  await expect(day.getByRole("link")).toHaveCount(5);
  await page.getByRole("button", { name: "もっと見る", exact: true }).click();
  await expect(day.getByRole("link")).toHaveCount(7);
  await expect(page.getByRole("button", { name: "もっと見る", exact: true })).toHaveCount(0);
});

for (const width of [320, 375, 430]) {
  test(`K2056-UI-008 幅 ${width}：月の帯・週・週の帯のどれも横にはみ出さない。週の帯は日を縦に並べ、掛かる日のそれぞれに出す`, async ({
    page,
  }) => {
    await setup(
      page,
      ROWS.map((r) => (r.number === "EG-201" ? { ...r, title: `${r.title} ${"長い題名".repeat(12)}` } : r)),
    );
    await open(page, `${BASE}&cal_by=span`, width);
    await expect(table(page, "2026年 11月")).toBeVisible();
    await expect.poll(() => overflowX(page)).toBeLessThanOrEqual(0);
    await unit(page, "週").click();
    await expect(table(page, "2026年 11/1 〜 11/7")).toBeVisible();
    for (const label of ["11月1日（日）", "11月2日（月）", "11月3日（火）"])
      await expect(cell(page, label).getByText("EG-201 チケット 201"), label).toBeVisible();
    await expect(cell(page, "11月4日（水）").getByRole("link")).toHaveCount(0);
    // 長い題名は枠の中で切る（右へ押し出さない）
    const sunday = cell(page, "11月1日（日）");
    await expect
      .poll(async () => (await rightOf(sunday.getByRole("link"))) - (await rightOf(sunday)))
      .toBeLessThanOrEqual(0);
    await expect.poll(() => overflowX(page)).toBeLessThanOrEqual(0);
    await kPick(page, basis(page), "期限");
    await expect(cell(page, "11月3日（火）").getByText("EG-201 チケット 201")).toBeVisible();
    await expect(cell(page, "11月2日（月）").getByRole("link")).toHaveCount(0);
    await expect.poll(() => overflowX(page)).toBeLessThanOrEqual(0);
  });
}
