// K-2047「運営のプラン › Claude から使う で、12 のまとまりの中の操作を全部見えるようにする」の画面の試験（実 Chrome）。
//   決める人 2026-12-28「クロードから使うっていうところは、これ、こんな量少ない量しかないの？そもそも。」
//   見ること：① 行に中の操作の数 ② 行の中で開くと口の答えの題が全部・同じ並び ③ 開いても題・札・表が作り直されず、入り切りはまとまりごとのまま ④ 狭い幅ではみ出さない ⑤ 下見も同じ。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts → ops-plan-mcp-mock.ts）。固定の待ちは使わない。行 ID は 11_tickets/K-2047.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { overflowX } from "./f12-mock-kit";
import { local, mockOps, shellOf, signInOps, uid } from "./ops-mock";
import { mockPlans } from "./ops-plans-mock";
import { GROUPS_A, MCP_NOW, MCP_PATH, capsOf, countMcp, mockPlanMcp, type McpMock } from "./ops-plan-mcp-mock";

const MOCK = "/dev/mock/v2/v2-ops-plans?state=mcp";
const titlesOf = (key: string): string[] => (GROUPS_A.find((g) => g.key === key)?.tools ?? []).map((t) => t.title);

async function open(page: Page, baseURL: string | undefined, width = 1440, groups?: unknown): Promise<McpMock> {
  await page.clock.setFixedTime(MCP_NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: uid(0x15180), caps: ["distribute"] } }) },
  });
  await mockPlans(page);
  const mcp = await mockPlanMcp(page);
  if (groups) mcp.on.caps = () => ({ status: 200, body: { data: capsOf({ groups }) } });
  await signInOps(page, local(baseURL), MCP_PATH, width);
  await expect(page.locator(".k-pm-tool:visible").first()).toBeVisible();
  return mcp;
}
/** 見えている方の形（表か組）の、そのまとまりの行 */
const row = (page: Page, label: string) =>
  page.locator(".k-pm-tool:visible").filter({ has: page.locator("b", { hasText: new RegExp(`^${label}$`) }) });
const summary = (page: Page, label: string) => row(page, label).locator("summary");
const items = (page: Page, label: string) => row(page, label).locator("li:visible");

test.describe("K-2047 中の操作", () => {
  test("K2047-UI-001 閉じたまま：12 の行の全部に「中の操作 n」・n は口の答えの数と同じ・中の題はまだ見えない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await expect(page.locator(".k-pm-tool summary:visible")).toHaveText(
      GROUPS_A.map((g) => `中の操作 ${g.tools?.length ?? 0}`),
    );
    await expect(page.locator(".k-pm-tool li:visible")).toHaveCount(0);
  });

  test("K2047-UI-002 開く：口の答えの題が全部・同じ並びで出る。ほかの行は閉じたまま。もう一度押すと閉じる。キーボードでも開く", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await summary(page, "見る").click();
    await expect(items(page, "見る")).toHaveText(titlesOf("view"));
    await expect(page.locator(".k-pm-tool li:visible")).toHaveCount(titlesOf("view").length);
    await summary(page, "見る").click();
    await expect(page.locator(".k-pm-tool li:visible")).toHaveCount(0);
    await summary(page, "設定の変更").focus();
    await page.keyboard.press("Enter");
    await expect(items(page, "設定の変更")).toHaveText(titlesOf("settings_write"));
  });

  test("K2047-UI-003 開いても題・札・表は作り直されない・口を呼び直さない・入り切りは 36 個のまま。入り切りを押しても開いたまま", async ({
    page,
    baseURL,
  }) => {
    const mcp = await open(page, baseURL);
    const PARTS = [".k-page-head h1", ".k-op-chips", ".k-f12-rt"];
    await page.evaluate(
      (sels) => sels.forEach((s) => document.querySelector(s)?.setAttribute("data-k2047", "kept")),
      PARTS,
    );
    const reads = countMcp(mcp, "GET ");
    await summary(page, "実行").click();
    await expect(items(page, "実行")).toHaveText(titlesOf("run"));
    await page.getByRole("switch", { name: "チームで実行", exact: true }).click();
    await expect(page.locator(".k-pm-unsaved")).toContainText("変えたところ 1 つ");
    await expect(items(page, "実行")).toHaveText(titlesOf("run"));
    for (const s of PARTS) await expect(page.locator(`${s}[data-k2047="kept"]`), s).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(36);
    await expect.poll(() => countMcp(mcp, "GET ")).toBe(reads);
  });

  test("K2047-UI-004 口の答えの道具が 1 つ増えると、数と並びも増える（画面は数も一覧も持たない）", async ({
    page,
    baseURL,
  }) => {
    const more = GROUPS_A.map((g) =>
      g.key === "talk" ? { ...g, tools: [...(g.tools ?? []), { name: "new_talk", title: "書き込みを固定する" }] } : g,
    );
    await open(page, baseURL, 1440, more);
    await expect(summary(page, "話す")).toHaveText(`中の操作 ${titlesOf("talk").length + 1}`);
    await summary(page, "話す").click();
    await expect(items(page, "話す")).toHaveText([...titlesOf("talk"), "書き込みを固定する"]);
  });

  test("K2047-UI-005 前の版の口の答え（tools の鍵が無い）でも表は出る。中の操作の行だけが無い", async ({
    page,
    baseURL,
  }) => {
    await open(
      page,
      baseURL,
      1440,
      GROUPS_A.map(({ key, label, description }) => ({ key, label, description })),
    );
    await expect(page.getByRole("switch")).toHaveCount(36);
    await expect(page.locator(".k-pm-tool summary")).toHaveCount(0);
  });

  for (const width of [320, 375, 430])
    test(`K2047-UI-006 狭い幅 ${width}：一番多いまとまりを開いても横にはみ出さず、題は全部読める。頁の題と札は残る`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, width);
      await summary(page, "設定の変更").click();
      await expect(items(page, "設定の変更")).toHaveText(titlesOf("settings_write"));
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      const cut = await items(page, "設定の変更").evaluateAll(
        (els) =>
          els.filter((e) => {
            const r = e.getBoundingClientRect();
            return r.left < 0 || r.right > window.innerWidth || e.scrollWidth > e.clientWidth;
          }).length,
      );
      expect(cut).toBe(0);
      await expect(page.locator(".k-page-head h1")).toBeVisible();
      await expect(page.locator(".k-op-chips").first()).toBeVisible();
    });

  test("K2047-UI-007 下見（/dev/mock/v2/v2-ops-plans の「Claude から使える物」）も同じ部品：行に数・開くと題が並ぶ", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${local(baseURL)}${MOCK}`);
    await expect(page.locator(".k-pm-tool summary:visible")).toHaveText(
      GROUPS_A.map((g) => `中の操作 ${g.tools?.length ?? 0}`),
    );
    await summary(page, "自分").click();
    await expect(items(page, "自分")).toHaveText(titlesOf("self"));
  });
});
