// K-2025「運営：AI の動かし方と使用量（/ops/llm）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-llm の 8 状態（apps/web/features/V2/ops-llm/mock.tsx）。本物の頁は同じ部品（views.tsx の OpsLlmView）で描く。
//   口は網の手前で差し替える（ops-mock.ts → ops-llm-mock.ts の順）。今は ops-llm-mock.ts の LLM_NOW に止める（page.clock）。
//   上限を変える時は、下絵のとおり送る前に毎回、本人確認の小窓（今ある StepUp・運営はパスキー）を通す。
//   作り物の口の記録は expect.poll で待つ・押せない物は expectDisabled（手当てが付いてから）・移った先は expectArrived。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2025.md の表と 1 対 1
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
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
  LLM_ALLOWED,
  LLM_CUSTOM,
  LLM_EMPTY,
  LLM_STOPPED_AT_LIMIT,
  LLM_NO_PRICE,
  LLM_NOW,
  LLM_PATH,
  LLM_SAVED,
  LLM_STOPPED,
  MINATO_ID,
  PERMIT_STOPPED,
  REASON,
  STEP_UP_A,
  STEP_UP_FAILED_A,
  YAMADA_ID,
  countLlm,
  held,
  mockOpsLlm,
  type LlmMock,
  type Reply,
} from "./ops-llm-mock";

const LIMIT_PATH = `/api/v1/ops/workspaces/${ENGINE_BASE_ID}/llm_limit`;
const LIMIT_ERROR = "1 〜 99,999 の整数で入れてください";
const CHANGED = "ほかの運営の人が先に変えました。読み直してから、もう一度変えてください";
const SAVE_FAILED = "保存できませんでした。何も変わっていません。もう一度押してください";
const READONLY_TITLE = "変えられるのは、お金を扱える運営の人だけです";
const PERMIT_FAILED = "運営のキーの許可を変えられませんでした。何も変わっていません。もう一度押してください";
const CONFIRM_SAVE = "上限を変える前に、本人か確かめます";
const CONFIRM_RESET = "上限をプランの値に戻す前に、本人か確かめます";
const AUTH_FAILED = "本人か確かめられませんでした。もう一度確かめてください";
const LIST_GET = "GET /api/v1/ops/llm";
const STEP_UP_POST = "POST /api/v1/auth/step-up";
const permitPath = (id: string) => `/api/v1/ops/workspaces/${id}/llm_permit`;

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
    // 小窓が開いている間は後ろの見出しが読み上げから外れるので、外れた物も拾う
    .filter({ has: page.getByRole("heading", { level: 2, name: heading, includeHidden: true }) })
    .locator(".k-f12-rt-table");
const permits = (page: Page) => tableOf(page, /^運営のキーの許可/);
const usage = (page: Page) => tableOf(page, "使用量（提供者 3 社・今月）");
const costs = (page: Page) => tableOf(page, "費用");
/** 表の行。小窓が開いている間は後ろの表が読み上げから外れる（役では拾えない）ので、役でなく表の行で拾う */
const rowOf = (table: Locator, company: string) => table.locator("tr").filter({ hasText: company });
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
const permitPuts = (m: LlmMock, id: string) => countLlm(m, `PUT ${permitPath(id)}`);
/** 数と理由を入れて「決める」か「プランの値に戻す」を押す（数が変わる時は、この後に本人確認の小窓が出る） */
const fillAndPress = async (page: Page, value: string | null, name = "決める", reason = REASON) => {
  if (value !== null) await limitField(page).fill(value);
  await reasonField(page).fill(reason);
  await btn(dialog(page), name).click();
};
/** 本人確認の小窓が出て、上限の小窓は出ていない事を確かめてから、パスキーで通す */
const pass = async (page: Page, text = CONFIRM_SAVE) => {
  const su = stepUp(page, text);
  await expect(su).toBeVisible();
  await expect(dialog(page)).toHaveCount(0); // 確かめの間は上限の小窓を出さない（下絵の limit-confirm と同じ）
  await btn(su, "パスキーで確かめる").click();
};

test.describe("K-2025 読む", () => {
  test("K2025-UI-001 既定：見出し・許可の表 4 行（申請 1）・棒の字・提供者 3 行・費用 2 行は上限内・プランの上限の字", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.list = () => ({ status: 200, body: { data: LLM_A } })));
    await expect(page.getByRole("heading", { level: 1, name: "AI の動かし方と使用量", exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "運営のキーの許可（申請 1）", exact: true }),
    ).toBeVisible();
    await expect(permits(page).getByRole("row")).toHaveCount(5); // 頭の行＋4 社
    const eb = rowOf(permits(page), "株式会社ENGINE BASE");
    for (const text of ["チーム", "本人の PC", "運営のキー", "許可・12/1", "62 / 100 万"])
      await expect(eb).toContainText(text);
    const yamada = rowOf(permits(page), "山田設計");
    for (const text of ["無料", "本人の PC", "待つ", "申請あり"]) await expect(yamada).toContainText(text);
    const minato = rowOf(permits(page), "合同会社ミナト企画");
    for (const text of ["ビジネス", "自分のキー（Anthropic）", "不要"]) await expect(minato).toContainText(text);
    await expect(eb.getByRole("link", { name: "株式会社ENGINE BASE", exact: true })).toHaveAttribute(
      "href",
      `/ops/tenants/${ENGINE_BASE_ID}`,
    );
    await expect(usage(page).getByRole("row")).toHaveCount(4);
    for (const text of ["Anthropic", "112", "33,600 円"])
      await expect(rowOf(usage(page), "Anthropic")).toContainText(text);
    await expect(costs(page).getByRole("row")).toHaveCount(3); // 頭の行＋運営のキーを使っている 2 社
    for (const text of ["62 万 / 100 万", "上限内"])
      await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText(text);
    await expect(page.getByText("（無料 20 万・チーム 100 万・ビジネス 300 万）")).toBeVisible();
    await expect(page.getByRole("link", { name: "プラン", exact: true })).toHaveAttribute("href", "/ops/plans");
    await expect(page.getByText("上限に届いて止まっている会社があります")).toHaveCount(0);
    await expect(page.getByText(/従量|超過|請求書/)).toHaveCount(0);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(1);
  });

  test("K2025-UI-002 止まっている会社：上限に届いた会社に知らせ（先に伝えた人のAI の名前つき）・費用の表は「上限に届いて停止中」。先に伝えた人が居なければその 1 文は無い。従量・超過・請求書の字はどこにも無い（K-2051）", async ({
    page,
    baseURL,
  }) => {
    let data = LLM_STOPPED_AT_LIMIT;
    await open(page, baseURL, (x) => void (x.on.list = () => ({ status: 200, body: { data } })));
    const note = () =>
      page
        .locator(".k-callout, [role='status'], [role='alert']")
        .filter({ hasText: "上限に届いて止まっている会社があります" });
    await expect(note()).toContainText(
      "スミレ食品が今月の上限に届きました。運営のキーの AI は止まっています。会社側では佐藤 花のAIが先に伝えています。",
    );
    const sumire = rowOf(costs(page), "スミレ食品");
    for (const text of ["100 万 / 100 万", "上限に届いて停止中"]) await expect(sumire).toContainText(text);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("上限内");
    await expect(page.getByText(/従量|超過|請求書/)).toHaveCount(0);
    data = LLM_NO_PRICE; // 前の頼みは着いている（上の字が出た後）
    await page.reload();
    await expect(rowOf(costs(page), "スミレ食品")).toContainText("上限に届いて停止中");
    await expect(rowOf(usage(page), "Anthropic")).toContainText("—");
    await expect(note()).toContainText("スミレ食品が今月の上限に届きました。運営のキーの AI は止まっています。");
    await expect(note()).not.toContainText("が先に伝えています");
  });

  test("K2051-UI-001 費用の表の絞り：「上限に届いた」は止まっている会社だけ・「上限内」はほかの会社だけ", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, (x) => void (x.on.list = () => ({ status: 200, body: { data: LLM_STOPPED_AT_LIMIT } })));
    const section = page
      .locator("section.k-section")
      .filter({ has: page.getByRole("heading", { level: 2, name: "費用", exact: true }) });
    await section
      .locator(".k-op-chip")
      .filter({ hasText: /^上限に届いた\d*$/ })
      .click();
    await expect(rowOf(costs(page), "スミレ食品")).toHaveCount(1);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toHaveCount(0);
    await section
      .locator(".k-op-chip")
      .filter({ hasText: /^上限内\d*$/ })
      .click();
    await expect(rowOf(costs(page), "スミレ食品")).toHaveCount(0);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toHaveCount(1);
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

  test("K2025-UI-005 読めない：503 は E-PAGE-003 の誤りの箱と「もう一度」で読み直せる・401 は運営のログインへ（戻り先つき）", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 503, body: DOWN_A };
    const m = await open(page, baseURL, (x) => void (x.on.list = () => reply));
    await expect(page.locator('[data-state="error"][data-code="E-PAGE-003"]')).toBeVisible();
    await expect(permits(page)).toHaveCount(0);
    reply = { status: 200, body: { data: LLM_A } }; // 前の頼み（503）は着いている（誤りの箱が出た後）
    await btn(page, "もう一度").click();
    await expect(rowOf(permits(page), "株式会社ENGINE BASE")).toBeVisible();
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2);
    reply = { status: 401, body: { error: "unauthorized", code: "UNAUTHORIZED" } };
    await page.reload();
    await expectArrived(page, (u) => u.pathname === "/ops/login" && u.searchParams.get("next") === LLM_PATH);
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
    await expectDisabled(btn(dialog(page), "決める"));
    await expectDisabled(btn(dialog(page), "プランの値に戻す"));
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
    await expectDisabled(btn(dialog(page), "決める"));
    await reasonField(page).fill(REASON);
    await expect(btn(dialog(page), "決める")).toBeEnabled();
    await expect(btn(dialog(page), "プランの値に戻す")).toBeEnabled();
    await expect.poll(() => countLlm(m, `GET ${LIMIT_PATH}`)).toBe(1);
    await expect.poll(() => puts(m)).toBe(0);
  });

  test("K2025-UI-008 決める：200 と理由 → 送る前に本人確認の小窓（この時点で変える口は 0 回）→ パスキーで確かめる → 口に { limit_man: 200, expected_limit_man: 150, reason } を 1 回 → 小窓が閉じ、表を読み直して 62 万 / 200 万", async ({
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
    await fillAndPress(page, "200", "決める", `  ${REASON}  `);
    await expect(stepUp(page, CONFIRM_SAVE)).toBeVisible();
    await expect.poll(() => puts(m)).toBe(0);
    await pass(page);
    await expect.poll(() => m.bodies).toEqual([{ limit_man: 200, expected_limit_man: 150, reason: `  ${REASON}  ` }]);
    await expect(stepUp(page, CONFIRM_SAVE)).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 200 万");
    await expect(rowOf(permits(page), "株式会社ENGINE BASE")).toContainText("62 / 200 万");
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2);
    await expect.poll(() => countLlm(m, STEP_UP_POST)).toBeGreaterThanOrEqual(1);
    await expect.poll(() => puts(m)).toBe(1);
  });

  test("K2025-UI-009 本人確認が通らない：本人確認の小窓の中に誤りの文・小窓は開いたまま・変える口は呼ばない・表は変わらない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.stepUp = () => STEP_UP_FAILED_A));
    await openLimit(page);
    await fillAndPress(page, "200");
    await pass(page);
    const su = stepUp(page, CONFIRM_SAVE);
    await expect(su).toContainText(AUTH_FAILED);
    await expect(su).toBeVisible();
    await expect.poll(() => countLlm(m, STEP_UP_POST)).toBeGreaterThanOrEqual(1);
    await expect.poll(() => puts(m)).toBe(0);
    await btn(su, "やめる").click();
    await expect(limitField(page)).toHaveValue("200");
    await btn(dialog(page), "やめる").click();
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
    await expect.poll(() => puts(m)).toBe(0);
  });

  test("K2025-UI-010 本人確認をやめる：変える口は呼ばない・上限の小窓に戻り、入れた数と理由は残る・表は変わらない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openLimit(page);
    await fillAndPress(page, "200");
    const su = stepUp(page, CONFIRM_SAVE);
    await btn(su, "やめる").click();
    await expect(su).toHaveCount(0);
    await expect(limitField(page)).toHaveValue("200");
    await expect(reasonField(page)).toHaveValue(REASON);
    await expect.poll(() => puts(m)).toBe(0);
    await expect.poll(() => countLlm(m, STEP_UP_POST)).toBe(0);
    await btn(dialog(page), "やめる").click();
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
  });

  test("K2025-UI-011 プランの値に戻す：本人確認の文は「上限をプランの値に戻す前に、本人か確かめます」→ 口に limit_man: null を 1 回 → 札「個別」が外れ 62 万 / 100 万", async ({
    page,
    baseURL,
  }) => {
    let list = LLM_CUSTOM;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.save = () => {
        list = LLM_A;
        return { status: 200, body: { data: LIMIT_RESET } };
      };
    });
    await openLimit(page);
    await fillAndPress(page, null, "プランの値に戻す");
    await pass(page, CONFIRM_RESET);
    await expect.poll(() => m.bodies).toEqual([{ limit_man: null, expected_limit_man: 150, reason: REASON }]);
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
  test("K2025-UI-013 入力の誤り：0・abc・100000・空・1.5・-5 は欄の下に文が出て、本人確認も口も呼ばない。全角の ２００ とカンマつき 1,200 は数として送る", async ({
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
    await expect.poll(() => puts(m)).toBe(0);
    await expect.poll(() => countLlm(m, STEP_UP_POST)).toBe(0);
    await fillAndPress(page, "２００");
    await pass(page);
    await expect.poll(() => m.bodies).toEqual([{ limit_man: 200, expected_limit_man: 150, reason: REASON }]);
    await expect(dialog(page)).toHaveCount(0);
    await openLimit(page);
    await fillAndPress(page, "1,200");
    await pass(page);
    await expect.poll(() => (m.bodies[1] as { limit_man?: unknown } | undefined)?.limit_man).toBe(1200);
  });

  test("K2025-UI-014 プランの値と同じ数：100 を入れて決めると、戻すと同じ体（limit_man: null）を送る", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.save = () => ({ status: 200, body: { data: LIMIT_RESET } })));
    await openLimit(page);
    await fillAndPress(page, "100");
    await pass(page, CONFIRM_RESET);
    await expect.poll(() => m.bodies).toEqual([{ limit_man: null, expected_limit_man: 150, reason: REASON }]);
  });

  test("K2025-UI-015 数が変わらない：今と同じ 150 のまま決めると、口も本人確認の小窓も出ずに閉じる", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openLimit(page);
    await fillAndPress(page, null);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => puts(m)).toBe(0);
    await expect.poll(() => countLlm(m, STEP_UP_POST)).toBe(0);
  });

  test("K2025-UI-016 2 回押し：答えを待つ間「決める」「プランの値に戻す」「やめる」は押せず、Enter を押した後に答えが着いて閉じても、送るのは 1 回", async ({
    page,
    baseURL,
  }) => {
    const h = held();
    const m = await open(page, baseURL, (x) => void (x.on.save = () => h.reply));
    await openLimit(page);
    await fillAndPress(page, "200");
    await pass(page);
    await expect.poll(() => puts(m)).toBe(1);
    await expect(dialog(page)).toBeVisible(); // 送っている間は上限の小窓に戻して出す
    await expectDisabled(btn(dialog(page), "決める"));
    await expectDisabled(btn(dialog(page), "プランの値に戻す"));
    await expectDisabled(btn(dialog(page), "やめる"));
    await limitField(page).press("Enter");
    h.release({ status: 200, body: { data: LIMIT_SAVED } });
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2); // 閉じた後の読み直しまで着いてから数える
    await expect.poll(() => puts(m)).toBe(1);
  });

  test("K2025-UI-017 やめる・Esc：何も送らずに閉じ、開き直すと入れた数と理由は残っていない", async ({
    page,
    baseURL,
  }) => {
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
    await expect.poll(() => puts(m)).toBe(0);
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
    await fillAndPress(page, "200");
    await pass(page);
    await expect(dialog(page)).toContainText(CHANGED);
    await expect(limitField(page)).toHaveValue("180");
    await expect(reasonField(page)).toHaveValue(REASON);
    await expect(dialog(page).getByLabel("株式会社ENGINE BASE の上限の変更の履歴")).toContainText("佐野 美穂");
    await expect.poll(() => countLlm(m, `GET ${LIMIT_PATH}`)).toBe(2);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2);
    await expect.poll(() => puts(m)).toBe(1);
  });

  test("K2025-UI-019 失敗：503・網の切れは小窓を開いたまま「保存できませんでした。…」を出し、入れた数と理由は残り、表は変わらない。もう一度押すと（本人確認を通して）送れる", async ({
    page,
    baseURL,
  }) => {
    const replies: Reply[] = [{ status: 503, body: DOWN_A }, "abort", { status: 200, body: { data: LIMIT_SAVED } }];
    const m = await open(page, baseURL, (x) => void (x.on.save = () => replies.shift() ?? "abort"));
    await openLimit(page);
    await fillAndPress(page, "200");
    await pass(page);
    await expect(dialog(page).getByRole("alert")).toContainText(SAVE_FAILED);
    await expect(limitField(page)).toHaveValue("200");
    await expect(reasonField(page)).toHaveValue(REASON);
    await expect.poll(() => puts(m)).toBe(1);
    await btn(dialog(page), "決める").click();
    await pass(page);
    await expect.poll(() => puts(m)).toBe(2);
    await expect(dialog(page).getByRole("alert")).toContainText(SAVE_FAILED);
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
    await btn(dialog(page), "決める").click();
    await pass(page);
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => puts(m)).toBe(3);
  });

  test("K2025-UI-020 断り：403（持たない）と 404（会社が無い）は小窓を閉じて表を読み直す。409 E-OPS-028 は小窓に正本の文。403 STEP_UP_REQUIRED は小窓に「保存できませんでした。…」", async ({
    page,
    baseURL,
  }) => {
    const replies: Reply[] = [
      { status: 403, body: FORBIDDEN_A },
      { status: 404, body: { error: "not_found", code: "NOT_FOUND" } },
      { status: 409, body: { error: "conflict", code: "E-OPS-028" } },
      { status: 403, body: STEP_UP_A },
    ];
    const m = await open(page, baseURL, (x) => void (x.on.save = () => replies.shift() ?? "abort"));
    for (const gets of [2, 3]) {
      await openLimit(page);
      await fillAndPress(page, "200");
      await pass(page);
      await expect(dialog(page)).toHaveCount(0);
      await expect.poll(() => countLlm(m, LIST_GET)).toBe(gets);
    }
    await openLimit(page);
    await fillAndPress(page, "200");
    await pass(page);
    await expect(dialog(page).getByRole("alert")).toContainText(
      "この会社のプランには、AI の使用量の上限がまだ決まっていません",
    );
    await expect.poll(() => puts(m)).toBe(3);
    await btn(dialog(page), "決める").click();
    await pass(page);
    await expect(dialog(page).getByRole("alert")).toContainText(SAVE_FAILED);
    await expect.poll(() => puts(m)).toBe(4);
  });

  test("K2025-UI-021 1 社の上限を読めない：小窓を開かず、頁の上に知らせ「上限を読み込めませんでした」。もう一度押すと開く", async ({
    page,
    baseURL,
  }) => {
    const replies: Reply[] = [
      { status: 503, body: DOWN_A },
      { status: 200, body: { data: LIMIT_A } },
    ];
    await open(page, baseURL, (x) => void (x.on.limit = () => replies.shift() ?? "abort"));
    await btn(costs(page), "株式会社ENGINE BASE の上限を変える").click();
    await expect(page.getByText("上限を読み込めませんでした")).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await openLimit(page);
    await expect(page.getByText("上限を読み込めませんでした")).toHaveCount(0);
  });
});

test.describe("K-2025 利用者の状態と、運営のキーの許可", () => {
  test("K2025-UI-022 お金を扱えない運営の人（can_edit false）：「上限を変える」「許可する」「止める」は押せない形（aria-disabled・title）で出て、押しても小窓も口も動かない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: { ...LLM_CUSTOM, can_edit: false } } });
    });
    await expect(rowOf(permits(page), "株式会社ENGINE BASE")).toBeVisible();
    for (const b of [
      btn(costs(page), "株式会社ENGINE BASE の上限を変える"),
      btn(permits(page), "山田設計 に運営のキーを許可する"),
      btn(permits(page), "株式会社ENGINE BASE の許可を止める"),
    ]) {
      await expect(b).toHaveAttribute("aria-disabled", "true");
      await expect(b).toHaveAttribute("title", READONLY_TITLE);
      await b.click({ force: true });
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rowOf(permits(page), "山田設計")).toContainText("申請あり");
    await expect.poll(() => countLlm(m, "PUT ")).toBe(0);
    await expect.poll(() => countLlm(m, `GET ${LIMIT_PATH}`)).toBe(0);
  });

  test("K2025-UI-023 許可する：山田設計の「許可する」→ 許可の口に { allowed: true } を 1 回 → 読み直して札「許可・12/27」とボタン「止める」・見出しの（申請 1）が消える・小窓は出ない", async ({
    page,
    baseURL,
  }) => {
    let list = LLM_CUSTOM;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.permit = () => {
        list = LLM_ALLOWED;
        return { status: 200, body: { data: { tenant_id: YAMADA_ID, status: "allowed", allowed_on: "2026-12-27" } } };
      };
    });
    await expect(
      page.getByRole("heading", { level: 2, name: "運営のキーの許可（申請 1）", exact: true }),
    ).toBeVisible();
    await btn(permits(page), "山田設計 に運営のキーを許可する").click();
    await expect.poll(() => m.bodies).toEqual([{ allowed: true }]);
    const yamada = rowOf(permits(page), "山田設計");
    await expect(yamada).toContainText("許可・12/27");
    await expect(btn(permits(page), "山田設計 の許可を止める")).toBeVisible();
    await expect(btn(permits(page), "山田設計 に運営のキーを許可する")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "運営のキーの許可", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => permitPuts(m, YAMADA_ID)).toBe(1);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2);
    await expect.poll(() => countLlm(m, STEP_UP_POST)).toBe(0);
  });

  test("K2071-UI-002 申請の無い会社（不要）にも「許可する」が出る：合同会社ミナト企画の「許可する」→ 許可の口に { allowed: true } を 1 回 → 読み直して札「許可・12/27」とボタン「止める」", async ({
    page,
    baseURL,
  }) => {
    let list = LLM_A;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.permit = () => {
        list = {
          ...LLM_A,
          companies: LLM_A.companies.map((c) =>
            c.tenant_id === MINATO_ID ? { ...c, status: "allowed", allowed_on: "2026-12-27", used_man: 0 } : c,
          ),
        };
        return { status: 200, body: { data: { tenant_id: MINATO_ID, status: "allowed", allowed_on: "2026-12-27" } } };
      };
    });
    const minato = rowOf(permits(page), "合同会社ミナト企画");
    await expect(minato).toContainText("不要");
    await btn(minato, "合同会社ミナト企画 に運営のキーを許可する").click();
    await expect.poll(() => m.bodies).toEqual([{ allowed: true }]);
    await expect(minato).toContainText("許可・12/27");
    await expect(btn(minato, "合同会社ミナト企画 の許可を止める")).toBeVisible();
    await expect.poll(() => permitPuts(m, MINATO_ID)).toBe(1);
  });

  test("K2025-UI-024 止める：株式会社ENGINE BASE の「止める」→ 許可の口に { allowed: false } を 1 回 → 読み直して札「申請あり」とボタン「許可する」・閉じているときは「待つ」・（申請 2）・費用の表の行は残る", async ({
    page,
    baseURL,
  }) => {
    let list = LLM_CUSTOM;
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.permit = () => {
        list = LLM_STOPPED;
        return { status: 200, body: { data: PERMIT_STOPPED } };
      };
    });
    await btn(permits(page), "株式会社ENGINE BASE の許可を止める").click();
    await expect.poll(() => m.bodies).toEqual([{ allowed: false }]);
    const eb = rowOf(permits(page), "株式会社ENGINE BASE");
    for (const text of ["申請あり", "待つ", "62 / 150 万"]) await expect(eb).toContainText(text);
    await expect(btn(permits(page), "株式会社ENGINE BASE に運営のキーを許可する")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "運営のキーの許可（申請 2）", exact: true }),
    ).toBeVisible();
    await expect(rowOf(costs(page), "株式会社ENGINE BASE")).toContainText("62 万 / 150 万");
    await expect.poll(() => permitPuts(m, ENGINE_BASE_ID)).toBe(1);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2);
  });

  test("K2025-UI-025 許可の失敗と 2 回押し：答えを待つ間その行のボタンは押せず口は 1 回。503 は頁の上に知らせ・表はそのまま・もう一度押して通ると知らせが消える。403 は表を読み直す", async ({
    page,
    baseURL,
  }) => {
    const h = held();
    let list = LLM_CUSTOM;
    const replies: (Reply | Promise<Reply>)[] = [
      h.reply,
      { status: 200, body: { data: { tenant_id: YAMADA_ID, status: "allowed", allowed_on: "2026-12-27" } } },
      { status: 403, body: FORBIDDEN_A },
    ];
    const m = await open(page, baseURL, (x) => {
      x.on.list = () => ({ status: 200, body: { data: list } });
      x.on.permit = () => replies.shift() ?? "abort";
    });
    const allow = btn(permits(page), "山田設計 に運営のキーを許可する");
    await allow.click();
    await expect.poll(() => permitPuts(m, YAMADA_ID)).toBe(1);
    await expectDisabled(allow);
    await allow.click({ force: true });
    h.release({ status: 503, body: DOWN_A });
    await expect(page.getByText(PERMIT_FAILED)).toBeVisible();
    await expect(rowOf(permits(page), "山田設計")).toContainText("申請あり");
    await expect.poll(() => permitPuts(m, YAMADA_ID)).toBe(1);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(1);
    list = LLM_ALLOWED; // 前の頼み（503）は着いている（知らせが出た後）
    await allow.click();
    await expect(rowOf(permits(page), "山田設計")).toContainText("許可・12/27");
    await expect(page.getByText(PERMIT_FAILED)).toHaveCount(0);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(2);
    await btn(permits(page), "株式会社ENGINE BASE の許可を止める").click();
    await expect.poll(() => permitPuts(m, ENGINE_BASE_ID)).toBe(1);
    await expect.poll(() => countLlm(m, LIST_GET)).toBe(3);
    await expect(page.getByText(PERMIT_FAILED)).toHaveCount(0);
  });
});
