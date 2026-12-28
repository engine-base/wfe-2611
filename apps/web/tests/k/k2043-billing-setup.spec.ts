// K-2043「支払い方法を登録する（/billing-setup）」と「請求書」の支払い方法の行、運営の引き落としの画面の試験（実 Chrome）。
//   正の絵：下見 /dev/mock/v2/v2-billing-setup（同じ部品 features/V2/billing-setup）。ログイン・役は本物、請求とプランの口は網の手前で差し替える（billing-mock.ts）。
//   決済の会社の script は偽物に替える（FAKE）。本物の会社へは出ない（出ようとしたら落とす）。行 ID は 11_tickets/K-2043.md の表。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { billingTaka, err, invalid, mockBilling, type BMock, type BillingA } from "./billing-mock";
import { overflowX } from "./f12-user-match";
import { BILLS_A, count, mockBills, NOW } from "./ops-bills-mock";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";

const HOME = "/billing-setup";
/** 欄は番号・期限・コードとも 1 つの入力。「0002」で終わる番号は断られる。確定までの呼び方と結末は本物と同じ形 */
const FAKE = `
window.Stripe = function (key) {
  window.__cardKey = key;
  const make = (type) => {
    const on = {}; const input = document.createElement("input");
    input.setAttribute("aria-label", type);
    input.addEventListener("input", () => {
      window.__cardLast = type === "cardNumber" ? input.value : window.__cardLast;
      const min = type === "cardNumber" ? 14 : 3;
      (on.change || []).forEach((f) => f({ empty: input.value === "", complete: input.value.length >= min }));
    });
    return {
      on: (n, f) => { (on[n] = on[n] || []).push(f); },
      update: (o) => { if ("disabled" in o) input.disabled = o.disabled; },
      mount: (box) => { box.append(input); (on.ready || []).forEach((f) => f()); },
      unmount: () => { input.value = ""; input.remove(); },
    };
  };
  return {
    elements: () => ({ create: make }),
    createPaymentMethod: async () => ({ paymentMethod: { id: "pm_1", card: { brand: "visa", last4: window.__cardLast.slice(-4), exp_month: 12, exp_year: 2031 } } }),
    confirmCardSetup: async (secret) => window.__cardLast.endsWith("0002")
      ? { error: { type: "card_error", code: "card_declined", message: "raw" } }
      : { setupIntent: { id: secret.replace("_secret", ""), status: "succeeded" } },
  };
};`;

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

async function open(page: Page, billing: BillingA = billingTaka(), script: string | null = FAKE): Promise<BMock> {
  const mk = await mockBilling(page, { billing });
  await page.route(/^https:\/\/([a-z.]+\.)?stripe\.com\//, (r) =>
    script !== null && r.request().url().endsWith("/stripe.js")
      ? r.fulfill({ status: 200, contentType: "text/javascript", body: script })
      : r.abort("failed"),
  );
  await loginAs(page, owner.token);
  await page.goto(HOME);
  await expect(heading(page, "支払い方法を登録する")).toBeVisible();
  return mk;
}
const heading = (page: Page, name: string) => page.getByRole("heading", { name, level: 1, exact: true });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function enter(page: Page, number: string): Promise<void> {
  await page.getByLabel("cardNumber").fill(number);
  await page.getByLabel("cardExpiry").fill("1231");
  await page.getByLabel("cardCvc").fill("123");
  await page.getByLabel(/^名義\*?$/).fill("TARO YAMADA");
}
const withPay = (over: Partial<BillingA["payment"]>): BillingA => {
  const b = billingTaka();
  return { ...b, payment: { ...b.payment, ...over } };
};
const VISA = { brand: "visa", last4: "4242", expires_on: "2028-12-31" };

test("K2043-UI-001 カードの道：プランを選ぶ → この画面の中でカードを入れる → 確認 → 確定。送るのは登録の番号だけ（カード番号・金額を送らない）。左のメニューは出ない", async ({
  page,
}) => {
  const mk = await open(page);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await btn(page, "カードの登録へ進む").click();
  await enter(page, "4242424242424242");
  await btn(page, "カードを登録する").click();
  await expect(page.getByText("カードを登録できました", { exact: true })).toBeVisible();
  await expect(page.getByText("Visa ···· 4242", { exact: true })).toBeVisible();
  expect(mk.count("cardSave"), "確定の前にカードの会社にしない").toBe(0);
  await btn(page, "確認へ進む").click();
  await btn(page, "確定する").click();
  await expect(heading(page, "カードでの支払いにしました")).toBeVisible();
  await expect
    .poll(() => mk.calls.filter((c) => c.op === "cardSave").map((c) => c.body))
    .toEqual([{ setup_ref: "setup_1" }]);
  await expect.poll(() => [mk.count("cardSetup"), mk.count("plan"), mk.count("contact")]).toEqual([1, 0, 0]);
  expect(JSON.stringify(mk.calls)).not.toContain("4242424242424242");
  await expect(page.getByRole("link", { name: "チケットの画面へ進む" })).toHaveAttribute("href", "/tickets");
  await expect(page.locator("body")).not.toContainText(/stripe/i);
});

test("K2043-UI-002 入力の誤りは欄の下に出て、口を呼ばない。断られたら請求書払いに切り替えられ、やり直しもできる", async ({
  page,
}) => {
  const mk = await open(page);
  await btn(page, "カードの登録へ進む").click();
  await btn(page, "カードを登録する").click();
  for (const text of ["カード番号", "有効期限", "セキュリティコード", "名義"])
    await expect(page.getByText(`${text}を入れてください`, { exact: true })).toBeVisible();
  expect(mk.count("cardSetup")).toBe(0);
  await enter(page, "4000000000000002");
  await expect(page.getByText("カード番号を入れてください", { exact: true })).toHaveCount(0);
  await btn(page, "カードを登録する").click();
  await expect(page.getByText("カード会社に断られました", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("raw");
  await enter(page, "4242424242424242");
  await btn(page, "もう一度登録する").click();
  await expect(page.getByText("カードを登録できました", { exact: true })).toBeVisible();
  await btn(page, "別のカードにする").click();
  await expect(page.getByLabel("cardNumber")).toHaveValue("");
});

test("K2043-UI-003 請求書払いの道：宛先を確かめて保存する。カードの口も決済の会社の script も使わない。口の 422 は欄の下に出る", async ({
  page,
}) => {
  const mk = await open(page);
  const out: string[] = [];
  page.on("request", (r) => (r.url().includes("stripe") ? out.push(r.url()) : undefined));
  await page.getByRole("radio", { name: /^請求書払い/ }).click();
  await btn(page, "請求書の宛先へ進む").click();
  await page.getByLabel(/^メール\*?$/).fill("keiri@");
  await btn(page, "確認へ進む").click();
  await expect(page.getByText("メールの形が違います", { exact: true })).toBeVisible();
  await page.getByLabel(/^メール\*?$/).fill("new@example.test");
  await btn(page, "確認へ進む").click();
  mk.script("contact", invalid("email", "このメールは使えません"));
  await btn(page, "確定する").click();
  await expect(page.getByText("このメールは使えません", { exact: true })).toBeVisible();
  await btn(page, "確認へ進む").click();
  await btn(page, "確定する").click();
  await expect(heading(page, "請求書払いにしました")).toBeVisible();
  await expect.poll(() => mk.last("contact")?.body["email"]).toBe("new@example.test");
  expect([mk.count("cardSetup"), mk.count("cardSave"), mk.count("cardRemove")]).toEqual([0, 0, 0]);
  expect(out).toEqual([]);
});

test("K2043-UI-004 カードの用意が無い環境：カードは「準備中」で選べず、請求書払いだけ進める", async ({ page }) => {
  await open(page, withPay({ card_ready: false, publishable_key: null }));
  await expect(page.getByText("準備中", { exact: true })).toBeVisible();
  await expectDisabled(page.getByRole("radio", { name: /^カード/ }));
  await expect(page.getByRole("radio", { name: /^請求書払い/ })).toBeChecked();
  await expect(btn(page, "請求書の宛先へ進む")).toBeEnabled();
});

test("K2043-UI-005 カードから請求書払いへ：引き落とし中（409）は理由を出して確認の段に残り、やり直すと外れる。宛先は 2 回送らない", async ({
  page,
}) => {
  const mk = await open(page, withPay({ method: "card", card: VISA }));
  await page.getByRole("radio", { name: /^請求書払い/ }).click();
  await btn(page, "請求書の宛先へ進む").click();
  await btn(page, "確認へ進む").click();
  mk.script("cardRemove", err(409, "E-PAY-008"));
  await btn(page, "確定する").click();
  await expect(page.locator(".k-callout")).toContainText("カードの引き落としが進んでいる");
  await btn(page, "確定する").click();
  await expect(heading(page, "請求書払いにしました")).toBeVisible();
  await expect.poll(() => [mk.count("contact"), mk.count("cardRemove")]).toEqual([1, 2]);
});

test("K2043-UI-006 本人確認の取り直しを求められたら小窓で確かめ、続きから確定する。プランも替える時は、支払い方法が済んだ後に 1 回だけ。プランだけ落ちたら支払い方法は済みと伝える", async ({
  page,
}) => {
  const mk = await open(page);
  await page.getByRole("radio", { name: /^ビジネス/ }).click();
  await btn(page, "カードの登録へ進む").click();
  await enter(page, "4242424242424242");
  await btn(page, "カードを登録する").click();
  await btn(page, "確認へ進む").click();
  mk.script("cardSave", err(403, "STEP_UP_REQUIRED"));
  mk.script("plan", err(503, "E-PAGE-003"));
  await btn(page, "確定する").click();
  const d = page.getByRole("dialog");
  await expect(d).toContainText("支払い方法を変える前に、本人か確かめます");
  await d.locator('input[type="password"]').fill("password-for-test");
  await d.getByRole("button", { name: "確かめる", exact: true }).click();
  await expect(page.locator(".k-callout")).toContainText("支払い方法は登録できました。プランは変えられませんでした。");
  await btn(page, "確定する").click();
  await expect(heading(page, "カードでの支払いにしました")).toBeVisible();
  await expect.poll(() => [mk.count("cardSave"), mk.count("plan")]).toEqual([2, 2]);
  await expect.poll(() => mk.last("plan")?.body).toEqual({ plan_key: "business" });
});

test("K2043-UI-007 カードの欄を読み込めない：黙って待たせず知らせ、請求書払いに切り替えられる。登録の口は呼ばない", async ({
  page,
}) => {
  const mk = await open(page, billingTaka(), null);
  await btn(page, "カードの登録へ進む").click();
  await expect(page.getByText("カードの欄を開けませんでした", { exact: true })).toBeVisible();
  expect(mk.count("cardSetup")).toBe(0);
  await btn(page, "請求書払いにする").click();
  await expect(heading(page, "請求書の宛先を確かめる")).toBeVisible();
});

test("K2043-UI-008 見られない人（403）は見られない、読めなければ「もう一度」で読み直せる", async ({ page }) => {
  const mk = await mockBilling(page);
  mk.script("billing", err(403, "FORBIDDEN"), "network");
  await loginAs(page, owner.token);
  await page.goto(HOME);
  await expect(page.locator('[data-code="E-PAGE-002"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-code="E-PAGE-007"]')).toBeVisible();
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(heading(page, "支払い方法を登録する")).toBeVisible();
});

test("K2043-UI-009 請求書の画面：支払い方法の行から登録の画面へ。引き落とせていなければ上に注意、カードの会社には振込先を出さない", async ({
  page,
}) => {
  const problem = { count: 1, amount_total: 16_500, month: "2025-10", deadline: "2025-11-08" };
  await mockBilling(page, { billing: withPay({ method: "card", card: VISA, problem }) });
  await loginAs(page, owner.token);
  await page.goto("/billing");
  await expect(page.locator(".k-ub-terms")).toContainText("カード Visa ···· 4242（有効期限 12/28）");
  await expect(page.locator(".k-callout")).toContainText("カードから引き落とせませんでした");
  await expect(page.locator(".k-callout")).toContainText("11/08 までに");
  await expect(page.locator(".k-ub-terms")).not.toContainText("振込先");
  await page.getByRole("link", { name: "支払い方法を変える", exact: true }).click();
  await expect(heading(page, "支払い方法を登録する")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(HOME);
});

test("K2043-UI-010 狭い幅（375）でも横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  await btn(page, "カードの登録へ進む").click();
  await expect(page.getByLabel("cardNumber")).toBeVisible();
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
});

test.describe("K-2043 運営", () => {
  const QUEUED = { ...BILLS_A[2]!, payment_method: "card" as const, card_state: "queued" as const };
  const start = async (page: Page, baseURL: string | undefined, rows = [QUEUED]) => {
    await page.clock.setFixedTime(NOW);
    const ops = await mockOps(page);
    ops.on.shell = () => ({
      status: 200,
      body: { data: shellOf({ operator: { member_id: "op", caps: ["money"] } }) },
    });
    const m = await mockBills(page);
    m.on.list = () => ({ status: 200, body: { data: rows } });
    await signInOps(page, local(baseURL), "/ops/billing", 1440);
    await expect(page.locator(".k-page-head h1")).toHaveText("請求");
    return m;
  };
  const CHARGE = "POST /api/v1/ops/invoices/card-charges";

  test("K2043-UI-011 まとめて出した後、カードの会社の請求書が在れば続けて引き落としを始める。残りが在れば続け、始められなかった数を隠さない", async ({
    page,
    baseURL,
  }) => {
    const m = await start(page, baseURL);
    const answers = [
      { started: 50, failed: 0, left: 1 },
      { started: 0, failed: 1, left: 0 },
    ];
    m.on.charge = () => ({ status: 200, body: { data: answers.shift() } });
    await btn(page, "10 月分をまとめて出す").click();
    await btn(page, "本人確認をして出す").click();
    await expect(page.getByRole("status")).toContainText("46 件の請求書を出しました");
    await expect(page.getByRole("status")).toContainText("カードの引き落としを 50 件始めました");
    await expect(page.getByRole("status")).toContainText("1 件は始められませんでした");
    await expect.poll(() => count(m, CHARGE)).toBe(2);
  });

  test("K2043-UI-012 待っている請求書が在る時だけ［カードの引き落としを始める］が出て、押すと始まる。断られた理由は字で出す", async ({
    page,
    baseURL,
  }) => {
    const m = await start(page, baseURL);
    await expect(page.getByRole("table")).toContainText("カード（引き落とし前）");
    m.on.charge = () => ({
      status: 409,
      body: { error: "conflict", code: "E-PAY-007", message: "カード払いは準備中です。請求書払いを選んでください" },
    });
    await btn(page, "カードの引き落としを始める（1 件）").click();
    await expect(page.getByRole("status")).toContainText("カード払いは準備中です");
    m.on.charge = () => ({ status: 200, body: { data: { started: 1, failed: 0, left: 0 } } });
    m.on.list = () => ({ status: 200, body: { data: [{ ...QUEUED, card_state: "charging" }] } });
    await btn(page, "カードの引き落としを始める（1 件）").click();
    await expect(page.getByRole("status")).toContainText("カードの引き落としを 1 件始めました");
    await expect(page.getByRole("button", { name: /^カードの引き落としを始める/ })).toHaveCount(0);
  });
});
