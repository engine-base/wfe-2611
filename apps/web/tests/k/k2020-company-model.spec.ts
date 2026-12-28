// K-2020「会社モデル /company-model を本物の口につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K2020-UI-001〜015）は 11_tickets/K-2020.md の表と 1 対 1。
//   ログイン・外枠・役は本物（signupViaApi＝会社を作った管理者）。頁が呼ぶ 6 つの口だけを網の手前（page.route）で差し替える：
//     getCompanyModel（GET /api/v1/company-model）・saveCompanyModelTemplate（POST /api/v1/company-model/templates）・
//     getMyClone（GET /api/v1/clones/me）・getServiceStatusForMember（GET /api/v1/service-status）・
//     listMySkills（GET /api/v1/me/skills・K-2021）・listTicketRepeats（GET /api/v1/ticket-repeats・K-2022）。
//   見た目の部品は下絵と同じ apps/web/features/V2/company-model/views.tsx の CompanyModelView。本人の Bridge（127.0.0.1:38617）には届かせない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";

const ROUTE = "/company-model";
const WS = "QA モデル社";
const WAIT = { timeout: 15_000 };
type Reply = { status: number; body: unknown };
const ok = (data: unknown, meta?: unknown): Reply => ({
  status: 200,
  body: meta === undefined ? { data } : { data, meta },
});
const fail = (status: number, error: string, code: string): Reply => ({ status, body: { error, code } });

const TAKAMOTO = { id: "0193c5a0-0000-7000-8000-000000000a01", name: "高本 聖斗" };
const u = (n: number) => `0193c5a0-0000-7000-8000-0000000020${String(n).padStart(2, "0")}`;
const SAVED_V2 = {
  id: u(50),
  name: `${WS} の定義（第 2 版）`,
  source: "company",
  is_base: false,
  version_no: 2,
  saved_at: "2026-12-08T03:00:00.000Z",
};
const SAVED_V3 = {
  ...SAVED_V2,
  id: u(51),
  name: `${WS} の定義（第 3 版）`,
  version_no: 3,
  saved_at: "2026-12-10T04:00:00.000Z",
};
const MODEL = {
  workspace: { name: WS },
  version: { no: 3, changed_on: "2026-12-10" },
  layers: [
    { id: u(1), label: "会社", order_no: 1 },
    { id: u(2), label: "グループ", order_no: 2 },
  ],
  parts: {
    goal: {
      count: 2,
      depth: 2,
      unallocated: 0,
      top: [{ id: u(10), name: "受注", target_value: "10", unit: "件", progress_pct: null }],
    },
    ledger: {
      count: 1,
      rows: [
        {
          id: u(20),
          name: "案件",
          stages: 3,
          records: 2,
          by_stage: [
            { label: "引合", count: 2 },
            { label: "提案", count: 0 },
            { label: "受注", count: 0 },
          ],
        },
      ],
    },
    org: {
      members: 2,
      invited: 1,
      admins: ["高本 聖斗"],
      others: [
        { name: "佐藤 花子", invited: false },
        { name: "鈴木 一郎", invited: true },
      ],
      others_more: 0,
      ais: ["高本 聖斗", "佐藤 花子"],
      ais_more: 0,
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
    memory: { count: 6, company: 1, group: 1, personal: 2, ai: 1, pending: 1, recent: ["京蟻は税込を先に"] },
  },
  changed: { goal: { no: 2, count: 1 }, ledger: { no: 3, count: 1 } },
  versions: [
    { no: 3, date: "2026-12-10", changes: [{ part: "ledger", count: 1, names: ["案件"] }], by: [TAKAMOTO] },
    { no: 2, date: "2026-12-08", changes: [{ part: "goal", count: 1, names: ["受注"] }], by: [TAKAMOTO] },
    { no: 1, date: "2026-12-04", changes: [{ part: "goal", count: 1, names: ["受注"] }], by: [] },
  ],
  templates: [SAVED_V2],
};
const NONE = {
  ...MODEL,
  version: { no: 0, changed_on: null },
  changed: {},
  versions: [],
  templates: [],
  parts: {
    ...MODEL.parts,
    goal: { count: 0, depth: 0, unallocated: 0, top: [] },
    ledger: { count: 0, rows: [] },
  },
};
const SOLO = {
  ...MODEL,
  layers: [],
  parts: {
    ...MODEL.parts,
    org: { members: 1, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 0, ais: ["高本 聖斗"], ais_more: 0 },
  },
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
const skill = (n: number, name: string, out: "none" | "approval") => ({
  id: u(60 + n),
  key: `skill-${n}`,
  name,
  summary: "",
  does: "",
  out,
  service: null,
  version: 1,
  released_at: null,
  in_use: true,
  workspace_off: false,
});
const SKILLS = [skill(1, "チケットを作る", "none"), skill(2, "メールを送る", "approval")];
const repeat = (n: number, title: string, time: string) => ({
  ticket_id: u(70 + n),
  number: n,
  title,
  unit: "daily",
  weekdays: [],
  month_day: "1",
  interval_n: 1,
  interval_unit: "day",
  time,
  paused: false,
  next_kind: "at",
  next_run_at: "2026-12-11T21:00:00.000Z",
});
const REPEATS = [repeat(1, "発注ナビの案件を探す", "06:00"), repeat(2, "請求書を当日に出す", "06:30")];

type Key = "model" | "clone" | "status" | "skills" | "repeats" | "save";
interface Mock {
  reply: Record<Key, () => Reply>;
  /** 口ごとの呼ばれた回数 */
  n: Record<Key, number>;
  /** 保存する口のほかに /api/v1 へ出た、読む以外（GET でない）の要求 */
  writes: string[];
  /** その口の答えを止める（返した関数を呼ぶと流れる） */
  hold: (key: Key) => () => void;
}
const PATHS: Record<string, Key> = {
  "GET /api/v1/company-model": "model",
  "POST /api/v1/company-model/templates": "save",
  "GET /api/v1/clones/me": "clone",
  "GET /api/v1/service-status": "status",
  "GET /api/v1/me/skills": "skills",
  "GET /api/v1/ticket-repeats": "repeats",
};
async function mock(page: Page, o: Partial<Record<Key, () => Reply>> = {}): Promise<Mock> {
  const gates = new Map<Key, Promise<void>>();
  const m: Mock = {
    reply: {
      model: () => ok(MODEL),
      clone: () => ok(CLONE),
      status: () => ok(status("normal")),
      skills: () => ok(SKILLS, { count: SKILLS.length, using: SKILLS.length, can_manage: true }),
      repeats: () => ok(REPEATS, { count: REPEATS.length, limit: 500 }),
      save: () => ok(SAVED_V3),
      ...o,
    },
    n: { model: 0, clone: 0, status: 0, skills: 0, repeats: 0, save: 0 },
    writes: [],
    hold: (key) => {
      let open = () => {};
      gates.set(key, new Promise<void>((r) => (open = r)));
      return () => open();
    },
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\//, async (route, req) => {
    const path = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") return route.fallback();
    const key = PATHS[`${req.method()} ${path}`];
    if (!key) {
      if (req.method() !== "GET") m.writes.push(`${req.method()} ${path}`);
      return route.fallback();
    }
    m.n[key] += 1;
    const gate = gates.get(key);
    if (gate) await gate;
    return send(route, m.reply[key]());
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
const CARDS = ["目標", "台帳の形", "くり返すチケット", "スキル", "組織", "決まり（ナレッジ）", "記憶とナレッジ"];
const RECENT = "第 3 版で変わったのは 1 か所です。台帳の形「案件」。";
const UNREADABLE = "読めませんでした。開き直してください";
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const templates = (page: Page) => page.getByRole("table", { name: "テンプレ（定義の写し）" });
const saveButton = (page: Page) => page.getByRole("button", { name: "自社のいまの定義 をテンプレとして保存する" });
const savedToast = (page: Page) =>
  page.getByRole("status").filter({ hasText: "自社のいまの定義 をテンプレとして保存しました" });
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 札 7 枚が出ている（題が見える）か、1 枚も出ていない（件数の字がどこにも無い）か */
async function expectCards(page: Page, shown: boolean): Promise<void> {
  if (!shown) {
    await expect(page.getByText(/^\d+ (層|件|台帳|つ|人|ページ)( を見る)?$/)).toHaveCount(0);
    return;
  }
  for (const name of CARDS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible(WAIT);
}
async function openTemplates(page: Page, label = "テンプレ 2"): Promise<void> {
  await expect(core(page)).toBeVisible(WAIT);
  await tab(page, label).click();
  await expect(templates(page)).toBeVisible();
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS);
});

test("K2020-UI-001 管理者が /company-model を開く：見出し「会社モデル」が 1 つ・定義の箱・札 7 枚・タブ 3 つ・読む口は 1 回ずつ・書く口は呼ばない", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(h1(page)).toHaveCount(1);
  await expect(h1(page)).toHaveText("会社モデル");
  await expect(page.getByText("会社モデル · 第 3 版 · 12/10", { exact: true })).toBeVisible();
  await expectCards(page, true);
  await expect(page.getByText("3 段階 · 2 件（引合 2）", { exact: true })).toBeVisible();
  await expect(page.getByText("佐藤 花子 · 鈴木 一郎（招待中）", { exact: true })).toBeVisible();
  await expect(page.getByText("高本のAI · 佐藤のAI", { exact: true })).toBeVisible();
  await expect(page.getByText("メールを送る", { exact: true })).toBeVisible();
  await expect(page.getByText("承認が要る", { exact: true })).toBeVisible();
  await expect(page.getByText("発注ナビの案件を探す", { exact: true })).toBeVisible();
  await expect(page.getByText("06:00 ／ 06:30", { exact: true })).toBeVisible();
  await expect(page.getByText("京蟻は税込を先に", { exact: true })).toBeVisible();
  await expect(page.getByText("第 3 版で変更", { exact: true })).toBeVisible();
  await expect(page.getByText(RECENT, { exact: true })).toBeVisible();
  for (const name of ["全体", "版の履歴 3", "テンプレ 2"]) await expect(tab(page, name)).toBeVisible();
  await expect(tab(page, "全体")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => [m.n.model, m.n.clone, m.n.skills, m.n.repeats, m.n.save], WAIT).toEqual([1, 1, 1, 1, 0]);
  await expect.poll(() => m.n.status).toBeGreaterThanOrEqual(1);
  expect(m.writes).toEqual([]);
});

test("K2020-UI-002 タブを替える：版の履歴は表に 3 行・テンプレは保存した写しと「自社のいまの定義」の 2 行と注・口は呼び直さない", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await tab(page, "版の履歴 3").click();
  const table = page.getByRole("table", { name: "版の履歴（会社モデル全体）" });
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.locator("tbody tr").first()).toContainText("第 3 版");
  await expect(table.locator("tbody tr").first()).toContainText("12/10");
  await expect(table.locator("tbody tr").first()).toContainText("台帳の形「案件」");
  await expect(table.locator("tbody tr").first()).toContainText("高本 聖斗");
  await expect(table.locator("tbody tr").last()).toContainText("—");
  await tab(page, "テンプレ 2").click();
  const rows = templates(page).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(`${WS} の定義（第 2 版）`);
  await expect(rows.first()).toContainText("第 2 版の写し");
  await expect(rows.first()).toContainText("保存した写し");
  await expect(rows.last()).toContainText("自社のいまの定義");
  await expect(rows.last()).toContainText("第 3 版の写し");
  await expect(saveButton(page)).toBeVisible();
  await expect(page.getByText(/テンプレは勝手には共有されません/)).toBeVisible();
  await tab(page, "全体").click();
  await expect(core(page)).toBeVisible();
  await expect.poll(() => m.n.model).toBe(1);
  expect(m.n.save).toBe(0);
  expect(m.writes).toEqual([]);
});

test("K2020-UI-003 目標も台帳の形も無い会社：「まだ会社モデルがありません」が出て、札とタブは出ない", async ({
  page,
}) => {
  await mock(page, { model: () => ok(NONE) });
  await open(page);
  await expect(page.getByText("まだ会社モデルがありません", { exact: true })).toBeVisible(WAIT);
  await expect(h1(page)).toHaveText("会社モデル");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectCards(page, false);
  await expect(core(page)).toHaveCount(0);
});

test("K2020-UI-004 層が無い会社（1 人）：「会社（あなた）」と「あなた」と自分の AI の箱が出て、札 7 枚は出ない", async ({
  page,
}) => {
  await mock(page, { model: () => ok(SOLO) });
  await open(page);
  await expect(page.getByText("会社（あなた）", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByText("あなた", { exact: true })).toBeVisible();
  await expect(page.getByText("高本のAI", { exact: true })).toBeVisible();
  await expect(page.getByText("受注 10件", { exact: true })).toBeVisible();
  await expect(page.getByText("チケットを作る · メールを送る", { exact: true })).toBeVisible();
  await expect(
    page.getByText("人を招くと「層」が増え、目標は層ごとに配れるようになります。", { exact: true }),
  ).toBeVisible();
  await expectCards(page, false);
});

test("K2020-UI-005 AI が止まっている：帯「AI は止まっています」が出て、自分の AI の箱は出ない。定義の箱と札は出る", async ({
  page,
}) => {
  await mock(page, { status: () => ok(status("down")) });
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible(WAIT);
  await expect(page.getByText(RECENT, { exact: true })).toHaveCount(0);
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

test("K2020-UI-007 口が 503 E-PAGE-003：正本の文「Kaname の調子が悪くなっています」が出て、作った数を出さない", async ({
  page,
}) => {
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
  const release = m.hold("model");
  await open(page);
  await expect.poll(() => m.n.model, WAIT).toBe(1);
  await expect(core(page)).toHaveCount(0);
  await expectCards(page, false);
  await expect(page.getByText("まだ会社モデルがありません", { exact: true })).toHaveCount(0);
  release();
  await expect(core(page)).toBeVisible(WAIT);
  await expectCards(page, true);
  await expect.poll(() => m.n.model).toBe(1);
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
  await expect(page.getByText(RECENT, { exact: true })).toBeVisible();
  await expect(page.getByText("AI は止まっています", { exact: true })).toHaveCount(0);
  await expectCards(page, true);
});

for (const width of [375, 768, 1440]) {
  test(`K2020-UI-010 幅 ${width}：全体・版の履歴・テンプレのどれでも横のはみ出しが 0`, async ({ page }) => {
    await mock(page);
    await open(page, width);
    await expect(core(page)).toBeVisible(WAIT);
    expect(await overflowX(page)).toBe(0);
    await tab(page, "版の履歴 3").click();
    await expect(page.getByRole("table", { name: "版の履歴（会社モデル全体）" })).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    await tab(page, "テンプレ 2").click();
    await expect(templates(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}

test("K2020-UI-011 行き先：目標の画面の道がまだ無い間は目標の札をリンクにしない。組織の「2 人 を見る」は /members に移る", async ({
  page,
}) => {
  await mock(page);
  await open(page);
  await expect(core(page)).toBeVisible(WAIT);
  const goalLink = page.getByRole("link", { name: "2 層 を見る", exact: true });
  if (isBuilt("/goals")) await expect(goalLink).toHaveAttribute("href", "/goals");
  else {
    await expect(goalLink).toHaveCount(0);
    await expect(page.getByText("2 層", { exact: true })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "2 ページ を見る", exact: true })).toHaveAttribute("href", "/knowledge");
  await expect(page.getByRole("link", { name: "6 件 を見る", exact: true })).toHaveAttribute("href", "/ai/talk");
  await page.getByRole("link", { name: "2 人 を見る", exact: true }).click();
  await expectArrived(page, /\/members$/, WAIT);
});

test("K2020-UI-012 「保存する」を押す：保存する口が 1 回・知らせが出て、読み直した表に保存した行が増える", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await openTemplates(page);
  await expect.poll(() => m.n.model, WAIT).toBe(1);
  // 口の答えを替える前に、前の頼みが着いている（上の poll）。この後の読み直しは保存した行が 1 つ増えた答え
  m.reply.model = () => ok({ ...MODEL, templates: [SAVED_V3, SAVED_V2] });
  await saveButton(page).click();
  await expect(savedToast(page)).toBeVisible(WAIT);
  await expect.poll(() => [m.n.save, m.n.model], WAIT).toEqual([1, 2]);
  await expect(tab(page, "テンプレ 3")).toBeVisible(WAIT);
  const rows = templates(page).locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText(`${WS} の定義（第 3 版）`);
  await expect(rows.last()).toContainText("自社のいまの定義");
  await expect.poll(() => m.n.skills).toBe(1);
  await expect.poll(() => m.n.repeats).toBe(1);
  expect(m.writes).toEqual([]);
});

for (const c of [
  { name: "503 E-PAGE-003", reply: fail(503, "unavailable", "E-PAGE-003"), text: "Kaname の調子が悪くなっています" },
  { name: "403", reply: fail(403, "forbidden", "FORBIDDEN"), text: "この画面を見る権限がありません" },
]) {
  test(`K2020-UI-013 「保存する」が ${c.name}：知らせに正本の文・表は 2 行のまま・読み直さない・また押せる`, async ({
    page,
  }) => {
    const m = await mock(page, { save: () => c.reply });
    await open(page);
    await openTemplates(page);
    await saveButton(page).click();
    await expect(page.getByText(c.text).first()).toBeVisible(WAIT);
    await expect.poll(() => m.n.save, WAIT).toBe(1);
    await expect(savedToast(page)).toHaveCount(0);
    await expect(templates(page).locator("tbody tr")).toHaveCount(2);
    await expect(tab(page, "テンプレ 2")).toBeVisible();
    await expect.poll(() => m.n.model).toBe(1);
    await expect(saveButton(page)).toBeEnabled();
  });
}

test("K2020-UI-014 2 回押し：答えを待つ間はボタンが押せず、保存する口は 1 回だけ・知らせは 1 つ", async ({ page }) => {
  const m = await mock(page);
  const release = m.hold("save");
  await open(page);
  await openTemplates(page);
  await saveButton(page).click();
  await expect.poll(() => m.n.save, WAIT).toBe(1);
  await expectDisabled(saveButton(page), WAIT);
  await saveButton(page).click({ force: true });
  release();
  await expect(savedToast(page)).toHaveCount(1, WAIT);
  await expect(saveButton(page)).toBeEnabled(WAIT);
  await expect.poll(() => m.n.save).toBe(1);
});

for (const c of [
  {
    key: "skills" as const,
    name: "スキルの口が 403",
    reply: fail(403, "forbidden", "FORBIDDEN"),
    still: "発注ナビの案件を探す",
  },
  {
    key: "repeats" as const,
    name: "くり返すチケットの口が 500",
    reply: fail(500, "server_error", "INTERNAL"),
    still: "メールを送る",
  },
]) {
  test(`K2020-UI-015 ${c.name}：その札だけ「読めませんでした」・ほかの札は値が出る`, async ({ page }) => {
    await mock(page, { [c.key]: () => c.reply });
    await open(page);
    await expect(core(page)).toBeVisible(WAIT);
    await expect(page.getByText(UNREADABLE, { exact: true })).toHaveCount(1, WAIT);
    await expect(page.getByText(c.still, { exact: true })).toBeVisible();
    await expect(page.getByText("3 段階 · 2 件（引合 2）", { exact: true })).toBeVisible();
    await expect(page.getByText("京蟻は税込を先に", { exact: true })).toBeVisible();
    for (const name of CARDS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  });
}
