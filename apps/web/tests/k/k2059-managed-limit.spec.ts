// K-2059「運営が用意する API の上限を、運営のプランの画面から付ける・変える・外す」の画面の試験（実 Chrome・口は網の手前で差し替える）。
//   行 ID は 11_tickets/K-2059.md の表と 1 対 1。数はどれも試験の中だけの見本
import { expect, test, type Locator, type Page } from "@playwright/test";
import { overflowX } from "./f12-mock-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { ME, mockPlans, NOW, PLANS_A, type PlansMock } from "./ops-plans-mock";

const NEW_TEAM = "/ops/plans/new?plan=team";
const MANAGED = {
  key: "llm_managed",
  label: "運営が用意する API の上限（月）",
  amount: 300,
  unit: "万トークン相当",
  note: "",
};
const FILES = { key: "q0f1e2d3c", label: "ファイルの量", amount: 50, unit: "GB", note: "" };

async function open(page: Page, baseURL: string | undefined, path: string, quotas: unknown[]): Promise<PlansMock> {
  await page.clock.setFixedTime(NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: ME.member_id, caps: ["plan_propose", "plan_decide"] } }) },
  });
  const m = await mockPlans(page);
  m.on.plans = () => ({
    status: 200,
    body: { data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, proposal: null, quotas } : p)) },
  });
  await signInOps(page, local(baseURL), path, 1440);
  return m;
}
const btn = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
const cell = (page: Page) => page.locator('[data-testid="plan-shape-cell"]');
const dialog = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "上限と知らせ", exact: true }) });
const none = (page: Page) => dialog(page).locator('[name="managed_none"]');
const amount = (page: Page) => dialog(page).locator('[name="managed_amount"]');
const openDialog = async (page: Page) => {
  await btn(cell(page), "上限と知らせを変える…").click();
  await expect(dialog(page)).toBeVisible();
};
const created = (m: PlansMock) => (m.bodies.create ?? []) as Record<string, unknown>[];
const draftSave = async (page: Page) => {
  await page.locator('[name="reason"]').fill("使いすぎを止めるため");
  await btn(page, "下書きにする").click();
};

test.describe("K-2059 運営が用意する API の上限", () => {
  test("K2059-UI-001 付ける：上限なしのプランは升と小窓に「上限なし」と出る。印を外して空のままは誤り・300 を入れると升の字が変わり、口の体に上限の行が 1 つ入る。鍵の字は画面に出ない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM, []);
    await expect(cell(page)).toContainText("運営が用意する API 上限なし");
    await openDialog(page);
    await expect(none(page)).toBeChecked();
    await expect(amount(page)).toHaveCount(0);
    await expect(dialog(page)).toContainText("上限なしです。会社がどれだけ使っても、運営が用意する API は止まりません");
    await none(page).uncheck();
    await btn(dialog(page), "この形にする").click();
    await expect(dialog(page)).toContainText("1 〜 99,999 の整数で入れてください");
    await amount(page).fill("300");
    await expect(dialog(page)).not.toContainText("llm_managed");
    await btn(dialog(page), "この形にする").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cell(page)).toContainText("運営が用意する API 300 万トークン相当");
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(1);
    expect(created(m)[0]!["quotas"]).toEqual([MANAGED]);
  });

  test("K2059-UI-002 変える・外す：今の値が欄に入っている。500 に変えると体の数だけが替わる。上限なしに戻すと、体からその行だけが消えてほかの行は残る", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM, [MANAGED, FILES]);
    await openDialog(page);
    await expect(none(page)).not.toBeChecked();
    await expect(amount(page)).toHaveValue("300");
    await expect(dialog(page).locator('[name="quota_label"]')).toHaveCount(1);
    await amount(page).fill("500");
    await btn(dialog(page), "この形にする").click();
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(1);
    expect(created(m)[0]!["quotas"]).toEqual([{ ...MANAGED, amount: 500 }, FILES]);

    await page.goto(`${local(baseURL)}${NEW_TEAM}`);
    await openDialog(page);
    await none(page).check();
    await btn(dialog(page), "この形にする").click();
    await expect(cell(page)).toContainText("運営が用意する API 上限なし");
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(2);
    expect(created(m)[1]!["quotas"]).toEqual([FILES]);
  });

  test("K2059-UI-003 いまのプランの箱：上限の在るプランは数、無いプランは「上限なし」。下見の小窓も同じ部品で、幅 375 と 1440 で横にはみ出さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, "/ops/plans", [MANAGED]);
    const team = page.locator(".k-oq-plans .k-op-card").nth(1);
    await expect(team.getByText(MANAGED.label, { exact: true })).toHaveCount(1);
    await expect(team).toContainText("300 万トークン相当");
    m.on.plans = () => ({
      status: 200,
      body: { data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, proposal: null, quotas: [] } : p)) },
    });
    await page.reload();
    await expect(team).toContainText("上限なし");
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${local(baseURL)}/dev/mock/v2/v2-ops-plans?state=shape`);
      await expect(amount(page)).toHaveValue("300");
      expect(await overflowX(page)).toBeLessThanOrEqual(1);
    }
  });
});
