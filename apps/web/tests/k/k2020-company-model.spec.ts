// K-2020「会社モデル /company-model を本物の口につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K2020-UI-001〜011）は 11_tickets/K-2020.md の表と 1 対 1。
//   ログイン・外枠・役は本物（signupViaApi＝会社を作った管理者）。頁が読む 3 つの口だけを網の手前（page.route）で差し替える：
//     getCompanyModel（GET /api/v1/company-model）・getMyClone（GET /api/v1/clones/me）・getServiceStatusForMember（GET /api/v1/service-status）。
//   見た目の部品は下絵と同じ apps/web/features/V2/company-model/views.tsx の CompanyModelView。本人の Bridge（127.0.0.1:38617）には届かせない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { loginAs, signupViaApi } from "../_lib/api";

const ROUTE = "/company-model";
const WS = "QA モデル社";
const WAIT = { timeout: 15_000 };
type Reply = { status: number; body: unknown };
const ok = (data: unknown): Reply => ({ status: 200, body: { data } });
const fail = (status: number, error: string, code: string): Reply => ({ status, body: { error, code } });

const TAKAMOTO = { id: "0193c5a0-0000-7000-8000-000000000a01", name: "高本 聖斗" };
const u = (n: number) => `0193c5a0-0000-7000-8000-0000000020${String(n).padStart(2, "0")}`;
const MODEL = {
  workspace: { name: WS },
  version: { no: 3, changed_at: "2026-12-10T03:00:00.000Z" },
  layers: [
    { id: u(1), label: "会社", order_no: 1 },
    { id: u(2), label: "グループ", order_no: 2 },
  ],
  parts: {
    goal: { count: 2, top_count: 1, top: [{ id: u(10), name: "受注", target_value: "10", unit: "件" }] },
    ledger: { count: 1, rows: [{ id: u(20), name: "案件", stages: 3, records: 2 }] },
    org: {
      members: 2,
      invited: 1,
      admins: ["高本 聖斗"],
      others: [
        { name: "佐藤 花子", invited: false },
        { name: "鈴木 一郎", invited: true },
      ],
      others_more: 0,
    },
    rule: {
      count: 2,
      company: 1,
      group: 0,
      personal: 1,
      top: [
        { id: u(30), title: "外に出るものは承認を通す", place: "company" },
        { id: u(31), title: "初回は値引きしない", place: "personal" },
      ],
    },
  },
  versions: [
    { id: u(43), no: 3, part: "ledger", name: "案件", part_version: 3, changed_at: "2026-12-10T03:00:00.000Z", changed_by: TAKAMOTO },
    { id: u(42), no: 2, part: "goal", name: "受注", part_version: 2, changed_at: "2026-12-08T03:00:00.000Z", changed_by: TAKAMOTO },
    { id: u(41), no: 1, part: "goal", name: "受注", part_version: 1, changed_at: "2026-12-04T03:00:00.000Z", changed_by: null },
  ],
  templates: [],
};
const NONE = {
  ...MODEL,
  version: { no: 0, changed_at: null },
  versions: [],
  parts: { ...MODEL.parts, goal: { count: 0, top_count: 0, top: [] }, ledger: { count: 0, rows: [] } },
};
const SOLO = {
  ...MODEL,
  layers: [],
  parts: { ...MODEL.parts, org: { members: 1, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 0 } },
};
const CLONE = { name: "高本", full_name: "高本 聖斗", since: "2026-12-01", pc: { state: "none", label: null } };
const status = (runs: "normal" | "degraded" | "down") => ({
  components: [
    { key: "web", label: "画面", state: "normal" },
    { key: "runs", label: "AI の実行", state: runs },
    { key: "pc", label: "PC とのつなぎ", state: "normal" },
  ],
  bands: [],
  maintenance_now: null,
});

interface Mock {
  model: () => Reply;
  clone: () => Reply;
  status: () => Reply;
  /** 口ごとの呼ばれた回数 */
  n: { model: number; clone: number; status: number };
  /** 会社モデルの口以外に /api/v1 へ出た、読む以外（GET でない）の要求 */
  writes: string[];
  /** 会社モデルの口の答えを止める（返した関数を呼ぶと流れる） */
  hold: () => () => void;
}
async function mock(page: Page, o: Partial<Pick<Mock, "model" | "clone" | "status">> = {}): Promise<Mock> {
  let gate: Promise<void> | null = null;
  const m: Mock = {
    model: o.model ?? (() => ok(MODEL)),
    clone: o.clone ?? (() => ok(CLONE)),
    status: o.status ?? (() => ok(status("normal"))),
    n: { model: 0, clone: 0, status: 0 },
    writes: [],
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\//, async (route, req) => {
    const path = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") return route.fallback();
    if (req.method() !== "GET") {
      m.writes.push(`${req.method()} ${path}`);
      return route.fallback();
    }
    if (path === "/api/v1/company-model") {
      m.n.model += 1;
      if (gate) await gate;
      return send(route, m.model());
    }
    if (path === "/api/v1/clones/me") {
      m.n.clone += 1;
      return send(route, m.clone());
    }
    if (path === "/api/v1/service-status") {
      m.n.status += 1;
      return send(route, m.status());
    }
    return route.fallback();
  });
  return m;
}
async function open(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  await loginAs(page, owner.token);
  await page.goto(ROUTE);
}
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const core = (page: Page) => page.getByText(`${WS} の定義`, { exact: true });
const CARDS = ["目標", "台帳の形", "組織", "決まり（ナレッジ）"];
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 札 4 枚が出ている（題が見える）か、1 枚も出ていない（件数の字「N 件」「N 台帳」「N 人」「N ページ」がどこにも無い）か */
async function expectCards(page: Page, shown: boolean): Promise<void> {
  if (!shown) {
    await expect(page.getByText(/^\d+ (件|台帳|人|ページ)( を見る)?$/)).toHaveCount(0);
    return;
  }
  for (const name of CARDS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible(WAIT);
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS);
});

test("K2020-UI-001 管理者が /company-model を開く：見出し「会社モデル」が 1 つ・定義の箱・札 4 枚・タブ 3 つ・会社モデルの口は 1 回・書く口は呼ばない", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(h1(page)).toHaveCount(1);
  await expect(h1(page)).toHaveText("会社モデル");
  await expect(page.getByText("会社モデル · 第 3 版 · 12/10", { exact: true })).toBeVisible();
  await expectCards(page, true);
  await expect(page.getByText("3 段階 · 2 件", { exact: true })).toBeVisible();
  await expect(page.getByText("佐藤 花子 · 鈴木 一郎（招待中）", { exact: true })).toBeVisible();
  await expect(page.getByText("第 3 版で変わったのは、台帳の形「案件」です。", { exact: true })).toBeVisible();
  await expect(page.getByText("高本のAI", { exact: true })).toBeVisible();
  for (const name of ["全体", "版の履歴 3", "テンプレ 0"]) await expect(tab(page, name)).toBeVisible();
  await expect(tab(page, "全体")).toHaveAttribute("aria-selected", "true");
  expect(m.n.model).toBe(1);
  expect(m.n.clone).toBe(1);
  expect(m.n.status).toBeGreaterThanOrEqual(1);
  expect(m.writes).toEqual([]);
});

test("K2020-UI-002 タブを替える：版の履歴は表に 3 行・テンプレは「テンプレはまだありません」と注で「保存する」は無い・口は呼び直さない", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await tab(page, "版の履歴 3").click();
  const table = page.getByRole("table", { name: "版の履歴（会社モデル全体）" });
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.locator("tbody tr").first()).toContainText("第 3 版");
  await expect(table.locator("tbody tr").first()).toContainText("台帳の形「案件」（第 3 版）");
  await expect(table.locator("tbody tr").first()).toContainText("高本 聖斗");
  await expect(table.locator("tbody tr").last()).toContainText("—");
  await tab(page, "テンプレ 0").click();
  await expect(page.getByText("テンプレはまだありません", { exact: true })).toBeVisible();
  await expect(page.getByText(/テンプレは勝手には共有されません/)).toBeVisible();
  await expect(page.getByRole("button", { name: /保存する/ })).toHaveCount(0);
  await tab(page, "全体").click();
  await expect(core(page)).toBeVisible();
  expect(m.n.model).toBe(1);
  expect(m.writes).toEqual([]);
});

test("K2020-UI-003 目標も台帳の形も無い会社：「まだ会社モデルがありません」が出て、札とタブは出ない", async ({ page }) => {
  await mock(page, { model: () => ok(NONE) });
  await open(page);
  await expect(page.getByText("まだ会社モデルがありません", { exact: true })).toBeVisible(WAIT);
  await expect(h1(page)).toHaveText("会社モデル");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
  await expect(core(page)).toHaveCount(0);
});

test("K2020-UI-004 層が無い会社（1 人）：「会社（あなた）」と「あなた」と自分の AI の箱が出て、札 4 枚は出ない", async ({ page }) => {
  await mock(page, { model: () => ok(SOLO) });
  await open(page);
  await expect(page.getByText("会社（あなた）", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByText("あなた", { exact: true })).toBeVisible();
  await expect(page.getByText("高本のAI", { exact: true })).toBeVisible();
  await expect(page.getByText("受注 10件", { exact: true })).toBeVisible();
  await expect(
    page.getByText("人を招くと「層」が増え、目標は層ごとに配れるようになります。", { exact: true }),
  ).toBeVisible();
  await expectCards(page, false);
});

test("K2020-UI-005 AI が止まっている：帯「AI は止まっています」が出て、自分の AI の箱は出ない。定義の箱と札は出る", async ({ page }) => {
  await mock(page, { status: () => ok(status("down")) });
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByText("第 3 版で変わったのは、台帳の形「案件」です。", { exact: true })).toHaveCount(0);
  await expectCards(page, true);
});

test("K2020-UI-006 口が 403：正本 E-PAGE-002 の文「この画面を見る権限がありません」が出て、定義の箱も札もタブも出ない", async ({
  page,
}) => {
  await mock(page, { model: () => fail(403, "forbidden", "FORBIDDEN") });
  await open(page);
  const box = page.locator('[data-state="error"][data-code="E-PAGE-002"]');
  await expect(box).toBeVisible(WAIT);
  await expect(box).toContainText("この画面を見る権限がありません");
  await expect(core(page)).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
});

test("K2020-UI-007 口が 503 E-PAGE-003：正本の文「Kaname の調子が悪くなっています」が出て、作った数を出さない", async ({ page }) => {
  await mock(page, { model: () => fail(503, "unavailable", "E-PAGE-003") });
  await open(page);
  const box = page.locator('[data-state="error"][data-code="E-PAGE-003"]');
  await expect(box).toBeVisible(WAIT);
  await expect(box).toContainText("Kaname の調子が悪くなっています");
  await expect(core(page)).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
});

test("K2020-UI-008 口の答えを待つ間：定義の箱も札も出さず、答えが返ったら出る", async ({ page }) => {
  const m = await mock(page);
  const release = m.hold();
  await open(page);
  await expect.poll(() => m.n.model, WAIT).toBe(1);
  await expect(core(page)).toHaveCount(0);
  await expectCards(page, false);
  await expect(page.getByText("まだ会社モデルがありません", { exact: true })).toHaveCount(0);
  release();
  await expect(core(page)).toBeVisible(WAIT);
  await expectCards(page, true);
  expect(m.n.model).toBe(1);
});

test("K2020-UI-009 脇の口が落ちても頁は出る：自分の AI の口が 500 なら箱の名前は「あなたのAI」・稼働状況の口が 500 なら帯は出ない", async ({
  page,
}) => {
  await mock(page, {
    clone: () => fail(500, "server_error", "INTERNAL"),
    status: () => fail(500, "server_error", "INTERNAL"),
  });
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(page.getByText("あなたのAI", { exact: true })).toBeVisible();
  await expect(page.getByText("第 3 版で変わったのは、台帳の形「案件」です。", { exact: true })).toBeVisible();
  await expect(page.getByText("AI は止まっています", { exact: true })).toHaveCount(0);
  await expectCards(page, true);
});

for (const width of [375, 768, 1440]) {
  test(`K2020-UI-010 幅 ${width}：全体と版の履歴のどちらでも横のはみ出しが 0`, async ({ page }) => {
    await mock(page);
    await open(page, width);
    await expect(core(page)).toBeVisible(WAIT);
    expect(await overflowX(page)).toBe(0);
    await tab(page, "版の履歴 3").click();
    await expect(page.getByRole("table", { name: "版の履歴（会社モデル全体）" })).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}

test("K2020-UI-011 行き先：目標の画面の道がまだ無い間は目標の札をリンクにしない。組織の「2 人 を見る」は /members に移る", async ({
  page,
}) => {
  await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  const goalLink = page.getByRole("link", { name: "2 件 を見る", exact: true });
  if (isBuilt("/goals")) await expect(goalLink).toHaveAttribute("href", "/goals");
  else {
    await expect(goalLink).toHaveCount(0);
    await expect(page.getByText("2 件", { exact: true })).toBeVisible();
  }
  const rule = page.getByRole("link", { name: "2 ページ を見る", exact: true });
  await expect(rule).toHaveAttribute("href", "/knowledge");
  await page.getByRole("link", { name: "2 人 を見る", exact: true }).click();
  await expect(page).toHaveURL(/\/members$/, WAIT);
});
