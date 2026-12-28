// K-2053 目標の 3 画面（/goals・/goals/:id/allocation・/goals/:id/edit）の試験の道具：口を網の手前で差し替え、届いた書き込みを残す。
//   見本は k2053-goals-sample.ts。答えは m.board などを書き替えると次の読みから替わる。口の決まりそのものは口の試験（apps/api/test/features/V2/goals-*.test.ts）が見る
import { expect, type Locator, type Page } from "@playwright/test";
import type { GoalAllocation, GoalBoard, GoalRevision, GoalTrend } from "@/features/V2/goals/answer";
import { ALLOCATION, BOARD, REVISION, ROOT, TREND, gid } from "./k2053-goals-sample";
import { WS, shellReply } from "./shell-answer";

export const WAIT = { timeout: 15_000 };
export const NEW_GOAL = gid(60);
export type Reply = { status: number; body: unknown };
export const reply = (data: unknown, status = 200): Reply => ({ status, body: { data } });
export const refuse = (status: number, code: string): Reply => ({ status, body: { error: "conflict", code } });
export interface Sent {
  op: string;
  body: unknown;
}
export interface GoalsMock {
  roleId: string;
  board: GoalBoard;
  trend: GoalTrend;
  allocation: GoalAllocation;
  revision: GoalRevision;
  /** 読む口を断る時の答え */
  down: Reply | null;
  /** 書く口の答え。null なら通る */
  answer: (s: Sent) => Reply | null;
  /** 届いた書き込み（例 "POST /goals"） */
  sent: Sent[];
  /** 読んだ道 */
  read: string[];
  /** 読む口の答えを止める（返した関数で流す） */
  hold: () => () => void;
}
const paths = {
  allocation: `/goals/${ROOT}/allocation`,
  edit: `/goals/${ROOT}/edit`,
};
export const PATHS = { goals: "/goals", ...paths };

export async function mockGoals(page: Page, o: Partial<GoalsMock> = {}): Promise<GoalsMock> {
  let gate: Promise<void> | null = null;
  const m: GoalsMock = {
    roleId: "owner",
    board: BOARD,
    trend: TREND,
    allocation: ALLOCATION,
    revision: REVISION,
    down: null,
    answer: () => null,
    sent: [],
    read: [],
    hold: () => {
      let open = (): void => undefined;
      gate = new Promise<void>((r) => (open = r));
      return () => {
        gate = null;
        open();
      };
    },
    ...o,
  };
  const readOf = (path: string, query: URLSearchParams): Reply | null => {
    if (path === "/goals") return reply(m.board);
    if (path.endsWith("/trend")) return reply({ ...m.trend, goal_id: path.split("/")[2] });
    if (path === paths.allocation) return reply(m.allocation);
    if (path !== `/goals/${ROOT}/revision`) return null;
    const target = query.get("target");
    if (target === null) return reply(m.revision);
    const to = Number(target);
    return reply({ ...m.revision, target: to, cascade: m.revision.cascade.map((c) => ({ ...c, to })) });
  };
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS}`);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route, req) => {
    const url = new URL(req.url());
    const path = url.pathname.replace("/api/v1", "");
    const give = (r: Reply) =>
      route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    if (path === "/shell") return give(shellReply({ roleId: m.roleId }));
    if (req.method() === "GET") {
      const r = readOf(path, url.searchParams);
      if (!r) return give(refuse(404, "NOT_FOUND"));
      m.read.push(`${path}${url.search}`);
      if (gate) await gate;
      return give(m.down ?? r);
    }
    const sent: Sent = { op: `${req.method()} ${path}`, body: req.postDataJSON() };
    m.sent.push(sent);
    return give(m.answer(sent) ?? (sent.op === "POST /goals" ? reply({ id: NEW_GOAL }, 201) : reply({})));
  });
  return m;
}

export async function openAt(page: Page, path: string, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  const res = await page.goto(path);
  expect(res?.status()).toBe(200);
}
export const h1 = (page: Page): Locator => page.getByRole("heading", { level: 1 });
export const left = (page: Page): Locator => page.getByRole("navigation", { name: "メニュー", exact: true });
export const group = (root: Locator): Locator => root.getByRole("button", { name: "目標", exact: true });
export const inside = (root: Locator): Locator => root.getByRole("list", { name: "目標の中", exact: true });
export const tab = (page: Page, name: string | RegExp): Locator =>
  page.getByRole("tab", typeof name === "string" ? { name, exact: true } : { name });
export const button = (root: Page | Locator, name: string): Locator => root.getByRole("button", { name, exact: true });
export const dialog = (page: Page, name: string): Locator => page.getByRole("dialog", { name, exact: true });
export const confirm = (page: Page): Locator => page.getByRole("alertdialog");
export const box = (root: Page | Locator, name: string | RegExp): Locator =>
  root.getByRole("textbox", typeof name === "string" ? { name, exact: true } : { name });
export const toast = (page: Page, text: string): Locator =>
  page.getByRole("region", { name: "知らせ" }).getByText(text).first();
export const pane = (page: Page, title: string): Locator =>
  page.getByRole("complementary", { name: `選んだ行：${title}`, exact: true });
export const treeRow = (page: Page, title: string): Locator =>
  page.locator("button.k-v2tree-main").filter({ has: page.getByText(title, { exact: true }) });
/** 選ぶ欄で 1 つ選ぶ */
export async function choose(page: Page, root: Locator, field: string, option: string): Promise<void> {
  await root.getByRole("combobox", { name: field, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
const KEPT = "data-k2053";
/** 要素に印を置く（作り直されるか、頁を読み直すと消える） */
export const mark = async (...ls: Locator[]): Promise<void> => {
  for (const l of ls) await l.evaluate((e, k) => e.setAttribute(k, "1"), KEPT);
};
export const expectKept = async (...ls: Locator[]): Promise<void> => {
  for (const l of ls) await expect(l).toHaveAttribute(KEPT, "1");
};
export const wide = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
