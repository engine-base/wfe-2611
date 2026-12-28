// 会社モデル /company-model の画面の試験 2 本（k2020-company-model.spec.ts・k2048-company-model-ws.spec.ts）が読む道具：口の答えの見本・網の手前の差し替え・開く・当て所。
import { expect, type Page, type Route } from "@playwright/test";
import { loginAs } from "../_lib/api";

const ROUTE = "/company-model";
export const WS = "QA モデル社";
export const WAIT = { timeout: 15_000 };
type Reply = { status: number; body: unknown };
export const ok = (data: unknown, meta?: unknown): Reply => ({
  status: 200,
  body: meta === undefined ? { data } : { data, meta },
});
export const fail = (status: number, error: string, code: string): Reply => ({ status, body: { error, code } });

const TAKAMOTO = { id: "0193c5a0-0000-7000-8000-000000000a01", name: "高本 聖斗" };
const u = (n: number) => `0193c5a0-0000-7000-8000-0000000020${String(n).padStart(2, "0")}`;
export const SAVED_V2 = {
  id: u(50),
  name: `${WS} の定義（第 2 版）`,
  source: "company",
  is_base: false,
  version_no: 2,
  saved_at: "2026-12-08T03:00:00.000Z",
};
export const SAVED_V3 = {
  ...SAVED_V2,
  id: u(51),
  name: `${WS} の定義（第 3 版）`,
  version_no: 3,
  saved_at: "2026-12-10T04:00:00.000Z",
};
export const MODEL = {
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
export const NONE = {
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
export const SOLO = {
  ...MODEL,
  layers: [],
  parts: {
    ...MODEL.parts,
    org: { members: 1, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 0, ais: ["高本 聖斗"], ais_more: 0 },
  },
};
const CLONE = { name: "高本", full_name: "高本 聖斗", since: "2026-12-01", pc: { state: "none", label: null } };
export const status = (runs: "normal" | "degraded" | "down") => ({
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
export async function mock(page: Page, o: Partial<Record<Key, () => Reply>> = {}): Promise<Mock> {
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
/** ログインして会社モデルの頁を開く */
export async function openModel(page: Page, token: string, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  await loginAs(page, token);
  await page.goto(ROUTE);
}
export const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
export const core = (page: Page) => page.getByText(`${WS} の定義`, { exact: true });
export const CARDS = ["目標", "台帳の形", "くり返すチケット", "スキル", "組織", "決まり（ナレッジ）", "記憶とナレッジ"];
export const RECENT = "第 3 版で変わったのは 1 か所です。台帳の形「案件」。";
export const UNREADABLE = "読めませんでした。開き直してください";
export const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
export const templates = (page: Page) => page.getByRole("table", { name: "テンプレ（定義の写し）" });
export const saveButton = (page: Page) =>
  page.getByRole("button", { name: "自社のいまの定義 をテンプレとして保存する" });
export const savedToast = (page: Page) =>
  page.getByRole("status").filter({ hasText: "自社のいまの定義 をテンプレとして保存しました" });
export const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 札 7 枚が出ている（題が見える）か、1 枚も出ていない（件数の字がどこにも無い）か */
export async function expectCards(page: Page, shown: boolean): Promise<void> {
  if (!shown) {
    await expect(page.getByText(/^\d+ (層|件|台帳|つ|人|ページ)( を見る)?$/)).toHaveCount(0);
    return;
  }
  for (const name of CARDS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible(WAIT);
}
export async function openTemplates(page: Page, label = "テンプレ 2"): Promise<void> {
  await expect(core(page)).toBeVisible(WAIT);
  await tab(page, label).click();
  await expect(templates(page)).toBeVisible();
}
