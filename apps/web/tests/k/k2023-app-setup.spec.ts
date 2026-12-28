// K-2023「アプリと通知 /settings/app」の画面の試験（実 Chrome・行 ID は 11_tickets/K-2023.md の表と 1 対 1・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-app-setup（features/V2/app-setup/views.tsx）。本物の頁は同じ views に今ある口 listMyDevices の値を渡す。
//   K-2031（2026-12-28 の決め「下絵が正」）で替えた：通知の端末の口（/me/app-devices）を K-2031 が作るので、箱「許可の状態」は本物の頁に出る
//   （この試験の作り物はアプリの端末 0 件を返す＝箱は空の 1 行・帯は出ない）。許可の行・帯・たずねるの行は apps/web/tests/k/k2031-app-setup.spec.ts が持つ
//   （11_tickets/K-2031.md「前からの試験を替えた所」）。
//   ログイン・外枠・役は本物。PC の口（listMyDevices）とこの PC の口（127.0.0.1:38617）だけを網の手前で差し替える。
//   画面に見えた物から裏の終わりを推さない：口が呼ばれた回数を待ってから字を見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, openAt, overflowX } from "./f10-kit";
import { BRIDGE_WIN_UA, CORS, D1, MAC, dev, ping, remember, setUa, type Dev } from "./k1512-connect-pc-kit";

const PATH = "/settings/app";
const WAIT = { timeout: 15_000 };

interface Mock {
  pcs: Dev[];
  pcReads: number;
  /** listMyDevices の答えの番号（200 のほかは E-PAGE-003 の失敗） */
  pcStatus: number;
  /** 通知の端末の道（/me/app-devices…）が呼ばれた回数 */
  appCalls: number;
  /** この PC の Bridge の /ping の答え（null なら動いていない） */
  local: Record<string, unknown> | null;
}
const DOWN = { error: "unavailable", code: "E-PAGE-003", message: "いま調子が悪いようです", action: "" };

async function mock(page: Page, o: Partial<Pick<Mock, "pcs" | "local">> = {}): Promise<Mock> {
  const m: Mock = { pcs: o.pcs ?? [dev(D1, MAC)], pcReads: 0, pcStatus: 200, appCalls: 0, local: o.local ?? null };
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(/127\.0\.0\.1:38618/, (route) => route.abort("connectionrefused"));
  await page.route(/127\.0\.0\.1:38617/, (route: Route, req: Request) => {
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS, body: "" });
    if (!m.local || new URL(req.url()).pathname !== "/ping") return route.abort("connectionrefused");
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: "application/json",
      body: JSON.stringify(m.local),
    });
  });
  await page.route(/\/api\/v1\/bridge\/devices$/, (route: Route, req: Request) => {
    if (req.method() !== "GET") return route.fallback();
    m.pcReads += 1;
    if (m.pcStatus !== 200) return json(route, m.pcStatus, DOWN);
    return json(route, 200, { data: m.pcs, meta: { limit: m.pcs.length } });
  });
  await page.route(/\/api\/v1\/me\/app-devices/, (route: Route, req: Request) => {
    m.appCalls += 1;
    // アプリの端末は 0 件（K-2031 の口の形）。届け（PUT）は送った体をそのまま返す
    if (req.method() === "GET") return json(route, 200, { data: [], meta: { limit: 0 } });
    if (req.method() === "PUT") return json(route, 200, { data: { ...(req.postDataJSON() ?? {}), id: D1 } });
    return json(route, 404, { error: "not_found", code: "NOT_FOUND" });
  });
  return m;
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

const body = (page: Page) => page.locator('section[aria-labelledby="app-setup-title"]');
const box = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const rows = (page: Page, name: string) => box(page, name).locator(".k-set-row");
const row = (page: Page, name: string, text: string) => rows(page, name).filter({ hasText: text });
const openInBridge = (scope: ReturnType<Page["locator"]>) =>
  scope.getByRole("button", { name: "Bridge の窓で開く", exact: true });
async function open(page: Page, width = 1440) {
  await openAt(page, owner.token, PATH, width);
  await expect(body(page)).toBeVisible(WAIT);
  await expect(box(page, "この端末のアプリ")).toBeVisible(WAIT);
}
/** スマホの行：アプリがまだ無い間はいつもこの形（ストアの 2 つは準備中の形） */
async function expectPhoneRow(page: Page) {
  const phone = rows(page, "この端末のアプリ").last();
  await expect(phone.locator(".k-set-name")).toHaveText("スマホ");
  await expect(phone.locator(".k-set-detail")).toHaveText("ストアで「Kaname」を検索して入れる");
  await expect(phone.locator(".k-set-pill")).toHaveText("まだ入れていない");
  for (const name of ["App Store で開く", "Google Play で開く"]) {
    const b = phone.getByRole("button", { name, exact: true });
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(b).toHaveAttribute("title", `${name}（準備中）`);
  }
}
/** アプリの端末が 0 件の時：箱「許可の状態」は空の 1 行・帯と「もう一度たずねる」は出ない（K-2031 で替えた） */
async function expectNoPermissionArea(page: Page) {
  await expect(box(page, "許可の状態").locator(".k-set-row")).toHaveCount(1);
  await expect(body(page).locator(".k-band")).toHaveCount(0);
  await expect(body(page).getByRole("button", { name: "もう一度たずねる", exact: true })).toHaveCount(0);
}

test("K2023-UI-001 いつもの形：PC の行とスマホの行。箱「許可の状態」は空の 1 行・帯は出ない。お知らせ への入口は /notifications。listMyDevices は 1 回", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("アプリと通知");
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
  const pc = rows(page, "この端末のアプリ").nth(0);
  await expect(pc.locator(".k-set-name")).toHaveText(`${MAC} ・ Bridge 1.0.5`);
  await expect(pc.locator(".k-set-pill")).toHaveText("入っている");
  // この PC で Bridge が動いていない（/ping に答えが無い）ので、PC の行に操作は無い
  await expect(pc.getByRole("button")).toHaveCount(0);
  await expect(pc.getByRole("link")).toHaveCount(0);
  await expectPhoneRow(page);
  await expectNoPermissionArea(page);
  await expect(body(page).locator(".k-callout")).toHaveCount(0);
  await expect(box(page, "通知の受け方").getByRole("link", { name: "お知らせ で決める", exact: true })).toHaveAttribute(
    "href",
    "/notifications",
  );
  await expect.poll(() => m.pcReads).toBe(1);
});

test("K2023-UI-002 0 件：PC が無い → 「PC ・ まだ入れていない ・ PC をつなぐ」（/setup/bridge）と「スマホ ・ まだ入れていない」。箱「許可の状態」は空の 1 行・帯は出ない", async ({
  page,
}) => {
  const m = await mock(page, { pcs: [] });
  await open(page);
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
  const pc = rows(page, "この端末のアプリ").nth(0);
  await expect(pc.locator(".k-set-name")).toHaveText("PC");
  await expect(pc.locator(".k-set-detail")).toHaveText("Bridge を入れると、この画面が窓で開く");
  await expect(pc.locator(".k-set-pill")).toHaveText("まだ入れていない");
  await expect(pc.getByRole("link", { name: "PC をつなぐ", exact: true })).toHaveAttribute("href", "/setup/bridge");
  await expectPhoneRow(page);
  await expectNoPermissionArea(page);
  await expect.poll(() => m.pcReads).toBe(1);
});

test("K2023-UI-003 網が切れる：「つながっていません」の注意が出て行は残る。戻ると注意が消える", async ({ page }) => {
  await mock(page);
  await open(page);
  const callout = body(page).locator(".k-callout");
  await expect(callout).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(callout.locator(".k-callout-title")).toHaveText("つながっていません");
  await expect(callout).toContainText(
    "インターネットにつながっていません。最後に見た「今日」「タスク」「承認待ち」は読めます。書くのはつながってからです。",
  );
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
  await expect(rows(page, "この端末のアプリ").nth(0).locator(".k-set-name")).toHaveText(`${MAC} ・ Bridge 1.0.5`);
  await page.context().setOffline(false);
  await expect(callout).toHaveCount(0);
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
});

test("K2023-UI-004 読めない：listMyDevices が 503 → 箱は出ず「もう一度読む」。押すと 1 回読み直して、いつもの形が出る", async ({
  page,
}) => {
  const m = await mock(page);
  m.pcStatus = 503;
  await openAt(page, owner.token, PATH);
  const again = page.getByRole("button", { name: "もう一度読む", exact: true });
  await expect(again).toBeVisible(WAIT);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("アプリと通知");
  await expect(box(page, "この端末のアプリ")).toHaveCount(0);
  await expect(box(page, "通知の受け方")).toHaveCount(0);
  const before = m.pcReads;
  m.pcStatus = 200;
  await again.click();
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2, WAIT);
  await expect(rows(page, "この端末のアプリ").nth(0).locator(".k-set-pill")).toHaveText("入っている");
  await expect.poll(() => m.pcReads).toBe(before + 1);
  await expect(again).toHaveCount(0);
});

test("K2023-UI-005 Bridge の窓で開く：この PC の行に「Bridge の窓で開く」は出ない。開いただけでは OS に通知の許可をたずねない", async ({
  page,
}) => {
  const m = await mock(page, { local: ping({ connected: true, device_id: D1 }) });
  await setUa(page, BRIDGE_WIN_UA);
  await remember(page, { device: D1 });
  await page.addInitScript(() => {
    const w = window as unknown as { __asks: number };
    w.__asks = 0;
    const N = {
      permission: "default",
      requestPermission: async () => {
        w.__asks += 1;
        return "default";
      },
    };
    Object.defineProperty(window, "Notification", { configurable: true, get: () => N });
  });
  await open(page);
  await expect.poll(() => m.pcReads).toBe(1);
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
  const pc = row(page, "この端末のアプリ", `${MAC} ・ Bridge 1.0.5`);
  await expect(pc.locator(".k-set-pill")).toHaveText("入っている");
  await expect(openInBridge(pc)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __asks: number }).__asks)).toBe(0);
});

test("K2023-UI-006 ブラウザで開く：この PC で Bridge が動いていて、その PC の行の時だけ「Bridge の窓で開く」が押せ、押すと kaname-bridge://open を叩く。ほかの PC の行には出ない", async ({
  page,
}) => {
  const MINI = "事務所の Mac mini";
  await mock(page, {
    pcs: [dev(D1, MAC), dev("22222222-0000-4000-8000-000000001512", MINI)],
    local: ping({ connected: true, device_id: D1 }),
  });
  await open(page);
  await expect(rows(page, "この端末のアプリ")).toHaveCount(3);
  const pc = row(page, "この端末のアプリ", `${MAC} ・ Bridge`);
  const openBtn = openInBridge(pc);
  await expect(openBtn).toBeVisible(WAIT);
  await expect(openBtn).not.toHaveAttribute("aria-disabled", "true");
  const mini = row(page, "この端末のアプリ", `${MINI} ・ Bridge`);
  await expect(mini.locator(".k-set-pill")).toHaveText("入っている");
  await expect(openInBridge(mini)).toHaveCount(0);
  await expect(page.locator('iframe[src="kaname-bridge://open"]')).toHaveCount(0);
  await openBtn.click();
  await expect(page.locator('iframe[src="kaname-bridge://open"]')).toHaveCount(1);
});

for (const width of [375, 768, 1440]) {
  test(`K2023-UI-007 幅 ${width}：いつもの形と 0 件の形で、横のはみ出しが 0・h1 が見える`, async ({ page }) => {
    const m = await mock(page);
    await open(page, width);
    await expect(page.locator("h1")).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    m.pcs = [];
    await page.reload();
    await expect(row(page, "この端末のアプリ", "PC をつなぐ")).toBeVisible(WAIT);
    await expect(page.locator("h1")).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}
