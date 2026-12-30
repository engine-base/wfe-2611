// K-2068（P-20）：運営が会社に運営のキーを許し、上限を付ける → 上限に届いた会社の人が話すと止まり、使う AI を選ぶ画面へ移り、書きかけが残る →
//   運営の画面に「上限に届いて停止中」（PC）。ログイン・口・DB は本物。
//   直に置く物は 2 つ：試験だけのプラン（上限のあるプランの会社だけが費用の表に出る）と、使った量（有料の AI を呼ばないため）。どちらも自分の会社だけ。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { admin, hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { opsDesk, ownPlan, passKeyAgain, respRow, tenantOf, type OpsDesk, type OwnPlan } from "../_lib/e2e-4";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { btn, dialogOf, toastOf } from "../_lib/ops-dpa";
import { openScreen, watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let desk: OpsDesk | null = null;
let plan: OwnPlan | null = null;
let company: string | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(async () => {
  if (company) {
    await admin("delete from ops_llm_limits where target_tenant_id = $1", [company]);
    await admin("delete from usage_meters where tenant_id = $1", [company]);
    await admin("delete from llm_routes where tenant_id = $1", [company]);
  }
  company = null;
  await plan?.drop();
  plan = null;
  await desk?.close();
  desk = null;
});

const PLAN_MAN = 300;
const LIMIT_MAN = 5;
const WORDS = "来週の打ち合わせの準備を手伝ってほしい";
const PERMITS = "会社ごとの運営のキーの許可";
const COSTS = "会社ごとの使用量と上限";

test("K2068-UI-403 運営が会社に運営のキーを許して上限を付け、使った量が上限に届くと、会社の人の会話は止まって使う AI を選ぶ画面へ移り、書きかけが残る。運営の画面に「上限に届いて停止中」と出て、読み直しても残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const watch = watchPage(page);
  const me = await newcomer(page, box, "AI の上限");
  const tenantId = await tenantOf(me.memberId);
  company = tenantId;
  plan = await ownPlan(tenantId, `試験の上限 ${uniq()}`, PLAN_MAN);
  desk = await opsDesk(browser, "AI の上限");
  const { page: ops } = desk;

  // 会社の管理者：運営の許可が無い間は運営マネージドを選べず、頼み方が書いてある
  const managed = page.locator('input[name="llm-default"][value="managed"]');
  await openScreen(page, { path: "/settings/llm", h1: "AI の動かし方" });
  await expectDisabled(managed, "許可の前は選べない");
  await expect(page.getByText("運営に問い合わせて許可を頼んでください", { exact: false })).toBeVisible();

  // 運営：申請の無い会社（不要）の行から、最初の許可をする
  await openScreen(ops, { path: "/ops/llm", h1: "AI の動かし方と使用量" });
  await ops.locator('input[name="q-permits"]').fill(me.company);
  const permit = respRow(ops, PERMITS, me.company);
  const allow = permit.getByRole("button", { name: `${me.company} に運営のキーを許可する`, exact: true });
  const stop = permit.getByRole("button", { name: `${me.company} の許可を止める`, exact: true });
  await expect(permit).toContainText("不要");
  await allow.click();
  await expect(stop).toBeVisible();
  await expect(permit).not.toContainText("不要");

  // 会社の管理者：運営マネージドを選ぶ
  await openScreen(page, { path: "/settings/llm", h1: "AI の動かし方" });
  await managed.check();
  await btn(page, "保存する").click();
  await expect(toastOf(page, "AI の動かし方を保存しました")).toBeVisible();

  // 運営：許可を止める → 許可する
  await openScreen(ops, { path: "/ops/llm", h1: "AI の動かし方と使用量" });
  await ops.locator('input[name="q-permits"]').fill(me.company);
  await stop.click();
  await expect(permit).toContainText("申請あり");
  await allow.click();
  await expect(stop).toBeVisible();
  await expect(permit).not.toContainText("申請あり");

  // 運営：この会社だけの上限を付ける
  await ops.locator('input[name="q-costs"]').fill(me.company);
  const cost = respRow(ops, COSTS, me.company);
  await expect(cost).toContainText("上限内");
  await cost.getByRole("button", { name: `${me.company} の上限を変える`, exact: true }).click();
  const d = dialogOf(ops, "上限を変える");
  await d.locator('input[name="limit"]').fill(String(LIMIT_MAN));
  await d.locator('textarea[name="reason"]').fill("使いすぎを止めるため");
  await btn(d, "決める").click();
  await passKeyAgain(ops);
  await expect(cost).toContainText("個別");
  await expect(cost).toContainText("上限内");

  // 使った量が上限に届いた形にする
  await admin(
    `insert into usage_meters (tenant_id, meter_key, period_start, value)
     values ($1, 'llm.managed.anthropic.tokens', date_trunc('month', now() at time zone 'Asia/Tokyo')::date, $2)`,
    [tenantId, LIMIT_MAN * 10_000],
  );

  // 会社の人：話すと止まり、使う AI を選ぶ画面へ移る
  await page.goto("/ai/talk");
  const words = page.getByRole("textbox", { name: `${me.name}のAI に話す`, exact: true });
  await words.fill(WORDS);
  await page.locator(".k-aitalk-box").getByRole("button", { name: "送る", exact: true }).click();
  await expectArrived(page, /\/settings\/llm\?from=quota$/, { message: "使う AI を選ぶ画面へ移る" });
  await expect(
    page.getByText("今月の会社の AI の枠を使い切って止まったので、使う AI をここで選び直してください", { exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expectArrived(page, /\/ai\/talk/, { message: "会話へ戻れる" });
  await expect(words, "書きかけが残っている").toHaveValue(WORDS);

  // 運営：停止中と出る（読み直しても残る）
  for (const when of ["開き直した時", "読み直した時"]) {
    await openScreen(ops, { path: "/ops/llm", h1: "AI の動かし方と使用量" });
    await ops.locator('input[name="q-costs"]').fill(me.company);
    await expect(respRow(ops, COSTS, me.company), when).toContainText("上限に届いて停止中");
    await expect(ops.getByText(`${me.company}が今月の上限に届きました`, { exact: false }), when).toBeVisible();
  }
  expect(watch.take(), "会社の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(desk.watch.take(), "運営の側：ブラウザの誤りと 5xx が 0").toEqual([]);
});
