// K-2066 運営の「プラン」の案の小窓「上限と知らせ」に足した、1 つのファイルの大きさと合計の量の画面の試験（実 Chrome・口は網の手前で差し替える）。
//   行 ID は 11_tickets/K-2066.md の表と 1 対 1。数はどれも試験の中だけの見本
import { expect, test, type Page } from "@playwright/test";
import { btn } from "./files-mock";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { ME, mockPlans, NOW, PLANS_A, type PlansMock } from "./ops-plans-mock";

const NEW_TEAM = "/ops/plans/new?plan=team";
const MAX = { key: "attachment_max", label: "1 つのファイルの大きさ", amount: 50, unit: "MB", note: "" };
const TOTAL = { key: "attachment_total", label: "ファイルの合計の量", amount: 20, unit: "GB", note: "" };

async function open(page: Page, baseURL: string | undefined, quotas: unknown[]): Promise<PlansMock> {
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
  await signInOps(page, local(baseURL), NEW_TEAM, 1440);
  return m;
}
const cell = (page: Page) => page.locator('[data-testid="plan-shape-cell"]');
const dialog = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "上限と知らせ", exact: true }) });
const field = (page: Page, name: string) => dialog(page).locator(`[name="${name}"]`);
const openDialog = async (page: Page): Promise<void> => {
  await btn(cell(page), "上限と知らせを変える…").click();
  await expect(dialog(page)).toBeVisible();
};
const done = (page: Page) => btn(dialog(page), "この形にする").click();
const save = async (page: Page): Promise<void> => {
  await page.locator('[name="reason"]').fill("ファイルの量を分けるため");
  await btn(page, "下書きにする").click();
};
const created = (m: PlansMock) => (m.bodies.create ?? []) as Record<string, unknown>[];

test("K2066-UI-030 付ける：行の無いプランは「全体の既定」「上限なし」。空のままは誤り。数を入れると升の字が変わり、口の体に 2 つの行が入る", async ({
  page,
  baseURL,
}) => {
  const m = await open(page, baseURL, []);
  await openDialog(page);
  await expect(field(page, "file_max_none")).toBeChecked();
  await expect(field(page, "file_total_none")).toBeChecked();
  await expect(dialog(page)).toContainText("全体の既定の大きさまで付けられます");
  await expect(dialog(page)).toContainText("上限なしです。会社がどれだけ付けても止まりません");
  await field(page, "file_max_none").uncheck();
  await field(page, "file_total_none").uncheck();
  await done(page);
  await expect(dialog(page).getByText("1 〜 99,999 の整数で入れてください")).toHaveCount(2);
  await field(page, "file_max_amount").fill("50");
  await field(page, "file_total_amount").fill("20");
  await expect(dialog(page)).not.toContainText("attachment_");
  await done(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(cell(page)).toContainText("1 つのファイルの大きさ 50 MB");
  await expect(cell(page)).toContainText("ファイルの合計の量 20 GB");
  await save(page);
  await expect.poll(() => created(m).length).toBe(1);
  expect(created(m)[0]!["quotas"]).toEqual([MAX, TOTAL]);
});

test("K2066-UI-031 変える・外す：今の値が欄に入っている。大きさを変え、合計を決めない形に戻すと、体は大きさの行だけになる", async ({
  page,
  baseURL,
}) => {
  const m = await open(page, baseURL, [MAX, TOTAL]);
  await openDialog(page);
  await expect(field(page, "file_max_amount")).toHaveValue("50");
  await expect(field(page, "file_total_amount")).toHaveValue("20");
  await expect(field(page, "quota_label"), "上限の行には並ばない").toHaveCount(0);
  await field(page, "file_max_amount").fill("80");
  await field(page, "file_total_none").check();
  await done(page);
  await save(page);
  await expect.poll(() => created(m).length).toBe(1);
  expect(created(m)[0]!["quotas"]).toEqual([{ ...MAX, amount: 80 }]);
});
