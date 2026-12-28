// K-2033「運営の記録 /ops/audit」の画面の試験。正の絵は下絵 /dev/mock/v2/v2-ops-audit。口は網の手前で差し替える（ops-mock.ts → ops-audit-mock.ts）。
//   行 ID は 11_tickets/K-2033.md の表
import { expect, test, type Page } from "@playwright/test";
import { local, MENU, mockOps, signInOps } from "./ops-mock";
import {
  AUDIT_A,
  AUDIT_EMPTY,
  AUDIT_MORE,
  AUDIT_NEXT,
  AUDIT_NOW,
  AUDIT_PATH,
  MINATO,
  mockAudit,
  type AuditMock,
} from "./ops-audit-mock";

const ok = (data: unknown) => ({ status: 200, body: { data } });
const DOWN = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };

async function open(page: Page, baseURL: string | undefined, setup?: (m: AuditMock) => void, width = 1440) {
  await page.clock.setFixedTime(AUDIT_NOW);
  await mockOps(page);
  const m = await mockAudit(page);
  setup?.(m);
  await signInOps(page, local(baseURL), AUDIT_PATH, width);
  return m;
}
const table = (page: Page, name: string) => page.getByRole("table", { name, exact: true });
const more = (page: Page) => page.getByRole("button", { name: "もっと前を読む", exact: true });

test.describe("K-2033 運営の記録", () => {
  test("K2033-UI-001 左のメニューの行と題・3 つのタブ・行の行き先・読む口は 1 回", async ({ page, baseURL }) => {
    const m = await open(page, baseURL);
    await expect(page.locator("h1:visible")).toHaveText("運営の記録");
    await expect(page.locator(MENU).getByRole("link", { name: "運営の記録", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("tab", { name: "運営の記録 3", exact: true })).toBeVisible();
    await expect(
      table(page, "運営の記録").getByRole("link", { name: "合同会社ミナト企画", exact: true }),
    ).toHaveAttribute("href", `/ops/tenants/${MINATO}?tab=log`);
    await page.getByRole("tab", { name: "セキュリティの出来事 1", exact: true }).click();
    await expect(table(page, "セキュリティの出来事")).toContainText("ログインに続けて失敗");
    await page.getByRole("tab", { name: "運営の人 2", exact: true }).click();
    await expect(table(page, "運営の人とできること")).toContainText("お金・値段の案");
    await expect(more(page)).toHaveCount(0);
    await expect.poll(() => m.queries).toHaveLength(1);
  });

  test("K2033-UI-002 続きが在る時だけ「もっと前を読む」が出て、押すと足される。失敗したら知らせて行は残る", async ({
    page,
    baseURL,
  }) => {
    let next: { status: number; body: unknown } = DOWN;
    const m = await open(page, baseURL, (x) => {
      x.on = (q) => (q.get("part") === "log" ? next : ok(AUDIT_MORE));
    });
    await expect(page.getByRole("tab", { name: "運営の記録 4", exact: true })).toBeVisible();
    await more(page).click();
    await expect(page.locator(".k-toast")).toBeVisible();
    await expect(table(page, "運営の記録")).toContainText("第 7 版");
    next = ok(AUDIT_NEXT);
    await more(page).click();
    await expect(table(page, "運営の記録")).toContainText("第 1 版");
    await expect(table(page, "運営の記録")).toContainText("第 7 版");
    await expect(more(page)).toHaveCount(0);
    await expect.poll(() => m.queries.at(-1)?.get("cursor")).toBe(AUDIT_MORE.logs_next);
  });

  test("K2033-UI-003 0 件の字・503 の「もう一度」・403・375 で横にはみ出ない", async ({ page, baseURL }) => {
    let reply: { status: number; body: unknown } = ok(AUDIT_EMPTY);
    await open(page, baseURL, (x) => void (x.on = () => reply), 375);
    await expect(page.getByText("まだ運営の記録はありません", { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0);
    reply = DOWN;
    await page.reload();
    const retry = page.getByRole("button", { name: /もう一度/ });
    await expect(retry).toBeVisible();
    reply = ok(AUDIT_A);
    await retry.click();
    await expect(page.getByRole("tab", { name: "運営の記録 3", exact: true })).toBeVisible();
    reply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
    await page.reload();
    await expect(page.getByText("この権限では見えない", { exact: true })).toBeVisible();
  });
});
