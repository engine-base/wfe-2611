// K-2024「AI の動かし方（/settings/llm）を口 getLlmRoutes・updateLlmRoutes・ackLlmOverage につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K2024-UI-…・K2024-MK-001）は 11_tickets/K-2024.md の表と 1 対 1。正の絵は下絵 /dev/mock/v2/v2-llm-routes（features/V2/llm-routes）。
//   ログイン・外枠・役は本物（signupViaApi＝会社を作った管理者）。AI の動かし方の 3 つの口と稼働状況の口だけを網の手前で差し替える。
//   画面に見えた字だけで裏の終わりを決めない：書く操作は、口に届いた体と回数を待ってから見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { openAt, overflowX, toast } from "./f10-kit";

const PATH = "/settings/llm";
const MOCK = "/dev/mock/v2/v2-llm-routes";
const MAN = 10_000;
const SEC = 'section[aria-labelledby="llm-routes-title"]';
const CARDS = ["このワークスペースの AI を動かす道", "PC が閉じているとき", "会社の API キー", "今月の使用量と上限"];

type Reason = null | "not_ready" | "not_allowed";
interface Answer {
  default_route: string;
  offline_route: string;
  routes: { key: string; selectable: boolean; reason: Reason }[];
  managed_allowed: boolean;
  usage: {
    period_start: string;
    managed: { tokens: number; limit: number | null };
    byok: { provider: string; tokens: number }[];
  };
  overage_acknowledged: boolean;
}
interface Reply {
  status: number;
  body: unknown;
}
const ok = (data: Answer): Reply => ({ status: 200, body: { data } });
const fail = (status: number, code: string, more: Record<string, unknown> = {}): Reply => ({
  status,
  body: { error: "failed", code, ...more },
});
const routes = (byok: Reason, managed: Reason): Answer["routes"] => [
  { key: "bridge", selectable: true, reason: null },
  { key: "byok", selectable: byok === null, reason: byok },
  { key: "managed", selectable: managed === null, reason: managed },
];
/** いまの段階の答え：選べるのは bridge だけ・量 0・上限なし */
const NOW: Answer = {
  default_route: "bridge",
  offline_route: "wait",
  routes: routes("not_ready", "not_ready"),
  managed_allowed: false,
  usage: { period_start: "2026-12-01", managed: { tokens: 0, limit: null }, byok: [] },
  overage_acknowledged: false,
};
/** 3 つの道とも選べる答え（サーバーで動かす道ができた後の形） */
const OPEN: Answer = { ...NOW, routes: routes(null, null), managed_allowed: true };
const used = (base: Answer, tokens: number, limit: number | null, byok: Answer["usage"]["byok"] = []): Answer => ({
  ...base,
  usage: { ...base.usage, managed: { tokens, limit }, byok },
});

interface Api {
  gets: number;
  puts: Record<string, unknown>[];
  acks: number;
  /** 口に届いた順（"get"・"put"・"ack"） */
  order: string[];
  get: () => Reply;
  put: (body: Record<string, unknown>) => Reply;
  ack: () => Reply;
  /** 保存の答えを止める（返した関数で放す） */
  holdPut: () => () => void;
  /** 稼働状況の答え */
  status: () => Reply;
}
const NORMAL = {
  components: [
    { key: "web", label: "画面", state: "normal" },
    { key: "runs", label: "分身の実行", state: "normal" },
    { key: "pc", label: "PC とのつながり", state: "normal" },
  ],
  bands: [],
  maintenance_now: null,
};
const runsDown = { ...NORMAL, components: NORMAL.components.map((c) => (c.key === "runs" ? { ...c, state: "down" } : c)) };

/** 3 つの口と稼働状況を差し替える。本人の Bridge（127.0.0.1:38617）には届かせない */
async function mock(page: Page, first: Answer): Promise<Api> {
  let gate: Promise<void> | null = null;
  const api: Api = {
    gets: 0,
    puts: [],
    acks: 0,
    order: [],
    get: () => ok(first),
    put: (body) => ok({ ...first, default_route: String(body["default_route"]), offline_route: String(body["offline_route"]) }),
    ack: () => ok({ ...first, overage_acknowledged: true }),
    holdPut: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
    status: () => ({ status: 200, body: { data: NORMAL } }),
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/service-status$/, (route) => send(route, api.status()));
  await page.route(/\/api\/v1\/llm-routes\/overage-ack$/, async (route) => {
    api.acks += 1;
    api.order.push("ack");
    await send(route, api.ack());
  });
  await page.route(/\/api\/v1\/llm-routes$/, async (route, req) => {
    if (req.method() === "GET") {
      api.gets += 1;
      api.order.push("get");
      return send(route, api.get());
    }
    const body = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    api.puts.push(body);
    api.order.push("put");
    if (gate) await gate;
    return send(route, api.put(body));
  });
  return api;
}

const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const radio = (page: Page, group: "llm-default" | "llm-offline", value: string) =>
  page.locator(`${SEC} input[type="radio"][name="${group}"][value="${value}"]`);
const rowOf = (page: Page, group: "llm-default" | "llm-offline", value: string) =>
  page.locator(`${SEC} .k-set-row`, { has: radio(page, group, value) });
const saveBtn = (page: Page) => page.locator(SEC).getByRole("button", { name: "保存する", exact: true });
const usageCard = (page: Page) => card(page, "今月の使用量と上限");
const BAND_TITLE = "運営マネージドが今月の上限に届きました";
const bandBtn = (page: Page, name: string) => page.locator(SEC).getByRole("button", { name, exact: true });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

test("K2024-UI-001 管理者が開く（いまの段階の答え）：Bridge と「待つ」に丸・ほかの道は押せず「準備中」・量は 0 で上限なし・帯なし・「保存する」は押せない・読む口は 1 回", async ({
  page,
}) => {
  const api = await mock(page, NOW);
  await openAt(page, owner.token, PATH);
  await expect(page.getByRole("heading", { level: 1, name: "AI の動かし方", exact: true })).toBeVisible();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(radio(page, "llm-offline", "wait")).toBeChecked();
  for (const [group, value] of [
    ["llm-default", "byok"],
    ["llm-default", "managed"],
    ["llm-offline", "byok"],
    ["llm-offline", "managed"],
  ] as const) {
    await expect(radio(page, group, value)).toBeDisabled();
    await expect(rowOf(page, group, value)).toContainText("準備中");
  }
  await expect(radio(page, "llm-default", "bridge")).toBeEnabled();
  await expect(radio(page, "llm-offline", "wait")).toBeEnabled();
  await expect(card(page, CARDS[0]!)).toContainText("各自は 自分の設定 › つないだ AI でつなぎます");
  await expect(card(page, CARDS[0]!)).not.toContainText("運営の許可あり");
  await expect(usageCard(page)).toContainText("0 万トークン");
  await expect(usageCard(page)).toContainText("上限は決まっていません");
  await expect(usageCard(page).locator("progress")).toHaveCount(0);
  await expect(page.locator(SEC)).not.toContainText(BAND_TITLE);
  await expect(page.locator(SEC)).not.toContainText("AI は止まっています");
  await expect(saveBtn(page)).toBeDisabled();
  expect(api.gets).toBe(1);
  expect(api.puts).toHaveLength(0);
});

test("K2024-UI-002 3 つとも選べる答えで運営マネージドと「会社の API キーで動かす」を選んで保存：口に新しい組を 1 回・知らせ・丸は答えの値・「保存する」は押せない形に戻る・読み直さない", async ({
  page,
}) => {
  const api = await mock(page, OPEN);
  await openAt(page, owner.token, PATH);
  await expect(rowOf(page, "llm-default", "managed")).toContainText("運営の許可あり");
  await expect(saveBtn(page)).toBeDisabled();
  await radio(page, "llm-default", "managed").check();
  await expect(card(page, CARDS[0]!)).not.toContainText("各自は 自分の設定 › つないだ AI でつなぎます");
  await expect(saveBtn(page)).toBeEnabled();
  await radio(page, "llm-offline", "byok").check();
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(1);
  expect(api.puts[0]).toEqual({ default_route: "managed", offline_route: "byok" });
  await expect(toast(page)).toContainText("AI の動かし方を保存しました");
  await expect(radio(page, "llm-default", "managed")).toBeChecked();
  await expect(radio(page, "llm-offline", "byok")).toBeChecked();
  await expect(saveBtn(page)).toBeDisabled();
  expect(api.gets).toBe(1);
  // 元の選びに戻すと、また押せる（保存済みの値と違う間だけ押せる）
  await radio(page, "llm-default", "bridge").check();
  await expect(saveBtn(page)).toBeEnabled();
  await expect(card(page, CARDS[0]!)).toContainText("各自は 自分の設定 › つないだ AI でつなぎます");
});

test("K2024-UI-003 保存が断られた：409・E-LLM-005 は知らせ「その道は、いま選べません」と読み直しで丸が今の答えに替わる。503 は正本の文で、選びは残りもう一度押せる", async ({
  page,
}) => {
  const api = await mock(page, OPEN);
  await openAt(page, owner.token, PATH);
  await radio(page, "llm-default", "managed").check();
  // 断りの後の読み直しは、運営が許可を外した後の答え
  api.put = () => fail(409, "E-LLM-005", { error: "conflict", field: "default_route", reason: "not_allowed" });
  api.get = () => ok({ ...OPEN, managed_allowed: false, routes: routes(null, "not_allowed") });
  await saveBtn(page).click();
  await expect(toast(page)).toContainText("その道は、いま選べません");
  await expect.poll(() => api.gets).toBe(2);
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(radio(page, "llm-default", "managed")).toBeDisabled();
  await expect(rowOf(page, "llm-default", "managed")).toContainText("運営の許可が要ります");
  await expect(saveBtn(page)).toBeDisabled();

  // 503：選びは残る
  await radio(page, "llm-default", "byok").check();
  api.put = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(2);
  await expect(toast(page).last()).not.toContainText("保存しました");
  await expect(radio(page, "llm-default", "byok")).toBeChecked();
  await expect(saveBtn(page)).toBeEnabled();
  expect(api.gets).toBe(2);
});

test("K2024-UI-004 保存の答えを待つ間：「保存する」は押せない・口は 1 回だけ", async ({ page }) => {
  const api = await mock(page, OPEN);
  await openAt(page, owner.token, PATH);
  await radio(page, "llm-offline", "managed").check();
  const release = api.holdPut();
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expect(saveBtn(page)).toBeDisabled();
  await saveBtn(page).click({ force: true }).catch(() => undefined);
  release();
  await expect(toast(page)).toContainText("AI の動かし方を保存しました");
  expect(api.puts).toHaveLength(1);
  expect(api.puts[0]).toEqual({ default_route: "bridge", offline_route: "managed" });
});

test("K2024-UI-005 使用量の答え（62 万／100 万・会社の API キー Anthropic 18 万）：棒の値と上限・字・提供者の行・見通しの文", async ({
  page,
}) => {
  await mock(page, used(NOW, 62 * MAN, 100 * MAN, [{ provider: "anthropic", tokens: 18 * MAN }]));
  await openAt(page, owner.token, PATH);
  const bar = usageCard(page).locator('progress[aria-label="運営マネージド"]');
  await expect(bar).toHaveAttribute("value", String(62 * MAN));
  await expect(bar).toHaveAttribute("max", String(100 * MAN));
  await expect(usageCard(page)).toContainText("62 万 / 100 万トークン");
  await expect(usageCard(page)).toContainText("会社の API キー（Anthropic）");
  await expect(usageCard(page)).toContainText("18 万トークン");
  await expect(usageCard(page)).toContainText("参考・上限なし。費用は会社へ請求");
  await expect(usageCard(page)).toContainText("運営マネージドが 62% です");
  await expect(usageCard(page)).toContainText("超えた分は同じ請求書に従量で乗ります");
  await expect(usageCard(page)).not.toContainText("上限は決まっていません");
  await expect(page.locator(SEC)).not.toContainText(BAND_TITLE);
});

test("K2024-UI-006 上限に届いた答えで「従量で続ける」：片づける口 1 回・保存の口 0 回・帯が消える・知らせ「従量で続けます」", async ({
  page,
}) => {
  const reached = used({ ...OPEN, default_route: "managed" }, 100 * MAN, 100 * MAN);
  const api = await mock(page, reached);
  await openAt(page, owner.token, PATH);
  await expect(page.locator(SEC)).toContainText(BAND_TITLE);
  await expect(page.locator(SEC)).toContainText("今月の上限（100 万トークン）に届きました");
  await bandBtn(page, "従量で続ける").click();
  await expect.poll(() => api.acks).toBe(1);
  await expect(toast(page)).toContainText("従量で続けます");
  await expect(bandBtn(page, "従量で続ける")).toHaveCount(0);
  await expect(bandBtn(page, "Bridge に戻す")).toHaveCount(0);
  await expect(radio(page, "llm-default", "managed")).toBeChecked();
  expect(api.puts).toHaveLength(0);
  expect(api.gets).toBe(1);
});

test("K2024-UI-007「Bridge に戻す」：保存（bridge・wait）→ 片づける、の順に 1 回ずつ・帯が消えて Bridge に丸。保存が 503 なら片づける口は呼ばず帯は残る", async ({
  page,
}) => {
  const reached = used({ ...OPEN, default_route: "managed", offline_route: "managed" }, 100 * MAN, 100 * MAN);
  const api = await mock(page, reached);
  await openAt(page, owner.token, PATH);
  // 1 回目は保存が落ちる
  api.put = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await bandBtn(page, "Bridge に戻す").click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expect(bandBtn(page, "Bridge に戻す")).toBeEnabled();
  expect(api.acks).toBe(0);
  await expect(radio(page, "llm-default", "managed")).toBeChecked();

  // 2 回目は通る
  api.put = (body) =>
    ok({ ...reached, default_route: String(body["default_route"]), offline_route: String(body["offline_route"]) });
  api.ack = () => ok({ ...reached, default_route: "bridge", offline_route: "wait", overage_acknowledged: true });
  await bandBtn(page, "Bridge に戻す").click();
  await expect.poll(() => api.acks).toBe(1);
  expect(api.puts).toHaveLength(2);
  expect(api.puts[1]).toEqual({ default_route: "bridge", offline_route: "wait" });
  expect(api.order).toEqual(["get", "put", "put", "ack"]);
  await expect(toast(page).last()).toContainText("動かす道を各自の Bridge に戻しました");
  await expect(bandBtn(page, "Bridge に戻す")).toHaveCount(0);
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(radio(page, "llm-offline", "wait")).toBeChecked();
});

test("K2024-UI-008 稼働状況：分身の実行が止まっている間だけ「AI は止まっています」が出る。ふつうの時・稼働状況が読めない時は出さず、頁の中身は出る", async ({
  page,
}) => {
  const api = await mock(page, NOW);
  api.status = () => ({ status: 200, body: { data: runsDown } });
  await openAt(page, owner.token, PATH);
  await expect(page.locator(SEC)).toContainText("AI は止まっています");
  await expect(page.locator(SEC)).toContainText("運営が直しています");
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();

  api.status = () => ({ status: 200, body: { data: NORMAL } });
  await page.reload();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(page.locator(SEC)).not.toContainText("AI は止まっています");

  api.status = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await page.reload();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(card(page, CARDS[3]!)).toBeVisible();
  await expect(page.locator(SEC)).not.toContainText("AI は止まっています");
});

test("K2024-UI-009 読む口が 403 は「この画面を見る権限がありません」で箱は出ない。503 は誤りの形と「もう一度読み込む」で、押すと読み直して中身が出る", async ({
  page,
}) => {
  const api = await mock(page, NOW);
  api.get = () => fail(403, "FORBIDDEN", { error: "forbidden" });
  await openAt(page, owner.token, PATH);
  await expect(page.getByText("この画面を見る権限がありません")).toBeVisible();
  for (const name of CARDS) await expect(card(page, name)).toHaveCount(0);
  await expect(saveBtn(page)).toHaveCount(0);

  api.get = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await page.reload();
  const again = page.getByRole("button", { name: "もう一度読み込む", exact: true });
  await expect(again).toBeVisible();
  for (const name of CARDS) await expect(card(page, name)).toHaveCount(0);
  const before = api.gets;
  api.get = () => ok(NOW);
  await again.click();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  expect(api.gets).toBe(before + 1);
});

test("K2024-UI-010「会社の API キー」の箱：提供者 3 行が未登録・「キーを預ける」と行の「預ける」は押せず訳が title に出る・小窓は出ない", async ({
  page,
}) => {
  await mock(page, OPEN);
  await openAt(page, owner.token, PATH);
  const keys = card(page, CARDS[2]!);
  for (const provider of ["Anthropic", "OpenAI", "Google"]) {
    const row = keys.locator(".k-set-row", { hasText: provider });
    await expect(row).toContainText("未登録");
    const act = keys.getByRole("button", { name: `${provider}：預ける`, exact: true });
    await expect(act).toBeDisabled();
    await expect(act).toHaveAttribute("title", "会社の API キーは、まだ預けられません");
  }
  const head = keys.getByRole("button", { name: "キーを預ける", exact: true });
  await expect(head).toBeDisabled();
  await expect(head).toHaveAttribute("title", "会社の API キーは、まだ預けられません");
  await head.click({ force: true }).catch(() => undefined);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(SEC)).not.toContainText("会社の API キーが無効です");
});

for (const width of [375, 768, 1440]) {
  test(`K2024-UI-011 幅 ${width}：横にはみ出さない・h1 は 1 つ・4 つの箱の題が見える`, async ({ page }) => {
    await mock(page, used(OPEN, 100 * MAN, 100 * MAN, [{ provider: "anthropic", tokens: 18 * MAN }]));
    await openAt(page, owner.token, PATH, width);
    for (const name of CARDS) await expect(card(page, name)).toBeVisible();
    await expect(page.locator(SEC)).toContainText(BAND_TITLE);
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}

test("K2024-MK-001 下絵（default）は今までどおり：3 つの丸とも押せる・札「運営の許可あり」・「保存する」で知らせ・AI の動かし方の口を呼ばない", async ({
  page,
}) => {
  const api = await mock(page, NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${MOCK}?state=default`);
  for (const value of ["bridge", "company-key", "managed"])
    await expect(page.locator(`${SEC} input[name="llm-default"][value="${value}"]`)).toBeEnabled();
  await expect(page.locator(SEC)).toContainText("運営の許可あり");
  await expect(page.locator(SEC)).not.toContainText("準備中");
  await expect(page.locator(SEC)).toContainText("62 万 / 100 万トークン");
  await page.locator(`${SEC} input[name="llm-default"][value="managed"]`).check();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText("AI の動かし方を保存しました");
  expect(api.gets).toBe(0);
  expect(api.puts).toHaveLength(0);
  expect(api.acks).toBe(0);
});
