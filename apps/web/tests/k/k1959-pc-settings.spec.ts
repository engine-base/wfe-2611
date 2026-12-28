// K-1959「80% を超えたら知らせる・いつも使う PC」の画面の試験（実 Chrome・行 ID は 11_tickets/K-1959.md の表と 1 対 1）。
//   口は網の手前で差し替える（土台は k1512-connect-pc-kit.ts。/me/usage の読み書きだけをこの試験が足す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { BODY, D1, D2, MAC, MINI, WAIT, mac, mini, mockApi, msg, open, row, type Dev } from "./k1512-connect-pc-kit";

const EMPTY = { percent: null, resets_at: null, observed_at: null };
type Patch = { notify_at_percent?: number | null; primary_device_id?: string | null };
/** /me/usage の作り物。書かれた値を持ち、fail があれば書く口だけその答えを返す */
async function usageApi(page: Page, at: number | null, onPatch?: (b: Patch) => void) {
  const m = { at, patches: [] as Patch[], fail: null as { status: number; code: string } | null };
  await page.route(/\/api\/v1\/me\/usage$/, async (route) => {
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (route.request().method() === "PATCH") {
      const b = route.request().postDataJSON() as Patch;
      m.patches.push(b);
      if (m.fail) return json(m.fail.status, { error: "unavailable", code: m.fail.code });
      if (b.notify_at_percent !== undefined) m.at = b.notify_at_percent;
      onPatch?.(b);
      return json(200, { data: { notify_at_percent: m.at, primary_device_id: b.primary_device_id ?? null } });
    }
    return json(200, {
      data: {
        five_hour: EMPTY,
        week: EMPTY,
        month: EMPTY,
        by_workspace: [],
        notify_at_percent: m.at,
        on_exhausted: "wait",
      },
    });
  });
  return m;
}
const withAlways = (d: Dev, always_use: boolean): Dev => ({ ...d, always_use });
const limits = (page: Page) => page.locator(`${BODY} .k-pc-card`, { hasText: "超えそうなとき" });
const sw = (page: Page) => limits(page).getByRole("switch");
const rate = (page: Page) => limits(page).getByRole("combobox", { name: "知らせる割合" });
const more = (page: Page, name: string) => row(page, name).getByRole("button", { name: /^…/ });
const pillOf = (page: Page, name: string) => row(page, name).locator("[data-always-use]");

test("K1959-UI-001 知らせる割合：80% で入った形。切ると null を 1 回送って「切」・割合の欄が消える。もう一度入れると 80", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  const m = await usageApi(page, 80);
  await open(page);
  await expect(sw(page)).toHaveAttribute("aria-checked", "true", WAIT);
  await expect(limits(page)).toContainText("80% を超えたら知らせる");
  await sw(page).click();
  await expect(sw(page)).toHaveAttribute("aria-checked", "false");
  await expect(rate(page)).toHaveCount(0);
  await sw(page).click();
  await expect(sw(page)).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => m.patches).toEqual([{ notify_at_percent: null }, { notify_at_percent: 80 }]);
});

test("K1959-UI-002 割合を 90% に変える：1 回だけ送り、行の字が「90% を超えたら知らせる」。並びに無い 85% の人でも今の値が出る", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  const m = await usageApi(page, 85);
  await open(page);
  await expect(rate(page)).toContainText("85%", WAIT);
  await rate(page).click();
  await page.getByRole("option", { name: "90%" }).click();
  await expect(limits(page)).toContainText("90% を超えたら知らせる");
  await expect.poll(() => m.patches).toEqual([{ notify_at_percent: 90 }]);
});

test("K1959-UI-003 書けなかった（503・E-PAGE-003）：今の値のまま、正本の文を行の下に出す。もう一度押せる", async ({
  page,
}) => {
  await mockApi(page, [mac()]);
  const m = await usageApi(page, 80);
  m.fail = { status: 503, code: "E-PAGE-003" };
  await open(page);
  await expect(sw(page)).toHaveAttribute("aria-checked", "true", WAIT);
  await sw(page).click();
  await expect(limits(page).getByRole("alert")).toHaveText(msg("E-PAGE-003"));
  await expect(sw(page)).toHaveAttribute("aria-checked", "true");
  m.fail = null;
  await sw(page).click();
  await expect(sw(page)).toHaveAttribute("aria-checked", "false");
  await expect(limits(page).getByRole("alert")).toHaveCount(0);
});

test("K1959-UI-004 いつも使う PC を選ぶ：2 台で札は 1 つ。「…」から選ぶと PC の id を送り、札が移り、上に知らせ。選んだ PC の「…」は「いつも使う PC から外す」", async ({
  page,
}) => {
  const api = await mockApi(page, [withAlways(mac(), true), withAlways(mini(), false)]);
  const m = await usageApi(page, 80, (b) => {
    if (b.primary_device_id !== undefined)
      api.devices = api.devices.map((d) => withAlways(d, d.id === b.primary_device_id));
  });
  await open(page);
  await expect(pillOf(page, MAC)).toHaveText("いつも使う", WAIT);
  await expect(pillOf(page, MINI)).toHaveCount(0);
  await more(page, MINI).click();
  await page.getByRole("menuitem", { name: "いつも使う PC にする" }).click();
  await expect(pillOf(page, MINI)).toHaveText("いつも使う");
  await expect(pillOf(page, MAC)).toHaveCount(0);
  await expect(page.getByText(`「${MINI}」をいつも使う PC にしました。次の仕事から使います`)).toBeVisible();
  await more(page, MINI).click();
  await page.getByRole("menuitem", { name: "いつも使う PC から外す" }).click();
  await expect(pillOf(page, MINI)).toHaveCount(0);
  await expect.poll(() => m.patches).toEqual([{ primary_device_id: D2 }, { primary_device_id: null }]);
  expect(D1).not.toBe(D2);
});

test("K1959-UI-005 1 台だけ：札は出て、「…」に選ぶ一手は無い（選ぶ物が無い）。前の答え（always_use が無い）では札を出さない", async ({
  page,
}) => {
  const api = await mockApi(page, [withAlways(mac(), true)]);
  await usageApi(page, 80);
  await open(page);
  await expect(pillOf(page, MAC)).toHaveText("いつも使う", WAIT);
  await more(page, MAC).click();
  await expect(page.getByRole("menuitem")).toHaveText(["この PC を外す"]);
  api.devices = [mac()];
  await page.reload();
  await expect(row(page)).toBeVisible(WAIT);
  await expect(pillOf(page, MAC)).toHaveCount(0);
});

test("K1959-UI-006 選べなかった（404）：上に正本の文が出て、札は動かない。幅 375 で横にはみ出さない", async ({
  page,
}) => {
  await mockApi(page, [withAlways(mac(), true), withAlways(mini(), false)]);
  const m = await usageApi(page, 80);
  m.fail = { status: 404, code: "NOT_FOUND" };
  await open(page, 375);
  await expect(pillOf(page, MAC)).toHaveText("いつも使う", WAIT);
  await more(page, MINI).click();
  await page.getByRole("menuitem", { name: "いつも使う PC にする" }).click();
  await expect(page.getByText(msg("E-PAGE-001"))).toBeVisible();
  await expect(pillOf(page, MAC)).toHaveText("いつも使う");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test("K1959-MK-001 下絵 v107-pc-settings：札は 1 つ・「…」から選ぶと移る・切り替えが動く。口は呼ばない", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto("/dev/mock/v107-gray/v107-pc-settings");
  const pills = page.locator("[data-always-use]");
  await expect(pills).toHaveCount(1, WAIT);
  await page.getByRole("button", { name: `…（${MINI} の操作）` }).click();
  await page.getByRole("menuitem", { name: "いつも使う PC にする" }).click();
  await expect(page.locator(".k-pc-row", { hasText: MINI }).locator("[data-always-use]")).toHaveCount(1);
  await expect(pills).toHaveCount(1);
  await page.getByRole("switch").click();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  expect(calls).toEqual([]);
});
