// 端から端の試験（K-2068）の担当 e2e-2 の道具：目標・仮説・ふりかえり・台帳・会話の試験で使う、選び方と下ごしらえ。
//   下ごしらえは本物の口（人のログインの印）だけ。口の作り物（page.route で答えを替える物）は使わない。
//   偽の CLI は「JSON だけを返す」仕事のための物（e2e-2-claude.mjs）で、Bridge の輪・口・DB は本物を通す
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { startAgentBridge, type AgentBridge } from "./agent-bridge";
import { API, admin, hideRealBridge, loginAs } from "./api";
import { boxOf } from "./agent-talk";
import { showDock } from "./dock";
import { ownIp, type Newcomer } from "./newcomer";
import { asPerson, pairedPc } from "./prep";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..");
const NET = 72;

// ---------------------------------------------------------------- 押す人の手
/** PC の形と iPhone の形が同じ流れを通る。iPhone の形なら指で触る */
export interface Hand {
  page: Page;
  phone: boolean;
}
export const press = (h: Hand, l: Locator): Promise<void> => (h.phone ? l.tap() : l.click());
/** 左のメニュー。iPhone の形では、下のタブの「メニュー」で開く面 */
export async function menuOf({ page, phone }: Hand): Promise<Locator> {
  if (!phone) return page.getByRole("navigation", { name: "メニュー", exact: true });
  await button(page.getByRole("navigation", { name: "下のタブ", exact: true }), "メニュー").tap();
  const all = page.locator("#k-sheet");
  await expect(all).toBeVisible();
  return all;
}

// ---------------------------------------------------------------- 選び方
export const button = (root: Page | Locator, name: string): Locator => root.getByRole("button", { name, exact: true });
export const dialog = (page: Page, name: string): Locator => page.getByRole("dialog", { name, exact: true });
export const confirm = (page: Page): Locator => page.getByRole("alertdialog");
export const tab = (page: Page, name: string | RegExp): Locator =>
  page.getByRole("tab", typeof name === "string" ? { name, exact: true } : { name });
export const toast = (page: Page, text: string): Locator =>
  page.getByRole("region", { name: "知らせ" }).getByText(text).first();
/** 目標の木の行（題がちょうど同じ物）と、選んだ行の右の面 */
export const treeRow = (page: Page, title: string): Locator =>
  page.locator("button.k-v2tree-main").filter({ has: page.getByText(title, { exact: true }) });
export const pane = (page: Page, title: string): Locator =>
  page.getByRole("complementary", { name: `選んだ行：${title}`, exact: true });
/** 選ぶ欄で 1 つ選ぶ */
export async function choose(page: Page, root: Locator, field: string | RegExp, option: string | RegExp) {
  const one = (name: string | RegExp) => (typeof name === "string" ? { name, exact: true } : { name });
  await root.getByRole("combobox", one(field)).click();
  await page.getByRole("option", one(option)).click();
}
/** 日付の欄で、早見の 1 つ（今日・明日・1 週間後・月末）を選ぶ */
export async function quickDay(page: Page, root: Locator, field: string, quick: string): Promise<void> {
  await root.getByRole("button", { name: new RegExp(`^${field}`) }).click();
  const pop = page.getByRole("dialog", { name: `${field}を選ぶ`, exact: true });
  await pop.getByRole("button", { name: new RegExp(`^${quick}`) }).click();
  await expect(pop).toHaveCount(0);
}

// ---------------------------------------------------------------- 人
/** 同じ会社の別の人の画面。閉じるのは呼んだ側（close） */
export async function pageOf(browser: Browser, token: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ownIp(ctx, NET);
  const page = await ctx.newPage();
  await hideRealBridge(page);
  await loginAs(page, token);
  return page;
}

// ---------------------------------------------------------------- 下ごしらえ（本物の口）
type Body = Record<string, unknown>;
async function made(page: Page, me: Newcomer, path: string, body: Body): Promise<string> {
  const r = await asPerson(page, me.token, "POST", path, body);
  if (r.status !== 201) throw new Error(`POST ${path} が ${r.status}（${r.code ?? "code なし"}）`);
  return String(r.data?.["id"] ?? "");
}
export async function rootScope(me: Newcomer): Promise<string> {
  const [s] = await admin<{ s: string }>("select scope_id as s from members where id = $1", [me.memberId]);
  return s!.s;
}
/** グループを 1 つ作る。prefix はチケットの番号の頭（英大文字） */
export const makeGroup = (page: Page, me: Newcomer, name: string, prefix: string): Promise<string> =>
  made(page, me, "/scopes", { name, ticket_prefix: prefix });
/** 目標を 1 本作る（実績は人が入れる・足していく形） */
export const makeGoal = (page: Page, me: Newcomer, body: Body): Promise<string> =>
  made(page, me, "/goals", { actual_from: "manual", entry_mode: "add", ...body });
export const makeEntry = (page: Page, me: Newcomer, goal: string, on: string, value: number): Promise<string> =>
  made(page, me, `/goals/${goal}/entries`, { occurred_on: on, value });

// ---------------------------------------------------------------- 「JSON だけを返す」仕事に答える、偽の CLI
/** 本物の Bridge の輪を回し、CLI だけを e2e-2-claude.mjs に差し替える（agent-bridge.ts は会話用の偽物を差すので、始めた後に替える） */
export async function startJsonBridge(token: string): Promise<AgentBridge> {
  const bridge = await startAgentBridge(token);
  const mine = join(HERE, "e2e-2-claude.mjs");
  process.env["KANAME_CLAUDE_BIN"] = mine;
  const runner = createRequire(join(ROOT, "apps/bridge/dist/loop.js"))("./runner.js") as {
    forgetClaude: () => void;
    findClaude: () => Promise<string | null>;
  };
  // 輪が前の CLI を探している途中だと、その答えが後から覚えに入る。差し替わるまで忘れ直す
  await expect
    .poll(
      async () => {
        const now = await runner.findClaude();
        if (now !== mine) runner.forgetClaude();
        return now;
      },
      { message: "CLI が試験の偽物に替わる" },
    )
    .toBe(mine);
  return bridge;
}
/** 会話用の偽の CLI で、本物の Bridge の輪を回す。端末の印を持つ iPhone の形の人は、画面の中からつなぐ（_lib/prep.ts の pairedPc） */
export async function startTalkBridge(h: Hand, me: Newcomer): Promise<Pick<AgentBridge, "stop">> {
  if (!h.phone) return startAgentBridge(me.token);
  const pc = await pairedPc(h.page, me.token, "端から端の試験の PC");
  process.env["KANAME_CLAUDE_BIN"] = join(ROOT, "scripts/dev/fake-claude-demo.mjs");
  const fromLoop = createRequire(join(ROOT, "apps/bridge/dist/loop.js"));
  const runner = fromLoop("./runner.js") as { forgetClaude: () => void; forgetChromeState: () => void };
  runner.forgetClaude();
  runner.forgetChromeState();
  const { startLoop } = fromLoop("./loop.js") as { startLoop: (d: Record<string, unknown>) => () => void };
  const quiet = (): void => undefined;
  const stop = startLoop({
    apiBase: API,
    sessionId: () => pc.token(),
    loginCheckHeadless: true,
    loginCheckAnswerWaitMs: 20_000,
    health: async () => [],
    onChange: quiet,
    onGone: quiet,
    onBrowser: quiet,
  });
  return { stop };
}
/** PC がつながって、書く欄が使えるまで開き直す。dock＝右のパネルの会話・main＝「話す」の画面 */
export async function openTalkAt(h: Hand, me: Newcomer, path: string, place: "dock" | "main"): Promise<void> {
  const { page } = h;
  const at = page.locator(place === "dock" ? "#k-ai-dock" : "#k-main");
  await expect(async () => {
    await page.goto(path);
    if (place === "dock") await showDock(page, "ai");
    await expect(boxOf(at, `${me.name}のAI`)).toBeEnabled({ timeout: 3_000 });
  }, "PC をつなぐと書く欄が使える").toPass({ timeout: 45_000 });
}
/** PC がつながった事は、画面を開いた時に読む。つないだ後、見たい物が出るまで開き直す */
export async function openWithPc(page: Page, path: string, want: Locator): Promise<void> {
  await expect(async () => {
    await page.goto(path);
    await expect(want).toBeVisible({ timeout: 5_000 });
  }, `PC をつないだ後の ${path}`).toPass({ timeout: 60_000 });
}

// ---------------------------------------------------------------- ふりかえりの材料
/** 日本の暦で、今月から n か月ずらした月の 1 日・15 日・末日と、月の数 */
export function monthAt(n: number): { from: string; mid: string; to: string; month: number } {
  const now = new Date(Date.now() + 9 * 3600_000);
  const at = (add: number, day: number): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + add, day));
  const text = (d: Date): string => d.toISOString().slice(0, 10);
  return { from: text(at(n, 1)), mid: text(at(n, 15)), to: text(at(n + 1, 0)), month: at(n, 1).getUTCMonth() + 1 };
}
/** 先月に届かなかった目標（10 件のうち 4 件）と、繰り越す先の今月の目標（同じ上の目標の下） */
export async function missedGoals(page: Page, me: Newcomer, title: string): Promise<void> {
  const [last, now] = [monthAt(-1), monthAt(0)];
  const mine = { owner_kind: "scope", owner_scope_id: await rootScope(me), title, unit: "件" };
  const parent = await makeGoal(page, me, { ...mine, target_value: 20, period_start: last.from, period_end: now.to });
  const under = { ...mine, parent_id: parent, rollup_kind: "sum", target_value: 10 };
  const missed = await makeGoal(page, me, { ...under, period_start: last.from, period_end: last.to });
  await makeEntry(page, me, missed, last.mid, 4);
  await makeGoal(page, me, { ...under, period_start: now.from, period_end: now.to });
}
