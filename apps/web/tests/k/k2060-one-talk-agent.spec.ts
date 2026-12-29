// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」のうち、PC の会話で送る・送れない・読めない時の動き（実 Chrome）。行 K2060-UI-005（11_tickets/K-2060.md）。
//   本物の口と DB・本物の Bridge の輪で開き、CLI だけ偽物。落とす口だけを網の手前で差し替える。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { startAgentBridge, type AgentBridge } from "../_lib/agent-bridge";
import {
  attachTo,
  attachedOf,
  boxOf,
  mineOf,
  plusOf,
  repliesOf,
  rewriteLast,
  sayTo,
  talkOf,
  workOf,
} from "../_lib/agent-talk";
import { admin, ensureGoalKind, hideRealBridge, loginAs, setupStep, signupViaApi } from "../_lib/api";

let bridges: AgentBridge[] = [];
test.afterEach(() => {
  for (const b of bridges) b.stop();
  bridges = [];
});

const SAY = /\/api\/auth-ext\/agent\/(say|steer)$/;
const STATE = /\/api\/auth-ext\/agent\/state(\?|$)/;
const ANSWER = /\/api\/auth-ext\/agent\/answer/;
const TXT = { name: "メモ.txt", mimeType: "text/plain", buffer: Buffer.from("資料の中身") };
const DOWN = {
  status: 503,
  contentType: "application/json",
  body: JSON.stringify({ code: "UNAVAILABLE", message: "いま混み合っています" }),
};

async function open(page: Page, at = "/onboard/interview"): Promise<void> {
  await hideRealBridge(page);
  const u = await signupViaApi();
  bridges.push(await startAgentBridge(u.token));
  await setupStep(u.memberId, 2);
  await ensureGoalKind();
  await admin(
    "insert into goals (tenant_id, scope_id, kind_id, period_start, period_end, target_value, created_by) values ($1, $2, 'seed', '2026-10-01', '2026-12-31', 12000000, $3)",
    [u.tenantId, u.scopeId, u.memberId],
  );
  await loginAs(page, u.token);
  await page.goto(at);
}
async function openTalk(page: Page): Promise<void> {
  await open(page);
  await expect(boxOf(page)).toBeEnabled({ timeout: 20_000 });
}
async function replied(page: Page): Promise<void> {
  await expect(repliesOf(page).last()).toBeVisible({ timeout: 30_000 });
  await expect(workOf(page)).toHaveCount(0, { timeout: 30_000 });
}
const drafts = (page: Page): Promise<string> =>
  page.evaluate(() =>
    Object.entries(window.sessionStorage)
      .filter(([k]) => k.startsWith("kaname.agent.draft."))
      .map(([, v]) => v)
      .join("\n"),
  );

test("K2060-UI-005 送り始めに欄と書きかけの控えが空になり、応えを待つ間も続きを送れて、書いた順に届く", async ({
  page,
}) => {
  await openTalk(page);
  const sent: string[] = [];
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  await page.route(SAY, async (route) => {
    sent.push((route.request().postDataJSON() as { text: string }).text);
    if (sent.length === 1) await gate;
    await route.continue();
  });
  await sayTo(page, "1 つ目の言葉");
  await expect.poll(() => sent).toEqual(["1 つ目の言葉"]);
  await expect(boxOf(page)).toHaveValue("");
  await expect.poll(() => drafts(page), "控えにも残らない").toBe("");
  await sayTo(page, "2 つ目の言葉");
  await expect(boxOf(page)).toHaveValue("");
  await boxOf(page).fill("書きかけ");
  await expect.poll(() => sent, "1 つ目の応えが来るまで 2 つ目は出ない").toEqual(["1 つ目の言葉"]);
  release();
  await expect(talkOf(page)).toContainText("2 つ目の言葉", { timeout: 20_000 });
  // 動き出す前の仕事には渡せず（409）、並べ直すことがある。言葉の順だけを見る
  await expect.poll(() => [...new Set(sent)]).toEqual(["1 つ目の言葉", "2 つ目の言葉"]);
  await expect(boxOf(page), "送っている間に書いた字は残る").toHaveValue("書きかけ");
});

test("K2060-UI-005 資料つきで送れなかった時は、字と資料が欄にだけ戻る。もう一度送ると資料も届く", async ({ page }) => {
  await openTalk(page);
  await attachTo(page, TXT);
  await page.route(SAY, (route) => route.fulfill(DOWN));
  await sayTo(page, "資料を見て");
  await expect(page.locator(".k-aitalk-box .k-aitalk-why")).toContainText("字と資料は残っています", {
    timeout: 20_000,
  });
  await expect(boxOf(page)).toHaveValue("資料を見て");
  await expect(attachedOf(page)).toHaveCount(1);
  await expect(mineOf(page), "会話の側には出さない").toHaveCount(0);
  await page.unroute(SAY);
  const out = page.waitForRequest(SAY);
  await boxOf(page).press("Enter");
  expect((await out).postDataJSON()).toMatchObject({ text: "資料を見て", attachment_ids: [expect.any(String)] });
  await expect(attachedOf(page), "送れたら資料は外れる").toHaveCount(0);
  await expect(mineOf(page).last()).toContainText("資料を見て", { timeout: 20_000 });
});

test("K2060-UI-005 許可の答えが届かなかった時は、一言も問いも残り、もう一度答えられる", async ({ page }) => {
  await openTalk(page);
  await sayTo(page, "下書きを消して");
  const ask = talkOf(page).getByRole("group", { name: "許可の問い" });
  await expect(ask).toBeVisible({ timeout: 20_000 });
  const note = page.getByRole("textbox", { name: "一言添える" });
  await note.fill("控えを取ってから");
  await page.route(ANSWER, (route) => route.fulfill(DOWN));
  await ask.getByRole("button", { name: "許可しない" }).click();
  await expect(talkOf(page)).toContainText("いま混み合っています", { timeout: 20_000 });
  await expect(note).toHaveValue("控えを取ってから");
  await expect(ask.getByRole("button", { name: "許可しない" })).toBeEnabled();
  await page.unroute(ANSWER);
  await ask.getByRole("button", { name: "許可しない" }).click();
  await expect(ask).toHaveCount(0, { timeout: 20_000 });
  await expect(repliesOf(page).last()).toContainText("控えを取ってから", { timeout: 20_000 });
});

test("K2060-UI-005 会話を読めない時は 0 件の形にせず「もう一度読む」。読んだ後に落ちた時は、会話も書く欄も残る", async ({
  page,
}) => {
  let down = true;
  await page.route(STATE, (route) => (down ? route.fulfill(DOWN) : route.continue()));
  await open(page);
  await expect(page.getByRole("heading", { name: "会話を読めませんでした" })).toBeVisible({ timeout: 20_000 });
  await expect(talkOf(page).locator('[data-row="opening"]')).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "もう一度読む" }).click();
  await expect(boxOf(page)).toBeEnabled({ timeout: 20_000 });
  await sayTo(page, "うちは受託の会社です");
  await replied(page);

  down = true;
  await boxOf(page).fill("書きかけ");
  // 回線が切れて戻った時の読み直しを落とす
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await expect(talkOf(page)).toContainText("会話を読み直せませんでした", { timeout: 45_000 });
  await expect(mineOf(page).last()).toContainText("うちは受託の会社です");
  await expect(boxOf(page)).toHaveValue("書きかけ");
  down = false;
  await talkOf(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(talkOf(page)).not.toContainText("会話を読み直せませんでした", { timeout: 20_000 });
});

test("K2060-UI-005 知らせが重なり資料が 5 個付いても、低い窓で書く欄と送るボタンが見える", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.route(STATE, async (route) => {
    const res = await route.fetch();
    const json = (await res.json()) as { data: Record<string, unknown> };
    const data = {
      ...json.data,
      stopped: { job_id: "j", reason: "長い訳です。".repeat(20) },
      waiting_on: { conversation_id: "c", title: "別の会話", asking: false },
      usage: { five_hour: { utilization: 0.95, resets_at: "2026-12-29T09:00:00Z" } },
    };
    await route.fulfill({ response: res, json: { ...json, data } });
  });
  await openTalk(page);
  await expect(page.locator(".k-aitalk-notes .k-callout")).toHaveCount(3);
  const chooser = page.waitForEvent("filechooser");
  await plusOf(page, "資料・画像を付ける");
  await (await chooser).setFiles([1, 2, 3, 4, 5].map((n) => ({ ...TXT, name: `資料 ${n}.txt` })));
  await expect(attachedOf(page)).toHaveCount(5, { timeout: 20_000 });
  await boxOf(page).fill("頼む");
  await boxOf(page).scrollIntoViewIfNeeded();
  await expect(boxOf(page)).toBeInViewport({ ratio: 1 });
  await expect(talkOf(page).getByRole("button", { name: "送る", exact: true })).toBeInViewport({ ratio: 1 });
});

test("K2060-UI-005 返事の「もう一度」で、同じ言葉をもう一度言う", async ({ page }) => {
  await openTalk(page);
  await sayTo(page, "うちは受託の会社です");
  await replied(page);
  await repliesOf(page).last().getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(mineOf(page)).toHaveCount(2, { timeout: 20_000 });
  await expect(mineOf(page).last()).toContainText("うちは受託の会社です");
});

test("K2060-UI-005 書き直した言葉が送れなかった時は、「もう一度送る」でも、その時点からの新しい会話へ送る", async ({
  page,
}) => {
  await openTalk(page);
  await sayTo(page, "うちは受託の会社です");
  await replied(page);
  await page.route(SAY, (route) => route.fulfill(DOWN));
  const first = page.waitForRequest(SAY);
  await rewriteLast(page, "うちは製造の会社です");
  const from = ((await first).postDataJSON() as { branch_from?: string }).branch_from;
  expect(from).toEqual(expect.any(String));
  const again = talkOf(page).getByRole("button", { name: "もう一度送る" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  await page.unroute(SAY);
  const second = page.waitForRequest(SAY);
  await again.click();
  expect((await second).postDataJSON()).toMatchObject({ text: "うちは製造の会社です", branch_from: from });
  await expect(mineOf(page).last()).toContainText("うちは製造の会社です", { timeout: 20_000 });
});

test("K2060-UI-005 見ている物を × で外すと、送る時も書き直して送る時も添えない", async ({ page }) => {
  await open(page, "/onboard/draft");
  await page.locator("[data-card='goals']").getByRole("button", { name: "会話で直す" }).click({ timeout: 20_000 });
  await expect(boxOf(page)).toBeEnabled({ timeout: 20_000 });
  await page.getByRole("button", { name: "見ている物を添えない" }).click();
  await expect(page.locator(".k-aitalk-seeing")).toHaveCount(0);
  const first = page.waitForRequest(SAY);
  await sayTo(page, "うちは受託の会社です");
  expect((await first).postDataJSON()).not.toHaveProperty("context.selected");
  await replied(page);
  const again = page.waitForRequest(SAY);
  await rewriteLast(page, "うちは製造の会社です");
  const body = (await again).postDataJSON() as Record<string, unknown>;
  expect(body).toHaveProperty("branch_from");
  expect(body).not.toHaveProperty("context.selected");
});

test.describe("スマホ", () => {
  // 名乗り（userAgent）は替えない：ログインの印は、作った時の名乗りと結ばれている
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("K2060-UI-005 スマホの Enter は、書く欄でも書き直す欄でも改行。送るのはボタン", async ({ page }) => {
    await openTalk(page);
    await boxOf(page).fill("うちは受託の会社です");
    await boxOf(page).press("Enter");
    await expect(boxOf(page)).toHaveValue("うちは受託の会社です\n");
    await talkOf(page).getByRole("button", { name: "送る", exact: true }).tap();
    await replied(page);
    await mineOf(page).last().getByRole("button", { name: "書き直す" }).tap();
    const edit = page.getByRole("textbox", { name: "言葉を書き直す" });
    await edit.fill("うちは製造の会社です");
    await edit.press("Enter");
    await expect(edit, "送らずに改行が入る").toHaveValue("うちは製造の会社です\n");
    await page.getByRole("button", { name: "書き直して送る" }).tap();
    await expect(mineOf(page).last()).toContainText("うちは製造の会社です", { timeout: 20_000 });
  });
});
