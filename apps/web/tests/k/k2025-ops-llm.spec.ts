// K-2025「運営：AI の動かし方と使用量（/ops/llm）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-llm の 8 状態（apps/web/features/V2/ops-llm/mock.tsx）。本物の頁は同じ部品（views.tsx の OpsLlmView）で描く。
//   口は網の手前で差し替える（ops-mock.ts → ops-llm-mock.ts の順）。今は ops-llm-mock.ts の LLM_NOW に止める（page.clock）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2025.md の表と 1 対 1
import { expect, test, type Locator, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import {
  CONFLICT_A,
  DOWN_A,
  ENGINE_BASE_ID,
  FORBIDDEN_A,
  LIMIT_A,
  LIMIT_LATEST,
  LIMIT_RESET,
  LIMIT_SAVED,
  LLM_A,
  LLM_CUSTOM,
  LLM_EMPTY,
  LLM_METERED,
  LLM_NO_PRICE,
  LLM_NOW,
  LLM_PATH,
  LLM_SAVED,
  REASON,
  STEP_UP_A,
  countLlm,
  hold,
  mockOpsLlm,
  type LlmMock,
  type Reply,
} from "./ops-llm-mock";

const LIMIT_PATH = `/api/v1/ops/workspaces/${ENGINE_BASE_ID}/llm_limit`;
const LIMIT_ERROR = "1 〜 99,999 の整数で入れてください";
const CHANGED = "ほかの運営の人が先に変えました。読み直してから、もう一度変えてください";
const SAVE_FAILED = "保存できませんでした。何も変わっていません。もう一度押してください";
const READONLY_TITLE = "上限を変えられるのは、お金を扱える運営の人だけです";
const PERMIT_TITLE = "許可する・止めるは、まだこの画面から使えません";

/** 横の溢れを数で測る（scrollWidth − clientWidth・0 より大きければ横に溢れている） */
const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function open(page: Page, baseURL: string | undefined, setup?: (m: LlmMock) => void, width = 1440) {
  await page.clock.setFixedTime(LLM_NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "0193c5a0-0000-7000-8000-000000020250", caps: ["money"] } }) },
  });
  const m = await mockOpsLlm(page);
  setup?.(m);
  await signInOps(page, local(baseURL), LLM_PATH, width);
  return m;
}
const btn = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
/** 節（見出しの字で選ぶ）の中の、広い幅の表 */
const tableOf = (page: Page, heading: string | RegExp) =>
  page
    .locator("section.k-section")
    .filter({ has: page.getByRole("heading", { level: 2, name: heading }) })
    .locator(".k-f12-rt-table");
const permits = (page: Page) => tableOf(page, /^運営のキーの許可/);
const usage = (page: Page) => tableOf(page, "使用量（提供者 3 社・今月）");
const costs = (page: Page) => tableOf(page, "費用");
const rowOf = (table: Locator, company: string) => table.getByRole("row").filter({ hasText: company });
const dialog = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "上限を変える", exact: true }) });
const stepUp = (page: Page, text: string) => page.getByRole("dialog").filter({ hasText: text });
const limitField = (page: Page) => dialog(page).getByLabel(/^月の上限（万）\*?$/);
const reasonField = (page: Page) => dialog(page).getByLabel(/^理由\*?$/);
const openLimit = async (page: Page, company = "株式会社ENGINE BASE") => {
  await btn(costs(page), `${company} の上限を変える`).click();
  await expect(dialog(page)).toBeVisible();
};
const puts = (m: LlmMock) => countLlm(m, `PUT ${LIMIT_PATH}`);

test.describe("K-2025 読む", () => {
  test("K2025-UI-001 既定：見出し・許可の表 4 行（申請 1）・棒の字・提供者 3 行・費用 2 行は上限内・プランの上限の字", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.list = () => ({ status: 200, body: { data: LLM_A } })));
    await expect(page.getByRole("heading", { level: 1, name: "AI の動かし方と使用量", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "運営のキーの許可（申請 1）", exact: true })).toBeVisible();
    await expect(permits(page).getByRole("row")).toHaveCount(5); // 頭の行＋4 社
    const eb = rowOf(permits(page), "株式会社ENGINE BASE");
    for (const text of ["チーム", "本人の PC", "運営のキー", "許可・12/1", "62 / 100 万"]) await expect(eb).toContainText(text);
    const yamada = rowOf(permits(page), "山田設計");
    for (const text of ["無料", "本人の PC", "待つ", "申請あり"]) await expect(yamada).toContainText(text);
    const minato = rowOf(permits(page), "合同会社ミナト企画");
    for (const text of ["ビジネス", "自分のキー（Anthropic）", "不要"]) await expect(minato).toContainText(text);
    await expect(eb.getByRole("link", { name: "株式会社ENGINE BASE", exact: true })).toHaveAttribute(
      "href",
      `/ops/tenants/${ENGINE_BASE_ID}`,
    );
    await expect(usage(page).getByRole("row")).toHaveCount(4);
    for (const text of ["Anthropic", "112", "33,600 円"]) await expect(rowOf(usage(page), "Anthropic")).toContainText(text);
    await expect(costs(page).getByRole("row")).toHaveCount(3); // 頭の行＋運営のキーを使っている 2 社
    for (const text of ["62 万 / 100 万", "上限内"]) await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText(text);
    await expect(page.getByText("（無料 20 万・チーム 100 万・ビジネス 300 万）")).toBeVisible();
    await expect(page.getByRole("link", { name: "プラン", exact: true })).toHaveAttribute("href", "/ops/skills/plans");
    await expect(page.getByText("従量に切り替わった会社があります")).toHaveCount(0);
    expect(countLlm(m, "GET /api/v1/ops/llm")).toBe(1);
  });

  test("K2025-UI-002 従量：上限を超えた会社に知らせ・超過 31 万・請求「従量 9,300 円・1/1 の請求書へ」。値段が無い間は金額を出さない", async ({
    page,
    baseURL,
  }) => {
    let data = LLM_METERED;
    await open(page, baseURL, (x) => void (x.on.list = () => ({ status: 200, body: { data } })));
    const note = page.locator(".k-callout, [role='status'], [role='alert']").filter({ hasText: "従量に切り替わった会社があります" });
    await expect(note).toContainText("スミレ食品が今月の上限に届きました。従量で続ける設定です。");
    await expect(note).not.toContainText("が先に伝えています");
    const sumire = rowOf(costs(page), "スミレ食品");
    for (const text of ["131 万 / 100 万", "31 万", "従量 9,300 円・1/1 の請求書へ"]) await expect(sumire).toContainText(text);
    data = LLM_NO_PRICE;
    await page.reload();
    await expect(rowOf(costs(page), "スミレ食品")).toContainText("従量・1/1 の請求書へ");
    await expect(rowOf(costs(page), "スミレ食品")).not.toContainText("円");
    await expect(rowOf(usage(page), "Anthropic")).toContainText("—");
  });

  test("K2025-UI-003 空：会社も使用も無いときの 3 つの文", async ({ page, baseURL }) => {
    await open(page, baseURL, (x) => void (x.on.list = () => ({ status: 200, body: { data: LLM_EMPTY } })));
    await expect(page.getByRole("heading", { level: 2, name: "運営のキーの許可", exact: true })).toBeVisible();
    await expect(page.getByText("まだ会社がありません")).toBeVisible();
    await expect(page.getByText("今月はまだ運営のキーの使用がありません。")).toBeVisible();
    await expect(page.getByText("運営のキーを許可した会社がまだありません。")).toBeVisible();
  });

  test("K2025-UI-004 個別：個別に変えた会社だけ、許可の表と費用の表の棒の字に札「個別」", async ({ page, baseURL }) => {
    await open(page, baseURL);
    for (const t of [permits(page), costs(page)]) {
      await expect(rowOf(t, "株式会社ENGINE BASE")).toContainText("個別");
      await expect(rowOf(t, "スミレ食品")).not.toContainText("個別");
    }
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
  });

  test("K2025-UI-005 読めない：503 は E-PAGE-003 の文と「もう一度」で読み直せる・401 は運営のログインへ（戻り先つき）", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 503, body: DOWN_A };
    const m = await open(page, baseURL, (x) => void (x.on.list = () => reply));
    await expect(page.getByText("E-PAGE-003")).toBeVisible();
    await expect(permits(page)).toHaveCount(0);
    reply = { status: 200, body: { data: LLM_A } };
    await btn(page, "もう一度").click();
    await expect(rowOf(permits(page), "株式会社ENGINE BASE")).toBeVisible();
    expect(countLlm(m, "GET /api/v1/ops/llm")).toBe(2);
    reply = { status: 401, body: { error: "unauthorized", code: "UNAUTHORIZED" } };
    await page.reload();
    await page.waitForURL((u) => u.pathname === "/ops/login" && u.searchParams.get("next") === LLM_PATH);
  });

  test("K2025-UI-006 幅：375・768・1440 で、頁と「上限を変える」の小窓の横の溢れが 0", async ({ page, baseURL }) => {
    await open(page, baseURL);
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      expect(await overflowX(page), `頁 ${width}`).toBe(0);
    }
    await openLimit(page);
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await expect(dialog(page)).toBeVisible();
      expect(await overflowX(page), `小窓 ${width}`).toBe(0);
    }
  });
});

test.describe("K-2025 上限を変える", () => {
  test("K2025-UI-007 小窓を開く：1 社の上限を 1 回読み、今の値 150・プランの値の字・履歴 1 行（理由つき）。理由が空の間は「決める」「プランの値に戻す」を押せない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openLimit(page);
    await expect(limitField(page)).toHaveValue("150");
    await expect(dialog(page)).toContainText("株式会社ENGINE BASE");
    await expect(dialog(page)).toContainText("プランの値：チーム 100 万（いまは個別の値）");
    await expect(dialog(page)).toContainText("理由を書いてください");
    await expect(btn(dialog(page), "決める")).toBeDisabled();
    await expect(btn(dialog(page), "プランの値に戻す")).toBeDisabled();
    const feed = dialog(page).getByLabel("株式会社ENGINE BASE の上限の変更の履歴");
    await expect(feed).toContainText("12/26 14:30");
    await expect(feed).toContainText("高本 聖斗");
    await expect(feed).toContainText("AI の使用量の上限を変えた（100 万 → 150 万）");
    await expect(feed).toContainText("理由：問い合わせ「月末の請求書の取り込みで、今月だけ上限に届きそう」");
    await expect(dialog(page).getByRole("link", { name: "運営の記録", exact: true })).toHaveAttribute(
      "href",
      `/ops/tenants/${ENGINE_BASE_ID}?tab=log`,
    );
    await reasonField(page).fill("   ");
    await expect(btn(dialog(page), "決める")).toBeDisabled();
    await reasonField(page).fill(REASON);
    await expect(btn(dialog(page), "決める")).toBeEnabled();
    await expect(btn(dialog(page), "プランの値に戻す")).toBeEnabled();
    expect(countLlm(m, `GET ${LIMIT_PATH}`)).toBe(1);
    expect(puts(m)).toBe(0);
  });

  test("K2025-UI-008 決める：200 と理由 → 口に { limit_man: 200, expected_limit_man: 150, reason } を 1 回 → 小窓が閉じ、表を読み直して 62 万 / 200 万", async ({
    page,
    baseURL,
  }) => {
    let list = LLM_CUSTOM;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.save = () => {
        list = LLM_SAVED;
        return { status: 200, body: { data: LIMIT_SAVED } };
      };
    });
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(`  ${REASON}  `);
    await btn(dialog(page), "決める").click();
    await expect.poll(() => m.bodies).toEqual([{ limit_man: 200, expected_limit_man: 150, reason: `  ${REASON}  ` }]);
    await expect(dialog(page)).toHaveCount(0);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 200 万");
    await expect(rowOf(permits(page), "株式会社ENGINE BASE")).toContainText("62 / 200 万");
    await expect.poll(() => countLlm(m, "GET /api/v1/ops/llm")).toBe(2);
    expect(countLlm(m, "POST /api/v1/auth/step-up")).toBe(0);
  });

  test("K2025-UI-009 本人確認：403 STEP_UP_REQUIRED → 取り直しの小窓「上限を変える前に、本人か確かめます」→ パスキーで確かめる → 同じ体で 2 回目 → 閉じて表が替わる", async ({
    page,
    baseURL,
  }) => {
    let n = 0;
    let list = LLM_CUSTOM;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.save = () => {
        if (++n === 1) return { status: 403, body: STEP_UP_A };
        list = LLM_SAVED;
        return { status: 200, body: { data: LIMIT_SAVED } };
      };
    });
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    const su = stepUp(page, "上限を変える前に、本人か確かめます");
    await expect(su).toBeVisible();
    await expect(dialog(page)).toHaveCount(0); // 取り直しの間は上限の小窓を出さない（下絵の limit-confirm と同じ）
    await btn(su, "パスキーで確かめる").click();
    const body = { limit_man: 200, expected_limit_man: 150, reason: REASON };
    await expect.poll(() => m.bodies).toEqual([body, body]);
    await expect(su).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 200 万");
    await expect.poll(() => countLlm(m, "POST /api/v1/auth/step-up")).toBeGreaterThanOrEqual(1);
  });

  test("K2025-UI-010 取り直しをやめる：送るのは 1 回だけ・上限の小窓に戻り、入れた数と理由は残る・表は変わらない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.save = () => ({ status: 403, body: STEP_UP_A })));
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    const su = stepUp(page, "上限を変える前に、本人か確かめます");
    await btn(su, "やめる").click();
    await expect(su).toHaveCount(0);
    await expect(limitField(page)).toHaveValue("200");
    await expect(reasonField(page)).toHaveValue(REASON);
    expect(puts(m)).toBe(1);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
  });

  test("K2025-UI-011 プランの値に戻す：口に limit_man: null → 札「個別」が外れ 62 万 / 100 万。取り直しの文は「上限をプランの値に戻す前に、本人か確かめます」", async ({
    page,
    baseURL,
  }) => {
    let n = 0;
    let list = LLM_CUSTOM;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.save = () => {
        if (++n === 1) return { status: 403, body: STEP_UP_A };
        list = LLM_A;
        return { status: 200, body: { data: LIMIT_RESET } };
      };
    });
    await openLimit(page);
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "プランの値に戻す").click();
    const su = stepUp(page, "上限をプランの値に戻す前に、本人か確かめます");
    await btn(su, "パスキーで確かめる").click();
    const body = { limit_man: null, expected_limit_man: 150, reason: REASON };
    await expect.poll(() => m.bodies).toEqual([body, body]);
    await expect(dialog(page)).toHaveCount(0);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 100 万");
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).not.toContainText("個別");
  });

  test("K2025-UI-012 個別でない会社：「プランの値に戻す」は出ない・プランの値の字に「（いまは個別の値）」が付かない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: LLM_A } });
      x.on.limit = () => ({ status: 200, body: { data: { ...LIMIT_A, limit_man: 100, custom: false, history: [] } } });
    });
    await openLimit(page);
    await expect(limitField(page)).toHaveValue("100");
    await expect(btn(dialog(page), "プランの値に戻す")).toHaveCount(0);
    await expect(dialog(page)).toContainText("プランの値：チーム 100 万");
    await expect(dialog(page)).not.toContainText("（いまは個別の値）");
    await expect(dialog(page)).toContainText("まだ変更はありません。プランの値のままです。");
  });
});

test.describe("K-2025 入力と操作の揺れ", () => {
  test("K2025-UI-013 入力の誤り：0・abc・100000・空は欄の下に文が出て送らない。全角の ２００ とカンマつき 1,200 は数として送る", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openLimit(page);
    await reasonField(page).fill(REASON);
    for (const bad of ["0", "abc", "100000", "", "1.5", "-5"]) {
      await limitField(page).fill(bad);
      await btn(dialog(page), "決める").click();
      await expect(dialog(page), bad).toContainText(LIMIT_ERROR);
      await limitField(page).fill("1");
      await expect(dialog(page)).not.toContainText(LIMIT_ERROR); // 打ち直すと文が消える
    }
    expect(puts(m)).toBe(0);
    await limitField(page).fill("２００");
    await btn(dialog(page), "決める").click();
    await expect.poll(() => m.bodies).toEqual([{ limit_man: 200, expected_limit_man: 150, reason: REASON }]);
    await expect(dialog(page)).toHaveCount(0);
    await openLimit(page);
    await reasonField(page).fill(REASON);
    await limitField(page).fill("1,200");
    await btn(dialog(page), "決める").click();
    await expect.poll(() => (m.bodies[1] as { limit_man?: unknown } | undefined)?.limit_man).toBe(1200);
  });

  test("K2025-UI-014 プランの値と同じ数：100 を入れて決めると、戻すと同じ体（limit_man: null）を送る", async ({ page, baseURL }) => {
    const m = await open(page, baseURL, (x) => void (x.on.save = () => ({ status: 200, body: { data: LIMIT_RESET } })));
    await openLimit(page);
    await limitField(page).fill("100");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    await expect.poll(() => m.bodies).toEqual([{ limit_man: null, expected_limit_man: 150, reason: REASON }]);
  });

  test("K2025-UI-015 数が変わらない：今と同じ 150 のまま決めると、口も本人確認も呼ばずに閉じる", async ({ page, baseURL }) => {
    const m = await open(page, baseURL);
    await openLimit(page);
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(puts(m)).toBe(0);
    expect(countLlm(m, "POST /api/v1/auth/step-up")).toBe(0);
  });

  test("K2025-UI-016 2 回押し：答えを待つ間「決める」「プランの値に戻す」「やめる」は押せず、Enter でも送るのは 1 回", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.save = () => hold()));
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    await expect.poll(() => puts(m)).toBe(1);
    await expect(btn(dialog(page), "決める")).toBeDisabled();
    await expect(btn(dialog(page), "プランの値に戻す")).toBeDisabled();
    await limitField(page).press("Enter");
    await expect(dialog(page)).toBeVisible();
    expect(puts(m)).toBe(1);
  });

  test("K2025-UI-017 やめる・Esc：何も送らずに閉じ、開き直すと入れた数と理由は残っていない", async ({ page, baseURL }) => {
    const m = await open(page, baseURL);
    for (const close of ["やめる", "Escape"]) {
      await openLimit(page);
      await limitField(page).fill("999");
      await reasonField(page).fill(REASON);
      if (close === "Escape") await page.keyboard.press("Escape");
      else await btn(dialog(page), close).click();
      await expect(dialog(page)).toHaveCount(0);
    }
    await openLimit(page);
    await expect(limitField(page)).toHaveValue("150");
    await expect(reasonField(page)).toHaveValue("");
    expect(puts(m)).toBe(0);
  });
});

test.describe("K-2025 断りと失敗", () => {
  test("K2025-UI-018 ほかの人が先に変えた（409 E-OPS-027）：小窓は開いたまま正本の文・1 社の上限を読み直して今の値 180 と先の人の履歴・理由は残る・表も読み直す", async ({
    page,
    baseURL,
  }) => {
    let limit = LIMIT_A;
    const m = await open(page, baseURL, (x) => {
      x.on.limit = () => ({ status: 200, body: { data: limit } });
      x.on.save = () => {
        limit = LIMIT_LATEST;
        return { status: 409, body: CONFLICT_A };
      };
    });
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    await expect(dialog(page)).toContainText(CHANGED);
    await expect(limitField(page)).toHaveValue("180");
    await expect(reasonField(page)).toHaveValue(REASON);
    await expect(dialog(page).getByLabel("株式会社ENGINE BASE の上限の変更の履歴")).toContainText("佐野 美穂");
    await expect.poll(() => countLlm(m, `GET ${LIMIT_PATH}`)).toBe(2);
    await expect.poll(() => countLlm(m, "GET /api/v1/ops/llm")).toBe(2);
    expect(puts(m)).toBe(1);
  });

  test("K2025-UI-019 失敗：503・網の切れは小窓を開いたまま「保存できませんでした。…」を出し、入れた数と理由は残り、表は変わらない。もう一度押すと送れる", async ({
    page,
    baseURL,
  }) => {
    const replies: Reply[] = [{ status: 503, body: DOWN_A }, "abort", { status: 200, body: { data: LIMIT_SAVED } }];
    const m = await open(page, baseURL, (x) => void (x.on.save = () => replies.shift() ?? "abort"));
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    await expect(dialog(page).getByRole("alert")).toContainText(SAVE_FAILED);
    await expect(limitField(page)).toHaveValue("200");
    await expect(reasonField(page)).toHaveValue(REASON);
    await btn(dialog(page), "決める").click();
    await expect.poll(() => puts(m)).toBe(2);
    await expect(dialog(page).getByRole("alert")).toContainText(SAVE_FAILED);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
    await btn(dialog(page), "決める").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(puts(m)).toBe(3);
  });

  test("K2025-UI-020 断り：403（持たない）と 404（会社が無い）は小窓を閉じて表を読み直す。409 E-OPS-028 は小窓に正本の文", async ({
    page,
    baseURL,
  }) => {
    const replies: Reply[] = [
      { status: 403, body: FORBIDDEN_A },
      { status: 404, body: { error: "not_found", code: "NOT_FOUND" } },
      { status: 409, body: { error: "conflict", code: "E-OPS-028" } },
    ];
    const m = await open(page, baseURL, (x) => void (x.on.save = () => replies.shift() ?? "abort"));
    for (const gets of [2, 3]) {
      await openLimit(page);
      await limitField(page).fill("200");
      await reasonField(page).fill(REASON);
      await btn(dialog(page), "決める").click();
      await expect(dialog(page)).toHaveCount(0);
      await expect.poll(() => countLlm(m, "GET /api/v1/ops/llm")).toBe(gets);
    }
    await openLimit(page);
    await limitField(page).fill("200");
    await reasonField(page).fill(REASON);
    await btn(dialog(page), "決める").click();
    await expect(dialog(page).getByRole("alert")).toContainText("この会社のプランには、AI の使用量の上限がまだ決まっていません");
  });

  test("K2025-UI-021 1 社の上限を読めない：小窓を開かず、頁の上に知らせ「上限を読み込めませんでした」。もう一度押すと開く", async ({
    page,
    baseURL,
  }) => {
    const replies: Reply[] = [{ status: 503, body: DOWN_A }, { status: 200, body: { data: LIMIT_A } }];
    await open(page, baseURL, (x) => void (x.on.limit = () => replies.shift() ?? "abort"));
    await btn(costs(page), "株式会社ENGINE BASE の上限を変える").click();
    await expect(page.getByText("上限を読み込めませんでした")).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await openLimit(page);
    await expect(page.getByText("上限を読み込めませんでした")).toHaveCount(0);
  });
});

test.describe("K-2025 利用者の状態と、まだ無い操作", () => {
  test("K2025-UI-022 お金を扱えない運営の人（can_edit false）：「上限を変える」は押せない形（aria-disabled・title）で出て、押しても小窓も口も動かない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: { ...LLM_CUSTOM, can_edit: false } } });
    });
    const b = btn(costs(page), "株式会社ENGINE BASE の上限を変える");
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(b).toHaveAttribute("title", READONLY_TITLE);
    await b.click({ force: true });
    await expect(dialog(page)).toHaveCount(0);
    expect(countLlm(m, `GET ${LIMIT_PATH}`)).toBe(0);
  });

  test("K2025-UI-023 許可する・止める（この葉では口を作らない）：押せない形（aria-disabled・title）で出て、押しても口を呼ばない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const before = m.calls.length;
    for (const name of ["山田設計 に運営のキーを許可する", "株式会社ENGINE BASE の許可を止める"]) {
      const b = btn(permits(page), name);
      await expect(b).toHaveAttribute("aria-disabled", "true");
      await expect(b).toHaveAttribute("title", PERMIT_TITLE);
      await b.click({ force: true });
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(m.calls.length).toBe(before);
  });
});
