// K-2031「本線に入れた画面と下絵の違いの直し」のうち、アプリと通知 /settings/app の画面の試験（実 Chrome・行 ID は 11_tickets/K-2031.md の表と 1 対 1・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-app-setup（features/V2/app-setup/views.tsx）の 3 つの状態。本物の頁は同じ views に口の値を渡す。
//   ログイン・外枠・役は本物。端末の口（listMyDevices・listMyAppDevices・putMyAppDevice・askMyAppDevicePermission）と
//   この PC の口（127.0.0.1:38617）だけを網の手前で差し替える。
//   画面に見えた物から裏の終わりを推さない：押した後は、口が呼ばれた回数と体を待ってから字を見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, openAt, overflowX, toast } from "./f10-kit";
import {
  BRIDGE_WIN_UA,
  CORS,
  D1,
  MAC,
  dev,
  gate,
  ping,
  remember,
  setUa,
  type Dev,
  type Gate,
} from "./k1512-connect-pc-kit";

const PATH = "/settings/app";
const PHONE = "44444444-0000-4000-8000-000000002031";
const PC_APP = "55555555-0000-4000-8000-000000002031";
const WAIT = { timeout: 15_000 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface AppDev {
  id: string;
  install_id: string;
  platform: "ios" | "android" | "mac" | "win";
  device_label: string;
  app_version: string | null;
  permission: "granted" | "pending" | "denied";
  permission_at: string;
  asked_at: string | null;
  last_seen_at: string;
}
const iphone = (o: Partial<AppDev> = {}): AppDev => ({
  id: PHONE,
  install_id: "66666666-0000-4000-8000-000000002031",
  platform: "ios",
  device_label: "iPhone",
  app_version: "1.2",
  permission: "granted",
  permission_at: "2026-12-16T03:00:00Z", // 12/16 12:00（日本時間）
  asked_at: null,
  last_seen_at: "2026-12-25T23:10:00Z", // 12/26 08:10（日本時間）
  ...o,
});
type Res = { status: number; body: unknown };
interface Mock {
  pcs: Dev[];
  apps: AppDev[];
  pcReads: number;
  appReads: number;
  /** listMyAppDevices の答えの番号（200 のほかは E-PAGE-003 の失敗） */
  appStatus: number;
  /** putMyAppDevice の答えの番号（200 のほかは E-PAGE-003 の失敗） */
  putStatus: number;
  puts: { install: string; body: Record<string, unknown> }[];
  asks: string[];
  ask: Res | null;
  askHold: Gate | null;
  /** この PC の Bridge の /ping の答え（null なら動いていない） */
  local: Record<string, unknown> | null;
}
const DOWN = { error: "unavailable", code: "E-PAGE-003", message: "いま調子が悪いようです", action: "" };

async function mock(page: Page, o: Partial<Pick<Mock, "pcs" | "apps" | "local">> = {}): Promise<Mock> {
  const m: Mock = {
    pcs: o.pcs ?? [dev(D1, MAC)],
    apps: o.apps ?? [iphone()],
    pcReads: 0,
    appReads: 0,
    appStatus: 200,
    putStatus: 200,
    puts: [],
    asks: [],
    ask: null,
    askHold: null,
    local: o.local ?? null,
  };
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
    return json(route, 200, { data: m.pcs, meta: { limit: m.pcs.length } });
  });
  await page.route(/\/api\/v1\/me\/app-devices(\/[^/]+)?(\/ask)?$/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const one = /\/me\/app-devices\/([^/]+)$/.exec(p);
    const asked = /\/me\/app-devices\/([^/]+)\/ask$/.exec(p);
    if (req.method() === "GET" && !one && !asked) {
      m.appReads += 1;
      if (m.appStatus !== 200) return json(route, m.appStatus, DOWN);
      return json(route, 200, { data: m.apps, meta: { limit: m.apps.length } });
    }
    if (req.method() === "PUT" && one) {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      const install = one[1] ?? "";
      m.puts.push({ install, body });
      if (m.putStatus !== 200) return json(route, m.putStatus, DOWN);
      const before = m.apps.find((a) => a.install_id === install);
      const row: AppDev = {
        ...(before ?? iphone({ id: PC_APP, install_id: install, last_seen_at: new Date().toISOString() })),
        platform: body["platform"] as AppDev["platform"],
        device_label: String(body["device_label"]),
        app_version: (body["app_version"] as string | null | undefined) ?? null,
        permission: body["permission"] as AppDev["permission"],
        permission_at: new Date().toISOString(),
        asked_at: null,
      };
      m.apps = [row, ...m.apps.filter((a) => a.install_id !== install)];
      return json(route, 200, { data: row });
    }
    if (req.method() === "POST" && asked) {
      m.asks.push(asked[1] ?? "");
      if (m.askHold) await m.askHold.wait;
      const r = m.ask ?? { status: 200, body: { data: { id: asked[1], asked_at: new Date().toISOString() } } };
      return json(route, r.status, r.body);
    }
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
const band = (page: Page) => body(page).locator(".k-band");
const askBtn = (scope: ReturnType<Page["locator"]>) =>
  scope.getByRole("button", { name: "もう一度たずねる", exact: true });
async function open(page: Page, width = 1440) {
  await openAt(page, owner.token, PATH, width);
  await expect(body(page)).toBeVisible(WAIT);
  await expect(box(page, "この端末のアプリ")).toBeVisible(WAIT);
}

test("K2031-UI-001 いつもの形：PC の行・iPhone の行・ほかのスマホの行、許可の状態は「許可あり」、帯も注意も出ない。お知らせ への入口は /notifications。口は 1 回ずつ・届けは 0 回", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("アプリと通知");
  await expect(rows(page, "この端末のアプリ")).toHaveCount(3);
  const pc = rows(page, "この端末のアプリ").nth(0);
  await expect(pc.locator(".k-set-name")).toHaveText(`${MAC} ・ Bridge 1.0.5`);
  await expect(pc.locator(".k-set-pill")).toHaveText("入っている");
  // この PC で Bridge が動いていない（/ping に答えが無い）ので、PC の行に操作は無い
  await expect(pc.getByRole("button")).toHaveCount(0);
  const phone = rows(page, "この端末のアプリ").nth(1);
  await expect(phone.locator(".k-set-name")).toHaveText("iPhone ・ Kaname 1.2");
  await expect(phone.locator(".k-set-detail")).toHaveText("ログイン中 ・ 最終 12/26 08:10");
  await expect(phone.locator(".k-set-pill")).toHaveText("入っている");
  const other = rows(page, "この端末のアプリ").nth(2);
  await expect(other.locator(".k-set-name")).toHaveText("ほかのスマホ");
  await expect(other.locator(".k-set-pill")).toHaveText("まだ入れていない");
  await expect(rows(page, "許可の状態")).toHaveCount(1);
  const perm = rows(page, "許可の状態").nth(0);
  await expect(perm.locator(".k-set-name")).toHaveText("iPhone の通知");
  await expect(perm.locator(".k-set-detail")).toHaveText("12/16 に許可した");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可あり");
  await expect(perm.getByRole("button")).toHaveCount(0);
  await expect(band(page)).toHaveCount(0);
  await expect(body(page).locator(".k-callout")).toHaveCount(0);
  await expect(box(page, "通知の受け方").getByRole("link", { name: "お知らせ で決める", exact: true })).toHaveAttribute(
    "href",
    "/notifications",
  );
  await expect.poll(() => [m.pcReads, m.appReads]).toEqual([1, 1]);
  expect(m.puts).toEqual([]);
  expect(m.asks).toEqual([]);
});

test("K2031-UI-002 許可待ち：待ちの帯と行。行の「もう一度たずねる」で POST …/ask が 1 回・知らせが出て、札は「許可待ち」のまま", async ({
  page,
}) => {
  const m = await mock(page, { apps: [iphone({ permission: "pending" })] });
  await open(page);
  await expect(band(page)).toHaveAttribute("data-tone", "wait");
  await expect(band(page).locator(".k-band-title")).toHaveText("通知の許可を待っています");
  await expect(band(page).locator(".k-band-sub")).toHaveText(
    "iPhone で「通知を許可」を押すと、通知が届くようになります。押さないと承認待ちの通知は iPhone に届きません（メールには届きます）。",
  );
  await expect(row(page, "この端末のアプリ", "iPhone ・ Kaname").locator(".k-set-detail")).toHaveText(
    "ログイン中 ・ 通知の許可を待っています",
  );
  const perm = row(page, "許可の状態", "iPhone の通知");
  await expect(perm.locator(".k-set-detail")).toHaveText("iPhone で「通知を許可」を押すまで届かない");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可待ち");
  await askBtn(perm).click();
  await expect.poll(() => m.asks).toEqual([PHONE]);
  await expect(toast(page)).toContainText("iPhone に、通知の許可をもう一度たずねました");
  await expect(toast(page)).toContainText("端末で「許可」を押すと届きます");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可待ち");
  await expect.poll(() => m.asks.length).toBe(1);
  expect(m.puts).toEqual([]);
});

test("K2031-UI-003 許可なし：危ない色の帯と行。「設定の開き方を見る」は帯と行の 2 か所にあり、押すと iPhone の手順の小窓が開く（口は呼ばれない・K-2064）。「もう一度たずねる」は出ない", async ({
  page,
}) => {
  const m = await mock(page, { apps: [iphone({ permission: "denied" })] });
  await open(page);
  await expect(band(page)).toHaveAttribute("data-tone", "danger");
  await expect(band(page).locator(".k-band-title")).toHaveText("通知が許可されていません");
  await expect(band(page).locator(".k-band-sub")).toHaveText(
    "iPhone の通知が許可されていません。承認待ちは受け箱とメールにだけ届きます。iPhone の 設定 › 通知 › Kaname で許可すると、ここに戻ります。",
  );
  await expect(row(page, "この端末のアプリ", "iPhone ・ Kaname").locator(".k-set-detail")).toHaveText(
    "ログイン中 ・ 通知は届きません",
  );
  const perm = row(page, "許可の状態", "iPhone の通知");
  await expect(perm.locator(".k-set-detail")).toHaveText("iPhone の 設定 › 通知 › Kaname で許可すると戻る");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可なし");
  const how = body(page).getByRole("button", { name: "設定の開き方を見る", exact: true });
  await expect(how).toHaveCount(2);
  const reads = [m.pcReads, m.appReads];
  const steps = page.getByRole("dialog", { name: "通知の設定の開き方", exact: true });
  for (const b of await how.all()) {
    await b.click();
    await expect(steps.getByRole("listitem")).toHaveText([
      "1. iPhone の「設定」を開く",
      "2. 「通知」を押し、並びから「Kaname」を選ぶ",
      "3. 「通知を許可」をオンにする",
    ]);
    await steps.locator(".k-dialog-actions").getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(steps).toHaveCount(0);
  }
  await expect(askBtn(body(page))).toHaveCount(0);
  expect(m.asks).toEqual([]);
  expect(m.puts).toEqual([]);
  await expect.poll(() => [m.pcReads, m.appReads]).toEqual(reads);
});

test("K2031-UI-004 網が切れる：「つながっていません」の注意が出て行は残る。「もう一度たずねる」は押せない形で POST 0 回。戻ると注意が消えて押せる", async ({
  page,
}) => {
  const m = await mock(page, { apps: [iphone({ permission: "pending" })] });
  await open(page);
  const perm = row(page, "許可の状態", "iPhone の通知");
  await expect(askBtn(perm)).toBeVisible();
  await page.context().setOffline(true);
  const callout = body(page).locator(".k-callout");
  await expect(callout.locator(".k-callout-title")).toHaveText("つながっていません");
  await expect(callout).toContainText(
    "インターネットにつながっていません。最後に見たチケットと承認待ちは読めます。書くのはつながってからです。",
  );
  await expect(rows(page, "この端末のアプリ")).toHaveCount(3);
  await expect(perm.locator(".k-set-pill")).toHaveText("許可待ち");
  await expect(askBtn(perm)).toHaveAttribute("aria-disabled", "true");
  await expect(askBtn(perm)).toHaveAttribute("title", "つながってから押せます");
  await expect(askBtn(band(page))).toHaveAttribute("aria-disabled", "true");
  await askBtn(perm).click({ force: true });
  await askBtn(band(page)).click({ force: true });
  expect(m.asks).toEqual([]);
  await page.context().setOffline(false);
  await expect(callout).toHaveCount(0);
  await expect(askBtn(perm)).not.toHaveAttribute("aria-disabled", "true");
  await askBtn(perm).click();
  await expect.poll(() => m.asks).toEqual([PHONE]);
});

test("K2031-UI-005 0 件：PC もアプリの端末も無い → 「PC ・ まだ入れていない ・ PC をつなぐ」「スマホ ・ まだ入れていない」と、許可の状態は空の 1 行。帯は出ない", async ({
  page,
}) => {
  await mock(page, { pcs: [], apps: [] });
  await open(page);
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
  const pc = rows(page, "この端末のアプリ").nth(0);
  await expect(pc.locator(".k-set-name")).toHaveText("PC");
  await expect(pc.locator(".k-set-detail")).toHaveText("Bridge を入れると、この画面が窓で開く");
  await expect(pc.locator(".k-set-pill")).toHaveText("まだ入れていない");
  await expect(pc.getByRole("link", { name: "PC をつなぐ", exact: true })).toHaveAttribute("href", "/setup/bridge");
  const phone = rows(page, "この端末のアプリ").nth(1);
  await expect(phone.locator(".k-set-name")).toHaveText("スマホ");
  await expect(phone.locator(".k-set-detail")).toHaveText("ストアで「Kaname」を検索して入れる");
  await expect(phone.locator(".k-set-pill")).toHaveText("まだ入れていない");
  for (const name of ["App Store で開く", "Google Play で開く"]) {
    const b = phone.getByRole("button", { name, exact: true });
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(b).toHaveAttribute("title", `${name}（準備中）`);
  }
  await expect(rows(page, "許可の状態")).toHaveCount(1);
  const none = rows(page, "許可の状態").nth(0);
  await expect(none.locator(".k-set-name")).toHaveText("通知を出せる端末は、まだありません");
  await expect(none.locator(".k-set-detail")).toHaveText("Bridge の窓かスマホのアプリで Kaname を開くと、ここに加わる");
  await expect(none.locator(".k-set-pill")).toHaveCount(0);
  await expect(band(page)).toHaveCount(0);
});

test("K2031-UI-006 読めない：listMyAppDevices が 503 → 箱は出ず「もう一度読む」。押すと 2 つの口を読み直して、いつもの形が出る", async ({
  page,
}) => {
  const m = await mock(page);
  m.appStatus = 503;
  await openAt(page, owner.token, PATH);
  const again = page.getByRole("button", { name: "もう一度読む", exact: true });
  await expect(again).toBeVisible(WAIT);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("アプリと通知");
  await expect(box(page, "この端末のアプリ")).toHaveCount(0);
  await expect(box(page, "許可の状態")).toHaveCount(0);
  const before = [m.pcReads, m.appReads];
  m.appStatus = 200;
  await again.click();
  await expect(rows(page, "この端末のアプリ")).toHaveCount(3, WAIT);
  await expect(row(page, "許可の状態", "iPhone の通知").locator(".k-set-pill")).toHaveText("許可あり");
  await expect.poll(() => m.pcReads).toBe((before[0] ?? 0) + 1);
  await expect.poll(() => m.appReads).toBe((before[1] ?? 0) + 1);
  await expect(again).toHaveCount(0);
});

const ASK_FAILS: [string, Res, string, boolean][] = [
  [
    "409",
    { status: 409, body: { error: "conflict", code: "CONFLICT", message: "この端末は、通知の許可を待っていません" } },
    "iPhone は、もう通知の許可を待っていません",
    true,
  ],
  ["404", { status: 404, body: { error: "not_found", code: "NOT_FOUND" } }, "この端末は、もう一覧にありません", true],
  ["503", { status: 503, body: DOWN }, "たずねられませんでした。もう一度お試しください", false],
];
for (const [name, reply, text, rereads] of ASK_FAILS) {
  test(`K2031-UI-007 「もう一度たずねる」の答えが ${name}：知らせ「${text}」。409 と 404 は一覧を読み直し、503 は読み直さずにまた押せる`, async ({
    page,
  }) => {
    const m = await mock(page, { apps: [iphone({ permission: "pending" })] });
    m.ask = reply;
    await open(page);
    const perm = row(page, "許可の状態", "iPhone の通知");
    const before = m.appReads;
    await askBtn(perm).click();
    await expect.poll(() => m.asks.length).toBe(1);
    await expect(toast(page)).toContainText(text);
    if (rereads) {
      await expect.poll(() => m.appReads).toBe(before + 1);
    } else {
      await expect.poll(() => m.appReads).toBe(before);
      await expect(askBtn(perm)).not.toHaveAttribute("aria-disabled", "true");
      m.ask = null;
      await askBtn(perm).click();
      await expect.poll(() => m.asks.length).toBe(2);
    }
  });
}

test("K2031-UI-008 答えを待つ間に行と帯の「もう一度たずねる」を押す：POST は 1 回だけ・待つ間は両方とも押せない形・答えの後にまた押せる", async ({
  page,
}) => {
  const m = await mock(page, { apps: [iphone({ permission: "pending" })] });
  m.askHold = gate();
  await open(page);
  const perm = row(page, "許可の状態", "iPhone の通知");
  await askBtn(perm).click();
  await expect.poll(() => m.asks.length).toBe(1);
  await expect(askBtn(perm)).toHaveAttribute("aria-disabled", "true");
  await expect(askBtn(band(page))).toHaveAttribute("aria-disabled", "true");
  await askBtn(perm).click({ force: true });
  await askBtn(band(page)).click({ force: true });
  await expect.poll(() => m.asks.length).toBe(1);
  m.askHold.open();
  await expect(toast(page)).toContainText("iPhone に、通知の許可をもう一度たずねました");
  await expect(askBtn(perm)).not.toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => m.asks.length).toBe(1);
  m.askHold = null;
  await askBtn(band(page)).click();
  await expect.poll(() => m.asks.length).toBe(2);
});

test("K2031-UI-009 Bridge の窓で開く：開いた時にこの PC の状態を 1 回届ける。「この PC の通知」の「もう一度たずねる」はその場で OS にたずね、答えを届けて札が「許可あり」。POST …/ask は 0 回", async ({
  page,
}) => {
  const m = await mock(page, { apps: [] });
  await setUa(page, BRIDGE_WIN_UA);
  await remember(page, { device: D1 });
  await page.addInitScript(() => {
    const w = window as unknown as { __asks: number; Notification: unknown };
    w.__asks = 0;
    const N = {
      permission: "default",
      requestPermission: async () => {
        w.__asks += 1;
        N.permission = "granted";
        return "granted";
      },
    };
    Object.defineProperty(window, "Notification", { configurable: true, get: () => N });
  });
  await open(page);
  await expect.poll(() => m.puts.length).toBe(1);
  await expect.poll(() => m.puts[0]?.install).toMatch(UUID);
  await expect
    .poll(() => m.puts[0]?.body)
    .toEqual({ platform: "mac", device_label: MAC, app_version: "1.0.5", permission: "pending" });
  const kept = await page.evaluate(() => window.localStorage.getItem("kaname.app.install"));
  await expect.poll(() => m.puts[0]?.install).toBe(kept);
  const perm = row(page, "許可の状態", "この PC の通知");
  await expect(perm.locator(".k-set-detail")).toHaveText(`${MAC} で「通知を許可」を押すまで届かない`);
  await expect(perm.locator(".k-set-pill")).toHaveText("許可待ち");
  // この PC の行に「Bridge の窓で開く」は出ない（もう窓の中）
  await expect(
    row(page, "この端末のアプリ", `${MAC} ・ Bridge`).getByRole("button", { name: "Bridge の窓で開く", exact: true }),
  ).toHaveCount(0);
  await askBtn(perm).click();
  await expect.poll(() => m.puts.length).toBe(2);
  expect(await page.evaluate(() => (window as unknown as { __asks: number }).__asks)).toBe(1);
  await expect.poll(() => m.puts[1]?.install).toBe(kept);
  await expect
    .poll(() => m.puts[1]?.body)
    .toEqual({
      platform: "mac",
      device_label: MAC,
      app_version: "1.0.5",
      permission: "granted",
      asked: true,
    });
  await expect(perm.locator(".k-set-pill")).toHaveText("許可あり");
  await expect(perm.locator(".k-set-detail")).toHaveText(`${MAC} ・ Bridge が PC の通知に出す`);
  await expect(band(page)).toHaveCount(0);
  expect(m.asks).toEqual([]);
});

test("K2031-UI-010 ブラウザで開く：この PC で Bridge が動いていて、その PC の行の時だけ「Bridge の窓で開く」が押せ、押すと kaname-bridge://open を叩く。ほかの PC の行には出ない", async ({
  page,
}) => {
  const MINI = "事務所の Mac mini";
  await mock(page, {
    pcs: [dev(D1, MAC), dev("22222222-0000-4000-8000-000000001512", MINI)],
    local: ping({ connected: true, device_id: D1 }),
  });
  await open(page);
  const pc = row(page, "この端末のアプリ", `${MAC} ・ Bridge`);
  const openBtn = pc.getByRole("button", { name: "Bridge の窓で開く", exact: true });
  await expect(openBtn).toBeVisible(WAIT);
  await expect(openBtn).not.toHaveAttribute("aria-disabled", "true");
  const mini = row(page, "この端末のアプリ", `${MINI} ・ Bridge`);
  await expect(mini.locator(".k-set-pill")).toHaveText("入っている");
  await expect(mini.getByRole("button", { name: "Bridge の窓で開く", exact: true })).toHaveCount(0);
  await expect(page.locator('iframe[src="kaname-bridge://open"]')).toHaveCount(0);
  await openBtn.click();
  await expect(page.locator('iframe[src="kaname-bridge://open"]')).toHaveCount(1);
});

for (const width of [375, 768, 1440]) {
  test(`K2031-UI-011 幅 ${width}：いつもの形と許可待ちの形で、横のはみ出しが 0・h1 が見える`, async ({ page }) => {
    const m = await mock(page);
    await open(page, width);
    await expect(page.locator("h1")).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    m.apps = [iphone({ permission: "pending" })];
    await page.reload();
    await expect(band(page)).toBeVisible(WAIT);
    await expect(page.locator("h1")).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}

/** Bridge の窓で、OS の通知の許可の答えを決めて開く */
async function inBridge(page: Page, answer: "granted" | "denied"): Promise<void> {
  await setUa(page, BRIDGE_WIN_UA);
  await remember(page, { device: D1 });
  await page.addInitScript((a) => {
    const N = {
      permission: "default",
      requestPermission: async () => {
        N.permission = a;
        return a;
      },
    };
    Object.defineProperty(window, "Notification", { configurable: true, get: () => N });
  }, answer);
}

test("K2031-UI-012 Bridge の窓で、たずねた後の届け（2 回目の PUT）が 503：知らせ「届けられませんでした。もう一度開くと届きます」・札は「許可待ち」のまま・POST …/ask は 0 回", async ({
  page,
}) => {
  const m = await mock(page, { apps: [] });
  await inBridge(page, "granted");
  await open(page);
  await expect.poll(() => m.puts.length).toBe(1);
  const perm = row(page, "許可の状態", "この PC の通知");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可待ち");
  m.putStatus = 503;
  await askBtn(perm).click();
  await expect.poll(() => m.puts.length).toBe(2);
  await expect(toast(page)).toContainText("届けられませんでした。もう一度開くと届きます");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可待ち");
  expect(m.asks).toEqual([]);
});

test("K2031-UI-013 Bridge の窓で、OS の窓で拒否：届ける体の permission は denied・札「許可なし」・危ない色の帯「通知が許可されていません」・「もう一度たずねる」は出ない", async ({
  page,
}) => {
  const m = await mock(page, { apps: [] });
  await inBridge(page, "denied");
  await open(page);
  await expect.poll(() => m.puts.length).toBe(1);
  const perm = row(page, "許可の状態", "この PC の通知");
  await askBtn(perm).click();
  await expect.poll(() => m.puts.length).toBe(2);
  await expect.poll(() => m.puts[1]?.body["permission"]).toBe("denied");
  await expect(perm.locator(".k-set-pill")).toHaveText("許可なし");
  await expect(band(page)).toHaveAttribute("data-tone", "danger");
  await expect(band(page)).toContainText("通知が許可されていません");
  await expect(askBtn(body(page))).toHaveCount(0);
  expect(m.asks).toEqual([]);
});

test("K2031-UI-014 Bridge の窓で、開いた時の最初の届けが 503：一覧（PC の行・スマホの行）は読めて出る・箱「許可の状態」は空の 1 行・誤りの区画は出ない・届けは 1 回だけ（くり返さない）", async ({
  page,
}) => {
  const m = await mock(page, { apps: [] });
  m.putStatus = 503;
  await inBridge(page, "granted");
  await open(page);
  await expect.poll(() => m.puts.length).toBe(1);
  await expect.poll(() => [m.pcReads, m.appReads]).toEqual([1, 1]);
  await expect(rows(page, "この端末のアプリ")).toHaveCount(2);
  await expect(rows(page, "許可の状態")).toHaveCount(1);
  await expect(body(page).getByRole("button", { name: "もう一度読む", exact: true })).toHaveCount(0);
  await expect.poll(() => m.puts.length).toBe(1);
});
