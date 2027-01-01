// K-2073「チケットの地図」の下絵の試験（実 Chrome）。/dev/mock/v2073-map の状態が開き、押す・絞る・つなぐ・キーで移るが動く事を見る（本番の画面にはつながない）。
//   行 ID（K2073-UI-…）は 11_tickets/K-2073.md の表に 1 対 1 で結ぶ
import { expect, test, type Page } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";

test.use({ timezoneId: "Asia/Tokyo" });

const open = async (page: Page, id: string): Promise<string[]> => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`/dev/mock/v2073-map/${id}`);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await hydrated(page);
  return calls;
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const searchBox = (page: Page) => page.getByRole("searchbox", { name: "番号か題名で探す" });
const side = (page: Page) => page.getByRole("complementary", { name: "選んだチケット", exact: true });
const box = (page: Page, number: string) => page.locator(`[data-map-id="${number}"]`);
const boxes = (page: Page) => page.locator("[data-map-id]");
const row = (page: Page, number: string) => page.locator(`[data-map-row="${number}"]`);
const rows = (page: Page) => page.locator("[data-map-row]");
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K2073-UI-001 箱を押すと、横の面に「次にやる事」「待っている物」「終わると動く物」が出る。口は呼ばない", async ({
  page,
}) => {
  const calls = await open(page, "map-sample");
  await searchBox(page).fill("YS-32");
  await expect(page.getByText("1 件（Enter で次へ）", { exact: true })).toBeVisible();
  await searchBox(page).press("Enter");
  await expect(side(page).getByRole("heading", { name: "予約を受け付ける", exact: true })).toBeVisible();
  await side(page).getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(side(page)).toHaveCount(0);
  await box(page, "YS-32").click();
  await expect(side(page).getByRole("heading", { name: "次にやる事" })).toBeVisible();
  await expect(side(page).getByText(/先に YS-13「.*」を終わらせます/)).toBeVisible();
  await expect(side(page).getByRole("heading", { name: /待っている物\s*2 件/ })).toBeVisible();
  await expect(side(page).getByRole("heading", { name: /終わると動く物\s*4 件/ })).toBeVisible();
  await expect(side(page).getByRole("button", { name: "チケットを開く", exact: true })).toBeVisible();
  expect(calls).toEqual([]);
});

test("K2073-UI-002 絞る・探す・終わった物を隠すで、出る件数が替わる", async ({ page }) => {
  await open(page, "map-sample");
  await button(page, "一覧").click();
  await expect(rows(page)).toHaveCount(31);
  await button(page, "始められる 3").click();
  await expect(rows(page)).toHaveCount(3);
  await button(page, "始められる 3").click();
  await page.getByRole("checkbox", { name: "終わった物も出す" }).click();
  await expect(rows(page)).toHaveCount(27);
  await searchBox(page).fill("写真");
  await expect(rows(page)).toHaveCount(2);
  await searchBox(page).fill("無い題名");
  await expect(page.getByText("合うチケットがありません", { exact: true })).toBeVisible();
  await button(page, "絞り込みを外す").click();
  await expect(rows(page)).toHaveCount(31);
});

test("K2073-UI-003 「あとに続く物をつなぐ」で線が増え、つないだ先が「待っている」に替わる。輪になる線は断る", async ({
  page,
}) => {
  const calls = await open(page, "map-sample");
  await button(page, "一覧").click();
  await expect(row(page, "YS-24")).toContainText("始められる");
  await row(page, "YS-25").click();
  await button(page, "あとに続く物をつなぐ").click();
  await row(page, "YS-24").click();
  await expect(page.getByText(/つながり 27 本/)).toBeVisible();
  await expect(row(page, "YS-24")).toContainText("待っている");
  await row(page, "YS-24").click();
  await button(page, "あとに続く物をつなぐ").click();
  await row(page, "YS-25").click();
  await expect(page.getByText("先と後がひと回りしてしまうので、つなげません")).toBeVisible();
  await expect(page.getByText(/つながり 27 本/)).toBeVisible();
  await button(page, "YS-25 とのつながりを外す").click();
  await expect(row(page, "YS-24")).toContainText("始められる");
  expect(calls).toEqual([]);
});

test("K2073-UI-004 矢印のキーで箱を移り、Enter で開き、Esc で閉じる", async ({ page }) => {
  await open(page, "map-sample");
  const start = page.locator('[data-map-id][tabindex="0"]');
  await expect(start).toHaveCount(1);
  const from = await start.getAttribute("data-map-id");
  await start.focus();
  await page.keyboard.press("ArrowDown");
  const at = page.locator("[data-map-id]:focus");
  await expect(at).toHaveCount(1);
  expect(await at.getAttribute("data-map-id")).not.toBe(from);
  await page.keyboard.press("Enter");
  await expect(side(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(side(page)).toHaveCount(0);
});

test("K2073-UI-005 300 件：見えている所の箱だけを描く", async ({ page }) => {
  await open(page, "map-many");
  await expect(page.getByText(/チケット 300 件/).last()).toBeVisible();
  await expect(boxes(page).first()).toBeVisible();
  const drawn = await boxes(page).count();
  expect(drawn).toBeGreaterThan(5);
  expect(drawn).toBeLessThan(200);
});

test("K2073-UI-006 幅 375：一覧の形で出て、押した行の下に中身が開き、横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "map-sample");
  await expect(row(page, "YS-32")).toBeVisible();
  await row(page, "YS-32").click();
  await expect(side(page).getByRole("heading", { name: "次にやる事" })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("K2073-UI-007 つながりが 0 本・チケットが 0 件の時に、その知らせが出る", async ({ page }) => {
  await open(page, "map-no-links");
  await expect(page.getByText("つながりがまだありません", { exact: true })).toBeVisible();
  await open(page, "map-empty");
  await expect(page.getByText("チケットがまだありません", { exact: true })).toBeVisible();
});

test("K2073-UI-008 開いた時は 100%。どの大きさでも箱の字は実寸 11px 以上で、印の絵と字が重ならない", async ({
  page,
}) => {
  await open(page, "map-sample");
  const sizes = page.getByRole("group", { name: "地図の大きさ" });
  await expect(sizes.getByText("100%", { exact: true })).toBeVisible();
  await expect(boxes(page).first()).toBeVisible();
  const look = () =>
    page.locator(".k-f7-map-svg").evaluate((svg) => {
      const words = [...svg.querySelectorAll("text")];
      const small = words
        .filter((t) => parseFloat(getComputedStyle(t).fontSize) * (t.getScreenCTM()?.a ?? 0) < 10.9)
        .map((t) => t.textContent);
      const touching = [...svg.querySelectorAll("[data-map-id]")].flatMap((g) =>
        [...g.querySelectorAll("svg")].flatMap((icon) => {
          const a = icon.getBoundingClientRect();
          return [...g.querySelectorAll("text")]
            .filter((t) => {
              const b = t.getBoundingClientRect();
              return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
            })
            .map((t) => `${g.getAttribute("data-map-id")} ${t.textContent}`);
        }),
      );
      return { small, touching };
    });
  const clean = { small: [], touching: [] };
  expect(await look()).toEqual(clean);
  for (const percent of ["80%", "64%", "51%", "41%", "33%"]) {
    await button(page, "小さくする").click();
    await expect(sizes.getByText(percent, { exact: true })).toBeVisible();
    expect(await look(), percent).toEqual(clean);
  }
  await button(page, "全体を見る").click();
  expect(await look(), "全体").toEqual(clean);
});
