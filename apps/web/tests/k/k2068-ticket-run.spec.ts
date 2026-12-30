// K-2068 の端から端の試験（PC の Chromium・チケットまわりの 3）：期限の印とあとに続く（P-30）・実行の後の手当て（P-31）・確認項目と決定の AI（P-32）。
//   本物の口・本物の DB。AI の答えだけは CI 用の PC の代わりが返す（_lib/e2e-1-ai.ts。口の呼び方は本物の Bridge と同じ）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { repliesOf } from "../_lib/agent-talk";
import { hideRealBridge, uniq } from "../_lib/api";
import { dock, dockTalk, showDock } from "../_lib/dock";
import { button, md, propRow, scopeIdOf, ticketAt, type Hand } from "../_lib/e2e-1";
import { aiPc, chatBox, replyTo, sendDraft, takeSoon, useAndCreate } from "../_lib/e2e-1-ai";
import {
  DELEGATE_RE,
  UPDATE_TICKET_RE,
  aiBand,
  answered,
  execBand,
  jstDay,
  linkCard,
  linkDialog,
  linkRow,
  linksOf,
  makeTicket,
  numRe,
  openCreateFromMenu,
  openSpecs,
  openTicket,
  showLinks,
  specBox,
  specsBlock,
  specsOf,
  submitLink,
  ticketRow,
} from "../_lib/f4-flow";
import { AI, artifactsOf } from "../_lib/f5-flow";
import { kPick } from "../_lib/kselect";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { pressDelegate } from "../_lib/prep";
import { watchPage, type Watch } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<{ me: Newcomer; h: Hand; watch: Watch }> {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const me = await newcomer(page, box, tag);
  return { me, h: { page, phone: false }, watch: watchPage(page) };
}
const clean = (w: Watch): void => expect(w.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
const DAY_PX = 32; // ガントの日の目盛りの 1 日の幅

/** ガントの棒をつかんで days 日ぶん右へ動かす */
async function dragBar(page: Page, bar: Locator, days: number): Promise<void> {
  await bar.click({ trial: true });
  const b = (await bar.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (days * DAY_PX) / 2, y, { steps: 5 });
  await page.mouse.move(x + days * DAY_PX, y, { steps: 5 });
  await page.mouse.up();
}

test("K2068-UI-109 会社の日数で期限間近の印が出て、あとに続く物も一緒に期限が動き、詰まりを手で上げられる。読み直しても残る", async ({
  page,
}) => {
  const { me, watch } = await enter(page, "期限の印");
  const tag = uniq();
  const near = `期限の近い仕事 ${tag}`;
  const [before, after] = [`先の仕事 ${tag}`, `後の仕事 ${tag}`];
  const nearId = await ticketAt(page, me, { title: near, due: jstDay(4) });
  const beforeId = await ticketAt(page, me, { title: before, start: jstDay(0), due: jstDay(2) });
  const afterId = await ticketAt(page, me, { title: after, start: jstDay(3), due: jstDay(5) });
  const beforeNo = (await ticketRow(beforeId)).number;
  const afterNo = (await ticketRow(afterId)).number;

  // 会社の日数を 5 日にすると、4 日後が期限のチケットに印が付く
  const nearRow = page
    .getByRole("table", { name: "チケットの一覧", exact: true })
    .locator(`tr[data-ticket="${nearId}"]`);
  const soon = nearRow.locator('.k-f7-due-mark[data-kind="soon"]');
  await page.goto("/tickets?view=all");
  await expect(nearRow).toBeVisible();
  await expect(soon, "既定の日数では、まだ印が無い").toHaveCount(0);
  await page.goto("/settings/company");
  const days = page
    .getByRole("region", { name: "期限と詰まりの印", exact: true })
    .getByRole("combobox", { name: "期限間近の日数", exact: true });
  await expect(days).toContainText("2 日");
  const signals = answered(page, "PATCH", /^\/api\/v1\/workspace\/signals$/);
  await kPick(page, days, "5 日");
  expect((await signals).status(), "日数を決める口が受ける").toBe(200);
  await expect(days).toContainText("5 日");
  await page.reload();
  await expect(days, "読み直しても会社の日数が残る").toContainText("5 日");
  await page.goto("/tickets?view=all");
  await expect(soon).toHaveText("あと 4 日");

  // 後の仕事に「先にやる」を付ける
  await openTicket(page, afterId, after);
  await showLinks(page);
  await button(linkCard(page), "つながりを足す").click();
  const link = linkDialog(page);
  await link.getByRole("radio", { name: /^先にやる/ }).check();
  await link.getByLabel("チケットを探す", { exact: true }).fill(before);
  await link
    .getByRole("list", { name: "候補", exact: true })
    .getByRole("button")
    .filter({ hasText: numRe(beforeNo) })
    .click();
  expect((await submitLink(page, link)).status(), "つなぐ口が受ける").toBe(201);
  await expect(linkRow(page, numRe(beforeNo))).toContainText("先にやる");

  // ガントで先の仕事の棒を 3 日後ろへ。続く物も一緒に動く
  await page.goto(`/tickets?view=gantt&scope=${await scopeIdOf(me.memberId)}`);
  await dragBar(page, page.locator(".wx-bar").filter({ hasText: beforeNo }), 3);
  const move = page.getByRole("dialog", { name: "期限を動かしますか", exact: true });
  await expect(move).toContainText(afterNo);
  await expect(move.getByRole("checkbox", { name: /あとに続くものも/ })).toBeChecked();
  await move.getByRole("textbox", { name: /^理由/ }).fill("先方の返事待ち");
  await move.getByRole("button", { name: /にする$/ }).click();
  await expect(page.getByText(/^期限を \d{2}\/\d{2} に変えました。あとに続く 1 件も動かしました/)).toBeVisible();
  const dues = [(await ticketRow(beforeId)).due_on, (await ticketRow(afterId)).due_on] as const;
  expect(dues[0]! > jstDay(2), "先の仕事の期限が後ろへ動く").toBe(true);
  expect(dues[1]! > jstDay(5), "続く仕事の期限も後ろへ動く").toBe(true);

  // 後の仕事を手で「詰まっています」と上げる
  await openTicket(page, afterId, after);
  await button(page, "「詰まっています」と上げる").click();
  const why = "先の仕事の返事が来ない";
  const up = page.getByRole("dialog", { name: "「詰まっています」と上げます", exact: true });
  await up.getByRole("textbox", { name: /^何に詰まっているか/ }).fill(why);
  const raised = answered(page, "PATCH", UPDATE_TICKET_RE);
  await button(up, "上げる").click();
  expect((await raised).status(), "詰まりを上げる口が受ける").toBe(200);
  const kept = async (): Promise<void> => {
    const bands = page.locator(".k-detail-bands");
    await expect(bands.locator('.k-f7-due-mark[data-kind="stuck"]')).toContainText("詰まっています");
    await expect(bands).toContainText(why);
    await expect(propRow(page, "due")).toContainText(md(dues[1]!));
  };
  await kept();
  await page.reload();
  await kept();
  await showLinks(page);
  await expect(linkRow(page, numRe(beforeNo)), "読み直してもつながりが残る").toContainText("先にやる");
  expect(await linksOf(afterId)).toHaveLength(1);
  await openTicket(page, beforeId, before);
  await expect(propRow(page, "due")).toContainText(md(dues[0]!));
  await page.goto("/tickets?view=all");
  await expect(
    page.locator(`tr[data-ticket="${afterId}"] .k-f7-due-mark[data-kind="stuck"]`),
    "一覧の行にも印",
  ).toBeVisible();
  clean(watch);
});

test("K2068-UI-110 任せた AI を止めて自分で直すに替え、任せ直した成果物を直す。実行の記録を「落ちた」で絞れ、読み直しても直した版が残る", async ({
  page,
}) => {
  const { me, watch } = await enter(page, "止める");
  const title = `見積のたたき台 ${uniq()}`;
  const id = await makeTicket(page, me, title, { specs: ["合計が合っている"] });
  const a = await aiPc(page, me);
  try {
    const delegate = async (): Promise<void> => {
      await openTicket(page, id, title);
      await a.pc.beat();
      const asked = answered(page, "POST", DELEGATE_RE);
      await pressDelegate(page);
      expect((await asked).status(), "任せる口が受ける").toBeLessThan(300);
    };
    await delegate();
    const first = await takeSoon(a, "任せると、自分の PC の仕事になる");
    expect(first).toMatchObject({ kind: "ticket", phase: "make", ticket_id: id });

    // 止める → 自分で直す
    await openTicket(page, id, title);
    await button(aiBand(page), "止める").click();
    const stopBox = page.getByRole("alertdialog", { name: "AI を止めます" });
    const stopped = answered(page, "POST", /^\/api\/v1\/action_runs\/[^/]+\/stop$/);
    await button(stopBox, "止める").click();
    expect((await stopped).status(), "止める口が受ける").toBe(201);
    const stopBand = page.locator(".k-band").filter({ hasText: "を止めました" });
    await expect(stopBand).toBeVisible();
    await a.w.finish(first.job_id, { state: "stopped", reason: "あなたが止めました" });
    await button(stopBand, "自分で直す").click();
    const taken = answered(page, "POST", /^\/api\/v1\/action_runs\/[^/]+\/takeover$/);
    await button(page.getByRole("alertdialog"), "自分で直す").click();
    expect((await taken).status(), "自分で直すの口が受ける").toBe(201);
    await expect(page.getByText(/自分で進めることにしました/).first()).toBeVisible();
    await expect(stopBand).toHaveCount(0);

    // もう一度任せ、返ってきた成果物を自分で直す
    await delegate();
    const second = await takeSoon(a, "任せ直すと、新しい仕事になる");
    expect(second.job_id).not.toBe(first.job_id);
    const end = await a.w.finish(second.job_id, { state: "done", result: AI.made, agent_session_id: a.session });
    expect(end).toEqual({ status: 201, outcome: "awaiting_approval" });
    await openTicket(page, id, title);
    await button(execBand(page), "自分で直す").click();
    const edit = page.getByRole("region", { name: "成果物を直す", exact: true });
    await expect(edit).toContainText("版 1 をもとに");
    const fixed = "見積のたたき台：合計 130,000 円（送料を足した）";
    await edit.getByRole("textbox", { name: "成果物の字", exact: true }).fill(fixed);
    const edited = answered(page, "POST", /^\/api\/v1\/approvals\/[^/]+\/edit$/);
    await button(edit, "直して保存する").click();
    expect((await edited).status(), "直す口が受ける").toBe(201);
    await expect(edit).toHaveCount(0);

    // 実行の記録を「落ちた」で絞る
    const logs = async (): Promise<void> => {
      await button(page, "実行の記録をすべて見る").click();
      const d = page.getByRole("dialog", { name: "実行の記録", exact: true });
      const filter = d.getByRole("group", { name: "絞り込み", exact: true });
      await expect(filter.getByRole("button", { name: /^すべて/ })).toHaveText(/2$/);
      await filter.getByRole("button", { name: /^落ちた/ }).click();
      await expect(d.getByRole("listitem")).toHaveCount(1);
      await expect(d.getByRole("listitem")).toContainText(/止まりました|やめました/);
    };
    await logs();
    await page.reload();
    await expect(page.getByText(fixed).first(), "読み直しても直した版が残る").toBeVisible();
    await logs();
    expect((await artifactsOf(id)).map((v) => v.text)).toEqual([AI.made, fixed]);
    clean(watch);
  } finally {
    await a.pc.close();
  }
});

test("K2068-UI-111 確認項目の案を AI に出してもらって作り、決定の小窓から一文と食い違いを AI に聞いて決定に残す。読み直しても残る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "決定の AI");
  const a = await aiPc(page, me);
  try {
    // 確認項目の案
    await openCreateFromMenu(page);
    await button(page, "AI の案を出す").click();
    const ask = "このチケットの確認項目の案を出してください。";
    await expect(chatBox(page)).toHaveValue(new RegExp(ask));
    await a.pc.beat();
    await sendDraft(h);
    const p = {
      title: `請求書を送る ${uniq()}`,
      body: "月末までに請求書を作って送ります。",
      checks: ["金額が合っている", "宛名が合っている"],
    };
    await replyTo(a, ask, "確認項目の案を出しました。", p);
    const id = await useAndCreate(h, me, p);

    // やり取りの書き込みを「決定にする」。小窓の AI 2 つは右のパネルの会話で答える
    await openTicket(page, id, p.title);
    await showDock(page, "talk");
    const said = "請求書は税込の金額で出すことにします";
    await dock(page).getByRole("textbox", { name: "書き込み", exact: true }).fill(said);
    const posted = answered(page, "POST", /^\/api\/v1\/tickets\/[^/]+\/messages$/);
    await button(dock(page), "書き込む").click();
    expect((await posted).status(), "書き込む口が受ける").toBe(201);
    const post = dock(page).locator("article.k-talk-post").filter({ hasText: said });
    const d = page.getByRole("dialog", { name: "決定にする", exact: true });
    const openDecision = async (): Promise<void> => {
      await showDock(page, "talk");
      await post.hover();
      await button(post, "決定にする").click();
      await expect(d.getByRole("textbox", { name: /^決めたこと/ })).toHaveValue(said);
    };
    const askAi = async (name: string, words: string, reply: string): Promise<void> => {
      await openDecision();
      await a.pc.beat();
      await button(d, name).click();
      await expect(d).toHaveCount(0);
      const talkBox = dockTalk(page).getByRole("textbox", { name: / に話す$/ });
      await expect(talkBox).toHaveValue(new RegExp(words));
      await expect(talkBox).toHaveValue(new RegExp(said));
      await talkBox.press("Enter");
      await replyTo(a, words, reply);
      await expect(repliesOf(dockTalk(page)).filter({ hasText: reply })).toBeVisible();
    };
    const decided = "請求書の金額は税込で書く";
    await askAi("AI に一文にまとめてもらう", "決定ログに残す一文にまとめてください", decided);
    await askAi("本文と食い違う所を AI に聞く", "本文が食い違う所を見つけて", "本文に税込と書かれていません");
    await openDecision();
    await d.getByRole("textbox", { name: /^決めたこと/ }).fill(decided);
    await button(d, "決定にする").click();
    await expect(d).toHaveCount(0);
    const kept = async (): Promise<void> => {
      // sec-decisions は見出しの id。行は、その見出しを持つ区画の中にある
      await expect(page.locator("#sec-decisions")).toHaveText("決定ログ（1）");
      const row = page.locator("section.k-section:has(#sec-decisions) .k-dec-item");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(decided);
    };
    await kept();
    await page.reload();
    await kept();
    await openSpecs(page, p.checks[0]!);
    for (const c of p.checks) await expect(specBox(page, c)).toBeVisible();
    await expect(specsBlock(page).getByRole("checkbox")).toHaveCount(p.checks.length);
    expect((await specsOf(id)).map((s) => s.title)).toEqual(p.checks);
    clean(watch);
  } finally {
    await a.pc.close();
  }
});
