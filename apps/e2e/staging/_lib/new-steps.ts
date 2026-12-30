// 統合テスト（staging）の 12/24 以降の機能の 1 歩（K-2068）：目標と実績・台帳と 1 件・チケットの見え方と今日やること・片づけ。
//   字・役・口は画面のコードと同じ（合っているかは scripts/ci/k2068_staging_spec_test.py が見る）。見たい操作は全部画面で押す。
//   口を直に呼ぶのは、画面を開くための中身の用意・今日の候補に出すための開始日・片づけだけ（本人のログインの印・画面と同じブラウザから）
import { expect, type Locator, type Page, type Response } from "@playwright/test";
import { sideMenu } from "./dock-steps";
import { patchAs } from "./enter-steps";
import { button, tidyUp } from "./files-steps";
import type { Contents } from "./screen-steps";
import { API } from "./site";
import { answerOf, h1, jst, kPick, pathOf, pressFor, readAs } from "./steps";

/** 作った物。作った時点で 1 つずつ入れる（途中で落ちても、ここに在る物を片づける） */
export interface Made {
  ticket?: Contents["ticket"];
  goal?: string;
  entry?: string;
  ledger?: string;
  record?: Contents["record"];
  page?: Contents["page"];
}
const MARK = "統合テスト";
const dialog = (page: Page, name: string): Locator => page.getByRole("dialog", { name, exact: true });
const box = (at: Locator, name: string): Locator => at.getByRole("textbox", { name, exact: true });
const toast = (page: Page, text: string): Locator =>
  page.getByRole("region", { name: "知らせ" }).getByText(text).first();
async function idOf(r: Response, what: string): Promise<string> {
  expect(r.status(), `${what}：口が受ける`).toBe(201);
  const id = ((await r.json()) as { data?: { id?: string } }).data?.id;
  expect(id, `${what}：答えに id が在る`).toBeTruthy();
  return id!;
}

// ---------------------------------------------------------------- 口を直に呼ぶ（用意と片づけ）
async function ask(
  page: Page,
  method: "POST" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
): Promise<{ status: number; id: string }> {
  return page.evaluate(
    async ([url, m, json]) => {
      const token = window.localStorage.getItem("kaname.token") ?? "";
      const res = await fetch(url, {
        method: m,
        headers: {
          authorization: `Bearer ${token}`,
          "idempotency-key": crypto.randomUUID(),
          ...(json === null ? {} : { "content-type": "application/json" }),
        },
        ...(json === null ? {} : { body: json }),
      });
      const data = ((await res.json().catch(() => ({}))) as { data?: { id?: string } }).data;
      return { status: res.status, id: data?.id ?? "" };
    },
    [`${API}/api/v1${path}`, method, body === undefined ? null : JSON.stringify(body)] as const,
  );
}
async function put(page: Page, path: string, body: Record<string, unknown>): Promise<string> {
  const r = await ask(page, "POST", path, body);
  expect(r.status, `画面を開くための用意（${path}）`).toBe(201);
  expect(r.id, `用意した物の id（${path}）`).not.toBe("");
  return r.id;
}
interface TicketOf {
  number: string;
  scope_id: string;
  start_on: string | null;
}
async function ticketOf(page: Page, id: string): Promise<TicketOf> {
  const r = await readAs(page, `/tickets/${id}`);
  expect(r.status, "チケットが読める").toBe(200);
  return (r.data as { ticket: TicketOf }).ticket;
}
/** 画面を開くための中身。前の試験が作った物を使い、無い物だけ口で作る */
export async function fillContents(page: Page, made: Made, tag: string): Promise<Contents> {
  const ticket = made.ticket!;
  const { scope_id } = await ticketOf(page, ticket.id);
  made.goal ??= await put(page, "/goals", {
    title: `目標 ${MARK} ${tag}`,
    owner_kind: "scope",
    owner_scope_id: scope_id,
    target_value: 100,
  });
  if (!made.record) {
    made.ledger ??= await put(page, "/ledger-defs", {
      name: `${MARK}の台帳 ${tag}`,
      stages: [{ name: STAGE, color_key: "gray" }],
    });
    const title = `1 件 ${MARK} ${tag}`;
    made.record = { id: await put(page, "/records", { ledger_id: made.ledger, title }), title };
  }
  if (!made.page) {
    const title = `ナレッジ ${MARK} ${tag}`;
    // 本人の棚に置くので、ほかの人には出ない。書き終えると、読む形（見出し 1）で開く
    made.page = { id: await put(page, "/knowledge_pages", { shelf: "me", title, desc: "画面を順に開く" }), title };
    const out = await ask(page, "POST", `/knowledge_pages/${made.page.id}/publish`, {});
    expect(out.status, "ナレッジを書き終える").toBe(200);
  }
  const me = await readAs(page, "/me");
  const member = (me.data as { member?: { id?: string } } | null)?.member?.id ?? "";
  expect(member, "自分の id が読める").not.toBe("");
  return { ticket, goal: made.goal, record: made.record, page: made.page, member };
}

// ---------------------------------------------------------------- 目標
/** 目標の木の行（題がちょうど同じ物） */
const goalRow = (page: Page, title: string): Locator =>
  page.locator("button.k-v2tree-main").filter({ has: page.getByText(title, { exact: true }) });

export async function goalFlow(page: Page, made: Made, title: string): Promise<void> {
  expect((await page.goto("/goals"))?.status()).toBe(200);
  await expect(page.getByText("まだ目標がありません")).toBeVisible();
  await button(page, "目標を作る").click();
  const add = dialog(page, "目標を足す");
  await add.locator('input[name="title"]').fill(title);
  await box(add, "目標値").fill("100");
  await box(add, "単位").fill("件");
  made.goal = await idOf(await pressFor(page, button(add, "足す"), "POST", /^\/api\/v1\/goals$/), "目標を足す");
  await expect(add).toHaveCount(0);
  await expect(toast(page, "目標を足しました")).toBeVisible();

  await goalRow(page, title).click();
  const pane = page.getByRole("complementary", { name: `選んだ行：${title}`, exact: true });
  await button(pane, "実績を入れる").click();
  const entry = dialog(page, "実績を入れる");
  await entry.locator('input[name="value"]').fill("30");
  const saved = await pressFor(page, button(entry, "入れる"), "POST", /^\/api\/v1\/goals\/[^/]+\/entries$/);
  made.entry = await idOf(saved, "実績を入れる");
  await expect(entry).toHaveCount(0);
  await expect(goalRow(page, title), "数が替わる").toContainText("30 件 ／ 100 件");
  await page.reload();
  await expect(goalRow(page, title), "読み直しても残る").toContainText("30 件 ／ 100 件");
}

// ---------------------------------------------------------------- 台帳
const STAGE = "見込み";
/** カンバンの列「見込み 1 件」の中の 1 件 */
const recordCard = (page: Page, ledger: string, title: string): Locator =>
  page
    .getByRole("group", { name: `${ledger}のカンバン`, exact: true })
    .getByRole("region", { name: `${STAGE} 1 件`, exact: true })
    .getByRole("link", { name: title, exact: true });

export async function ledgerFlow(page: Page, made: Made, ledger: string, title: string): Promise<void> {
  expect((await page.goto("/settings/ledgers"))?.status()).toBe(200);
  await button(page, "台帳を足す").click();
  const add = dialog(page, "台帳を足す");
  await box(add, "名前").fill(ledger);
  made.ledger = await idOf(await pressFor(page, button(add, "足す"), "POST", /^\/api\/v1\/ledger-defs$/), "台帳を足す");
  await expect(page.getByRole("heading", { name: `会社の全部の台帳「${ledger}」の段階`, exact: true })).toBeVisible();
  await button(page, "段階を足す").click();
  const stage = dialog(page, "段階を足す");
  await box(stage, "名前").fill(STAGE);
  await button(stage, "足す").click();
  await expect(stage).toHaveCount(0);
  const saved = await pressFor(page, button(page, "保存する"), "PATCH", /^\/api\/v1\/ledger-defs\/[^/]+$/);
  expect(saved.status(), "台帳の形を保存する口が受ける").toBe(200);
  await expect(toast(page, "台帳の形を保存しました")).toBeVisible();
  await page.reload();
  const stages = page.getByRole("list", { name: "段階の並び", exact: true }).getByRole("listitem");
  await expect(stages, "読み直しても段階が残る").toHaveCount(1);
  await expect(stages).toContainText(STAGE);

  // 台帳でない画面から、左のメニューの「台帳」を開いて行く
  expect((await page.goto("/approvals"))?.status()).toBe(200);
  const group = button(sideMenu(page), "台帳");
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await group.click();
  await sideMenu(page)
    .getByRole("list", { name: "台帳の中", exact: true })
    .getByRole("link", { name: ledger, exact: true })
    .click();
  await expect.poll(() => pathOf(page), "左のメニューから台帳へ移る").toBe("/records");
  await expect(page.getByRole("heading", { name: `まだ${ledger}がありません`, exact: true })).toBeVisible();
  await button(page, `${ledger}を足す`).click();
  const row = dialog(page, `${ledger}を足す`);
  await box(row, "名前").fill(title);
  await box(row, "本文").fill("電話の予約を減らしたい");
  const id = await idOf(await pressFor(page, button(row, "足す"), "POST", /^\/api\/v1\/records$/), "1 件を足す");
  made.record = { id, title };
  await expect(recordCard(page, ledger, title)).toBeVisible();
  await page.reload();
  await recordCard(page, ledger, title).click();
  await expect.poll(() => pathOf(page), "題を押すと 1 件の画面へ移る").toBe(`/records/${id}`);
  await page.reload();
  await expect(h1(page, title), "読み直しても 1 件が残る").toBeVisible();
}

// ---------------------------------------------------------------- チケットの見え方
const viewOf = (page: Page): string | null => new URL(page.url()).searchParams.get("view");
async function openView(page: Page, name: string, view: string): Promise<void> {
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  await page.getByRole("navigation", { name: "チケットの見え方" }).getByRole("link", { name, exact: true }).click();
  await expect.poll(() => viewOf(page), `「${name}」に移る`).toBe(view);
}
const ticketCard = (page: Page, lane: string, title: string): Locator =>
  page
    .getByRole("group", { name: "状態ごとのチケット", exact: true })
    .getByRole("region", { name: lane, exact: true })
    .getByRole("link", { name: title, exact: true });

/** 今日やることに入れて確定する。候補に出るのは開始日か期限が来た物なので、先に開始日を今日にする */
export async function pickToday(page: Page, id: string, title: string): Promise<void> {
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const started = await patchAs(page, `/tickets/${id}`, { start_on: jst(0), expected_start_on: null });
  expect(started.status, "開始日を今日にする").toBe(200);
  await openView(page, "今日やること", "today");
  const body = page.getByRole("region", { name: "今日やること", exact: true });
  await expect(body.getByRole("table", { name: "今日やるチケットを選ぶ", exact: true })).toBeVisible();
  const mark = page.getByRole("checkbox", { name: `${title} を今日やる`, exact: true });
  await mark.check();
  const saved = await pressFor(page, button(body, "今日を確定する"), "PUT", /^\/api\/v1\/me\/task-day$/);
  expect(saved.status(), "今日を確定する口が受ける").toBe(200);
  await todayHas(page, title, "未着手");
  await page.reload();
  await todayHas(page, title, "未着手");
}
/** 確定した今日の分に、その 1 枚が決まった状態で在る */
async function todayHas(page: Page, title: string, stage: string): Promise<void> {
  const body = page.getByRole("region", { name: "今日やること", exact: true });
  await expect(body.getByRole("heading", { name: "今日やること 1", exact: true })).toBeVisible();
  await expect(body.getByText(/^朝の計画 \d+:\d{2} に確定/)).toBeVisible();
  await expect(body.getByRole("row").filter({ hasText: title })).toContainText(stage);
}
/** カンバン（未着手）・カレンダー（今日のマス）・ガント（棒）に出る */
export async function seenInViews(page: Page, id: string, title: string): Promise<void> {
  const { number, scope_id } = await ticketOf(page, id);
  await openView(page, "カンバン", "board");
  await expect(ticketCard(page, "未着手 1 件", title), "カンバンに出る").toBeVisible();

  const today = jst(0);
  const week = "日月火水木金土"[new Date(`${today}T00:00:00Z`).getUTCDay()];
  const day = `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日（${week}）を開く`;
  // 並べる日付は「開始日〜期限」（cal_by=span）。期限の日だけだと、月の終わりの回は次の月に出る
  expect((await page.goto(`/tickets?view=calendar&scope=${scope_id}&cal_by=span`))?.status()).toBe(200);
  await expect(page.locator("table.k-f7-calendar-table")).toHaveAttribute("data-basis", "range");
  const cell = page.getByRole("button", { name: day, exact: true, includeHidden: true }).locator("xpath=ancestor::td");
  await expect(cell.getByRole("link").filter({ hasText: number }), "カレンダーの今日のマスに出る").toBeVisible();

  expect((await page.goto(`/tickets?view=gantt&scope=${scope_id}`))?.status()).toBe(200);
  await expect(page.locator(".wx-bar").filter({ hasText: number }), "ガントに棒が出る").toBeVisible();
}
/** カンバンのカードを押して開いた窓で、作業中に替える。列が移り、読み直しても、今日やることでも作業中 */
export async function startWork(page: Page, title: string): Promise<void> {
  await openView(page, "カンバン", "board");
  await ticketCard(page, "未着手 1 件", title).click();
  const peek = page.locator('[role="dialog"].k-peek');
  const stage = peek
    .getByRole("region", { name: "属性", exact: true })
    .getByRole("combobox", { name: "状態", exact: true });
  await expect(stage).toContainText("未着手");
  const [saved] = await Promise.all([
    answerOf(page, "PATCH", /^\/api\/v1\/tickets\/[^/]+$/, "状態を替える"),
    kPick(page, stage, "作業中"),
  ]);
  expect(saved.status(), "状態を替える口が受ける").toBe(200);
  await expect(stage).toContainText("作業中");
  await button(peek.locator(".k-peek-head"), "閉じる").click();
  await expect(peek).toHaveCount(0);
  await expect(ticketCard(page, "作業中 1 件", title), "列が移る").toBeVisible();
  await page.reload();
  await expect(ticketCard(page, "作業中 1 件", title), "読み直しても残る").toBeVisible();
  await openView(page, "今日やること", "today");
  await todayHas(page, title, "作業中");
}

// ---------------------------------------------------------------- 片づけ
type GoalRow = { id: string; title: string; version: number };
async function goalsLeft(page: Page): Promise<GoalRow[]> {
  const r = await readAs(page, "/goals");
  expect(r.status, "目標の読み直し").toBe(200);
  return ((r.data as { rows?: GoalRow[] } | null)?.rows ?? []).filter((g) => g.title.includes(MARK));
}
async function drop(page: Page, path: string, read: string | null, what: string): Promise<void> {
  expect((await ask(page, "DELETE", path)).status, `${what}を消す`).toBe(200);
  if (read) expect((await readAs(page, read)).status, `${what}がもう開けない`).toBe(404);
}
/** 作った物を片づけ、消えた事を読み直す。1 つが消せなくても残りを片づけ、最後にまとめて赤にする。
 *  目標と台帳の形は消す口が無い：目標は実績を取り消して終える（画面から消える）・台帳は中を空にする */
export async function tidyNew(page: Page, made: Made): Promise<void> {
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const bad: string[] = [];
  const step = async (go: () => Promise<void>): Promise<void> => {
    try {
      await go();
    } catch (e) {
      bad.push(e instanceof Error ? e.message : String(e));
    }
  };
  const { record, page: note, entry } = made;
  if (record) await step(() => drop(page, `/records/${record.id}`, `/records/${record.id}`, "台帳の 1 件"));
  if (note) await step(() => drop(page, `/knowledge_pages/${note.id}`, `/knowledge_pages/${note.id}`, "ナレッジ"));
  if (entry) await step(() => drop(page, `/goal-entries/${entry}`, null, "実績"));
  await step(async () => {
    for (const g of await goalsLeft(page))
      expect((await ask(page, "POST", `/goals/${g.id}/end`, { version: g.version })).status, "目標を終える").toBe(200);
    expect(await goalsLeft(page), "試験の目標が画面に残っていない").toHaveLength(0);
  });
  await step(() => tidyUp(page, new Set()));
  expect(bad, "片づかなかった物").toEqual([]);
}
