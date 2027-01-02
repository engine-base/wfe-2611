// K-2073「チケットの地図」の下絵の試験（実 Chrome）。/dev/mock/v2073-map の状態が開き、押す・絞る・つなぐ・キーで移るが動く事を見る（本番の画面にはつながない）。
//   行 ID（K2073-UI-…）は 11_tickets/K-2073.md の表に 1 対 1 で結ぶ
import { expect, test, type Page } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";

test.use({ timezoneId: "Asia/Tokyo" });

const open = async (page: Page, id: string, query = ""): Promise<string[]> => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`/dev/mock/v2073-map/${id}${query}`);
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
const canvas = (page: Page) => page.getByRole("region", { name: "チケットの地図", exact: true });
/** 「動線」の行の番号を、上から */
const pathNumbers = (page: Page) =>
  side(page)
    .locator(".k-f7-map-path-item")
    .evaluateAll((all) => all.map((x) => x.firstElementChild?.textContent ?? ""));
/** 地図に出ている箱のうち、見える所（大きさのボタンの上まで）からはみ出した物 */
const hidden = (page: Page) =>
  canvas(page).evaluate((region) => {
    const r = region.getBoundingClientRect();
    return [...region.querySelectorAll("[data-map-id]")]
      .filter((g) => {
        const b = (g.querySelector(".k-f7-map-face") ?? g).getBoundingClientRect();
        return b.left < r.left || b.right > r.right || b.top < r.top || b.bottom > r.bottom;
      })
      .map((g) => g.getAttribute("data-map-id"));
  });
const YS32 = ["YS-61", "YS-11", "YS-12", "YS-13", "YS-31", "YS-32", "YS-23", "YS-33", "YS-34", "YS-37", "YS-38"];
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

test("K2073-UI-003 自動の矢印が違う時に、足す・外す・合っているにできて、印が替わる。輪になる矢印は断る", async ({
  page,
}) => {
  const calls = await open(page, "map-sample");
  await button(page, "一覧").click();
  await expect(row(page, "YS-24")).toContainText("始められる");
  await row(page, "YS-25").click();
  await button(page, "あとに続く矢印を足す").click();
  await row(page, "YS-24").click();
  await expect(page.getByText(/矢印 28 本/)).toBeVisible();
  await expect(page.getByText("人が決めた 1 本", { exact: true })).toBeVisible();
  await expect(row(page, "YS-24")).toContainText("待っている");
  await row(page, "YS-24").click();
  await button(page, "あとに続く矢印を足す").click();
  await row(page, "YS-25").click();
  await expect(page.getByText(/先と後がひと回りしてしまうので、この矢印は付けられません/)).toBeVisible();
  await expect(page.getByText(/矢印 28 本/)).toBeVisible();
  await button(page, "YS-25 との矢印を外す").click();
  await expect(row(page, "YS-24")).toContainText("始められる");

  await expect(row(page, "YS-60")).toContainText("始められる");
  await row(page, "YS-60").click();
  await expect(side(page).getByText(/本文からは YS-53 が先と読めます/)).toBeVisible();
  await button(page, "YS-53 との矢印は合っている").click();
  await expect(row(page, "YS-60")).toContainText("待っている");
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

test("K2073-UI-007 矢印が 0 本・チケットが 0 件の時に、その知らせが出る", async ({ page }) => {
  await open(page, "map-no-links");
  await expect(page.getByText("順番が書かれた本文がまだありません", { exact: true })).toBeVisible();
  await open(page, "map-empty");
  await expect(page.getByText("チケットがまだありません", { exact: true })).toBeVisible();
});

test("K2073-UI-008 開いた時は 100%。どの大きさでも箱の字は実寸 11px 以上で、番号と題名が残り、印の絵と字が重ならない", async ({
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
      const untitled = [...svg.querySelectorAll("[data-map-id]")]
        .filter((g) => !g.querySelector(".k-f7-map-title") || !g.textContent?.includes("YS-"))
        .map((g) => g.getAttribute("data-map-id"));
      return { small, touching, untitled };
    });
  const clean = { small: [], touching: [], untitled: [] };
  expect(await look()).toEqual(clean);
  for (const percent of ["80%", "64%", "51%", "41%", "36%"]) {
    await button(page, "小さくする").click();
    await expect(sizes.getByText(percent, { exact: true })).toBeVisible();
    expect(await look(), percent).toEqual(clean);
  }
  await button(page, "全体を見る").click();
  expect(await look(), "全体").toEqual(clean);
});

test("K2073-UI-009 ホバー・マウスで押した後・キーの焦点とも、縁は箱の面の 1 枚だけで、面の外に出ない", async ({
  page,
}) => {
  await open(page, "map-sample");
  /** 箱の縁：ブラウザの輪・見える太さ（外の半分は切れる）・面より外へ出る物 */
  const edge = (number: string) =>
    box(page, number).evaluate((g) => {
      const face = g.querySelector(".k-f7-map-face");
      const style = face ? getComputedStyle(face) : null;
      return {
        rings: [g, ...g.querySelectorAll("*")].filter((x) => getComputedStyle(x).outlineStyle !== "none").length,
        wide: parseFloat(style?.strokeWidth ?? "0") / 2,
        cut: (style?.clipPath ?? "none") !== "none",
      };
    });
  await expect.poll(() => edge("YS-26")).toEqual({ rings: 0, wide: 1, cut: true });
  await box(page, "YS-26").hover();
  await expect.poll(() => edge("YS-26")).toEqual({ rings: 0, wide: 1.5, cut: true });
  await box(page, "YS-26").click();
  await expect(side(page)).toBeVisible();
  await expect(box(page, "YS-26")).toBeFocused();
  await expect.poll(() => edge("YS-26")).toEqual({ rings: 0, wide: 2, cut: true });
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowDown");
  const number = await page.locator("[data-map-id]:focus").getAttribute("data-map-id");
  expect(number).not.toBe("YS-26");
  await expect.poll(() => edge(number ?? "")).toEqual({ rings: 0, wide: 2, cut: true });
});

test("K2073-UI-010 「動線」に前から後ろまでが段の順に出て、押すと移る。「動線だけ見る」でその箱だけが全部見え、戻せる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const calls = await open(page, "map-sample", "?pick=YS-32");
  await expect(side(page).getByRole("heading", { name: "動線 11 件", exact: true })).toBeVisible();
  expect(await pathNumbers(page)).toEqual(YS32);
  await expect(side(page).locator('[aria-current="step"]')).toContainText("YS-32");
  await expect(side(page).locator("li[data-next]")).toContainText("YS-13");

  await button(page, "動線だけ見る").click();
  await expect(page.getByText("YS-32 の動線だけを見ています（11 件）", { exact: true })).toBeVisible();
  await expect(boxes(page)).toHaveCount(11);
  await expect.poll(() => hidden(page)).toEqual([]);
  await expect(canvas(page).locator("[data-map-id]:has(.k-f7-map-title)")).toHaveCount(11);
  await box(page, "YS-37").click();
  await expect(side(page).getByRole("heading", { name: "カードで払えるようにする", exact: true })).toBeVisible();
  await expect(page.getByText("YS-32 の動線だけを見ています（11 件）", { exact: true })).toBeVisible();
  await expect(boxes(page)).toHaveCount(11);
  await page.keyboard.press("Escape");
  await expect(page.getByText(/の動線だけを見ています/)).toHaveCount(0);
  await expect(side(page)).toBeVisible();

  await button(page, "動線だけ見る").click();
  await expect(page.getByText(/^YS-37 の動線だけを見ています/)).toBeVisible();
  await button(page, "全部に戻す").click();
  await expect(page.getByText(/の動線だけを見ています/)).toHaveCount(0);

  await side(page).locator("button.k-f7-map-path-item", { hasText: "YS-61" }).click();
  await expect(side(page).getByRole("heading", { name: "ほかの予約サイトを調べる", exact: true })).toBeVisible();
  expect(calls).toEqual([]);
});

test("K2073-UI-010 終わった物を隠していても、動線の終わったチケットへ移れる", async ({ page }) => {
  await open(page, "map-sample", "?pick=YS-32");
  await page.getByRole("checkbox", { name: "終わった物も出す" }).click();
  await side(page).locator("button.k-f7-map-path-item", { hasText: "YS-12" }).click();
  await expect(side(page).getByRole("heading", { name: "必要な画面を書き出す", exact: true })).toBeVisible();
});

test("K2073-UI-011 前後の無いチケットは、本文に順番が見つかっていない事と、矢印を足す道を出す。動線だけ見るは出さず、ほかの箱を薄くしない", async ({
  page,
}) => {
  await open(page, "map-no-links", "?pick=YS-26");
  await expect(side(page).getByText(/本文に前後の順番が見つかっていません/)).toBeVisible();
  await expect(button(page, "動線だけ見る")).toHaveCount(0);
  await expect(page.locator('[data-tone="far"]')).toHaveCount(0);
  await button(page, "あとに続く矢印を足す").click();
  await expect(page.getByText(/「お店の写真をもらう」が終わったら始めるチケットを選んでください/)).toBeVisible();
});

test("K2073-UI-012 ?pick= で選んだ形、&path=1 で動線だけの形で開く。幅 375 の動線は一覧で段の順に出る", async ({
  page,
}) => {
  await open(page, "map-sample", "?pick=YS-26");
  await expect(side(page).getByRole("heading", { name: "お店の写真をもらう", exact: true })).toBeVisible();
  await expect(page.getByText(/の動線だけを見ています/)).toHaveCount(0);
  await open(page, "map-sample", "?pick=YS-26&path=1");
  await expect(page.getByText("YS-26 の動線だけを見ています（2 件）", { exact: true })).toBeVisible();
  await expect(boxes(page)).toHaveCount(2);

  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "map-sample", "?pick=YS-32&path=1");
  await expect(rows(page)).toHaveCount(11);
  expect(await rows(page).evaluateAll((all) => all.map((x) => x.getAttribute("data-map-row")))).toEqual(YS32);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await button(page, "全部に戻す").click();
  await expect(rows(page)).toHaveCount(31);
});

test("K2073-UI-013 矢印を押すと、元になった本文の一文が出る。推測は点線で、訳と「合っている」が付く", async ({
  page,
}) => {
  const calls = await open(page, "map-sample");
  const line = (id: string) => page.locator(`[data-map-edge="${id}"]`);
  const panel = page.getByRole("region", { name: "矢印の根拠", exact: true });
  await expect(line("l-26-27")).not.toHaveAttribute("stroke-dasharray");
  const at = await page.locator('[data-map-edge-hit="l-26-27"]').evaluate((path: SVGPathElement) => {
    const m = path.getScreenCTM();
    const p = path.getPointAtLength(40);
    return m ? { x: p.x * m.a + m.e, y: p.y * m.d + m.f } : { x: 0, y: 0 };
  });
  await page.mouse.click(at.x, at.y);
  await expect(panel).toContainText("本文に書いてある");
  await expect(panel).toContainText("「YS-26 で写真が届いてから。」");
  await expect(panel).toContainText("YS-27 の本文");
  await expect(panel.getByRole("button", { name: "合っている", exact: true })).toHaveCount(0);

  await open(page, "map-sample", "?pick=YS-60&path=1");
  await expect(line("l-53-60")).toHaveAttribute("stroke-dasharray", /\d/);
  await page.locator('[data-map-edge-hit="l-53-60"]').dispatchEvent("click");
  await expect(panel).toContainText("本文からの推測");
  await expect(panel).toContainText("公開するのは YS-53");
  await panel.getByRole("button", { name: "合っている", exact: true }).click();
  await expect(line("l-53-60")).not.toHaveAttribute("stroke-dasharray");
  await expect(panel).toContainText("人が決めた");
  await panel.getByRole("button", { name: "違うので外す", exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect(calls).toEqual([]);
});
