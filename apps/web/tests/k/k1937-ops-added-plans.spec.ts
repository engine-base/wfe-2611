// K-1937「足したプラン（K-1935）が、会社の一覧の絞り込みの札と、お知らせを書く画面のプランの選び肢に出る」の画面の試験（実 Chrome）。
//   口は網の手前で差し替える（ops-mock.ts・ops-notices-mock.ts の後ろに、プランの一覧 1 つをこの試験が足す）。行 ID は 11_tickets/K-1937.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps, type OpsMock, type ShellA } from "./ops-mock";
import { maintOf, mockNotices } from "./ops-notices-mock";

const KEY = "p1a2b3c4d";
const PLANS = [
  { plan_key: "free", name: "無料" },
  { plan_key: KEY, name: "スタート" },
  { plan_key: "team", name: "チーム" },
  { plan_key: "business", name: "ビジネス" },
];
type ByPlan = ShellA["workspaces"]["by_plan"];
const WS = (by_plan: ByPlan) => ({
  workspaces: { total: 50, active: 48, stopped: 1, closing: 1, attention: 3, by_plan },
});
const LIST = "/api/v1/ops/workspaces";
const chip = (page: Page, name: string) => page.locator(".k-op-chip").filter({ hasText: new RegExp(`^${name}\\d*$`) });

/** プランの一覧の口（後に足した route が先に効く）。呼ばれた回数を返す箱つき */
async function mockPlanNames(page: Page, status = 200): Promise<{ n: number }> {
  const box = { n: 0 };
  await page.route(/\/api\/v1\/ops\/plans$/, async (route, req) => {
    if (req.method() !== "GET") return route.fallback();
    box.n += 1;
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(status === 200 ? { data: PLANS } : { error: "unavailable", code: "E-PAGE-003" }),
    });
  });
  return box;
}
async function openList(page: Page, baseURL: string | undefined, by_plan: ByPlan, next = "/ops") {
  const m: OpsMock = await mockOps(page);
  m.on.shell = () => ({ status: 200, body: { data: shellOf(WS(by_plan)) } });
  const names = await mockPlanNames(page);
  await signInOps(page, local(baseURL), next);
  await expect(page.locator(".k-page-head h1")).toHaveText("ワークスペース");
  return { m, names };
}

test.describe("K-1937 会社の一覧：足したプランの札", () => {
  test("K1937-UI-001 外枠の数に足したプランの鍵が在る：札が 無料・チーム・ビジネス の後ろに名前（スタート）と数で出る。押すと ?plan=<鍵> で一覧の口に plan=<鍵>", async ({
    page,
    baseURL,
  }) => {
    const { m } = await openList(page, baseURL, { free: 21, team: 19, business: 8, [KEY]: 2 });
    await expect(chip(page, "スタート")).toHaveText("スタート2");
    await expect(page.getByRole("group", { name: /^プラン/ }).locator(".k-op-chip")).toHaveText([
      /^無料/,
      /^チーム/,
      /^ビジネス/,
      /^スタート/,
    ]);
    await chip(page, "スタート").click();
    await page.waitForURL(new RegExp(`/ops\\?plan=${KEY}$`));
    await expect.poll(() => m.calls.filter((c) => c.startsWith(`GET ${LIST}`)).at(-1)).toBe(`GET ${LIST}?plan=${KEY}`);
  });

  test("K1937-UI-002 足したプランが無い（3 つだけ）：札は 3 つのままで、プランの一覧の口は 1 回も呼ばない。外枠の数に無い鍵の URL（?plan=pzzzzzzzz）は既定に戻して一覧の口を値なしで呼ぶ", async ({
    page,
    baseURL,
  }) => {
    const { m, names } = await openList(page, baseURL, { free: 21, team: 19, business: 8 }, "/ops?plan=pzzzzzzzz");
    await expect(page.getByRole("group", { name: /^プラン/ }).locator(".k-op-chip")).toHaveCount(3);
    await expect.poll(() => m.calls.filter((c) => c.startsWith(`GET ${LIST}`)).length).toBeGreaterThan(0);
    await expect
      .poll(() => m.calls.filter((c) => c.startsWith(`GET ${LIST}`)).every((c) => !c.includes("plan=")))
      .toBe(true);
    expect(names.n).toBe(0);
  });
});

test.describe("K-1937 お知らせを書く：プランで選ぶ", () => {
  async function openNew(page: Page, baseURL: string | undefined, status: number) {
    const ops = await mockOps(page);
    ops.on.shell = () => ({
      status: 200,
      body: { data: shellOf({ operator: { member_id: "m-k1937", caps: ["notice"] } }) },
    });
    const m = await mockNotices(page);
    m.on.create = () => ({ status: 201, body: { data: maintOf() } });
    const names = await mockPlanNames(page, status);
    await signInOps(page, local(baseURL), "/ops/notices/new");
    return { m, names };
  }

  test("K1937-UI-003 ［プランで選ぶ］を選ぶまでプランの一覧は読まない。選ぶと選び肢が口の答えの並び（無料・スタート・チーム・ビジネス）になり、スタートだけで下書き：audience_plans は [<足したプランの鍵>]", async ({
    page,
    baseURL,
  }) => {
    const { m, names } = await openNew(page, baseURL, 200);
    await page.getByLabel("題", { exact: true }).fill("スタート向け");
    await page.getByLabel("本文", { exact: true }).fill("本文");
    expect(names.n).toBe(0);
    await page.getByRole("radio", { name: "プランで選ぶ", exact: true }).check();
    await expect(page.getByRole("checkbox", { name: "スタート", exact: true })).toBeVisible();
    for (const n of ["無料", "チーム", "ビジネス"])
      await expect(page.getByRole("checkbox", { name: n, exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: "スタート", exact: true }).check();
    await page.getByRole("button", { name: "下書きにする", exact: true }).click();
    await expect
      .poll(() => (m.bodies.create?.[0] as Record<string, unknown> | undefined)?.["audience_plans"])
      .toEqual([KEY]);
  });

  test("K1937-UI-004 プランの一覧を読めない（503）：選び肢は決まった 3 つ（無料・チーム・ビジネス）で、選べない形にならない", async ({
    page,
    baseURL,
  }) => {
    await openNew(page, baseURL, 503);
    await page.getByRole("radio", { name: "プランで選ぶ", exact: true }).check();
    for (const n of ["無料", "チーム", "ビジネス"])
      await expect(page.getByRole("checkbox", { name: n, exact: true })).toBeEnabled();
    await expect(page.getByRole("checkbox", { name: "スタート", exact: true })).toHaveCount(0);
  });
});
