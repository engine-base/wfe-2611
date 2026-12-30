// K-2068 の端から端の試験の道具（受け持ち e2e-1・チケットまわり）。PC の形と iPhone の形が同じ流れを通る。
//   本物のログイン・本物の口・本物の DB。答えの差し替えはしない（届く頭の付け足し・この PC の Bridge を隠す・iPhone の http の越え方だけ）。
//   日付つきのチケットとマイルストーンの準備は、作る口を直に呼ぶ。見たい操作は全部画面で押す。固定の待ちは使わない
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { PW, admin, hideRealBridge, uniq } from "./api";
import { expectArrived } from "./arrive";
import {
  UPDATE_TICKET_RE,
  answered,
  docOf,
  esc,
  jstDay,
  makeTicket,
  numRe,
  openTicket,
  para,
  ticketRow,
} from "./f4-flow";
import { ANSWER_RE, assigneeOf, passOnScreen } from "./f8-flow";
import { kPick } from "./kselect";
import { ownIp, type Newcomer } from "./newcomer";
import { asPerson, teammate } from "./prep";
import { watchPage, type Watch } from "./screen-watch";
import { openHttp } from "./webkit-phone";
import { closeBtn, expandBtn, expectClosed, moveLink, peek } from "../k/peek-kit";

/** 押す人の手。iPhone の形なら指で触る */
export interface Hand {
  page: Page;
  phone: boolean;
}
export const press = (h: Hand, l: Locator): Promise<void> => (h.phone ? l.tap() : l.click());
/** 「2026-11-05」→「11/05」 */
export const md = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
export const button = (at: Page | Locator, name: string | RegExp): Locator =>
  at.getByRole("button", { name, exact: typeof name === "string" });
export const propRow = (page: Page, prop: string): Locator =>
  page.locator(`section.k-props .k-prop-row[data-prop="${prop}"]`);
const viewTab = (page: Page, name: string): Locator =>
  page.getByRole("navigation", { name: "チケットの見え方" }).getByRole("link", { name, exact: true });
/** チケットの画面を開き、見え方のタブを押す */
export async function openView(h: Hand, name: string, view: string): Promise<void> {
  expect((await h.page.goto("/tickets"))?.status()).toBe(200);
  await press(h, viewTab(h.page, name));
  await expectArrived(h.page, (u) => u.pathname === "/tickets" && u.searchParams.get("view") === view, {
    message: `「${name}」に移る`,
  });
}

// ---------------------------------------------------------------- 準備
interface At {
  title: string;
  start?: string;
  due: string;
  assignee?: string;
  milestone?: string;
}
type Row = Record<string, unknown>;
export const scopeIdOf = async (memberId: string): Promise<string> =>
  (await admin<{ s: string }>("select scope_id as s from members where id = $1", [memberId]))[0]!.s;
/** 開始日・期限・担当者・マイルストーンを決めたチケットを、作る口で 1 枚作る */
export async function ticketAt(page: Page, me: Newcomer, o: At): Promise<string> {
  const kinds = await asPerson(page, me.token, "GET", "/ticket_kinds");
  const kind = ((kinds.data as unknown as { id: string; name: string }[] | null) ?? []).find(
    (k) => k.name === "タスク",
  );
  if (!kind) throw new Error(`チケットの種類「タスク」が無い（口は ${kinds.status}）`);
  const r = await asPerson(page, me.token, "POST", "/tickets", {
    scope_id: await scopeIdOf(me.memberId),
    kind_id: kind.id,
    title: o.title,
    assignee_member_id: o.assignee ?? me.memberId,
    due_on: o.due,
    ...(o.start ? { start_on: o.start } : {}),
    ...(o.milestone ? { milestone_id: o.milestone } : {}),
    body: { doc: docOf(para("端から端の試験の準備")) },
  });
  if (r.status !== 201) throw new Error(`チケットを作る口が ${r.status}（${r.code ?? "code なし"}）`);
  const id = (r.data?.["id"] ?? (r.data?.["ticket"] as Row | undefined)?.["id"]) as string | undefined;
  if (!id) throw new Error("作ったチケットの id が答えに無い");
  return id;
}
/** 同じ会社の同じグループの人（招待で入った人にはグループが無いので、本人のグループにそろえる） */
export async function sameGroupMate(me: Newcomer, name: string): Promise<{ memberId: string; token: string }> {
  const m = await teammate(me, name);
  await admin("update members set scope_id = $1 where id = $2", [await scopeIdOf(me.memberId), m.memberId]);
  return m;
}
/** 一覧などで題名を押した後、そのチケットの頁まで行く（窓が開く形なら「中央で開く」→「このチケットに移動する」） */
export async function enterTicket(h: Hand, link: Locator, id: string, title: string): Promise<void> {
  const { page } = h;
  await press(h, link);
  const onPage = (u: URL): boolean => u.pathname === `/tickets/${id}`;
  await expectArrived(page, (u) => onPage(u) || Boolean(u.searchParams.get("open")), { message: "題名を押すと開く" });
  if (!onPage(new URL(page.url()))) {
    await press(h, expandBtn(page));
    await press(h, moveLink(page));
    await expectArrived(page, onPage, { message: "窓から詳細へ移る" });
  }
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
}
/** 開いている一覧・カンバンの上で題名を押し、窓で状態を作業中に替えて閉じる */
async function toDoing(h: Hand, link: Locator): Promise<void> {
  const { page } = h;
  await press(h, link);
  const stage = peek(page)
    .getByRole("region", { name: "属性", exact: true })
    .getByRole("combobox", { name: "状態", exact: true });
  await expect(stage).toContainText("未着手");
  const saved = answered(page, "PATCH", UPDATE_TICKET_RE);
  await kPick(page, stage, "作業中");
  expect((await saved).status(), "状態を替える口が受ける").toBe(200);
  await expect(stage).toContainText("作業中");
  await press(h, closeBtn(page));
  await expectClosed(page);
}

// ---------------------------------------------------------------- P-01 今日やること
export async function dayFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const tag = uniq();
  const [done, left] = [`終える仕事 ${tag}`, `残す仕事 ${tag}`];
  const dates = { start: jstDay(0), due: jstDay(3) };
  const doneId = await ticketAt(page, me, { title: done, ...dates });
  await ticketAt(page, me, { title: left, ...dates });
  await openView(h, "今日やること", "today");
  const body = page.getByRole("region", { name: "今日やること", exact: true });
  const head = (name: string): Locator => body.getByRole("heading", { name, exact: true });
  const mark = (name: string): Locator => page.getByRole("checkbox", { name, exact: true });
  await expect(body.getByRole("table", { name: "今日やるチケットを選ぶ", exact: true })).toBeVisible();
  for (const t of [done, left]) {
    if (!(await mark(`${t} を今日やる`).isChecked())) await press(h, mark(`${t} を今日やる`));
    await expect(mark(`${t} を今日やる`)).toBeChecked();
  }
  await press(h, button(body, "今日を確定する"));
  await expect(head("今日やること 2")).toBeVisible();
  await expect(body.getByText(/^朝の計画 \d+:\d{2} に確定/)).toBeVisible();
  // 完了にできるのは作業中のチケットだけなので、窓で作業中にしてから印を付ける
  await toDoing(h, body.getByRole("link", { name: done, exact: true }));
  await press(h, mark(`${done} を終わりにする`));
  await expect(head("完了 1")).toBeVisible();
  await expect(head("今日やること 1")).toBeVisible();
  await press(h, button(body, "残りを整理する"));
  await expect(head("残ったチケット 1")).toBeVisible();
  const tomorrow = button(page.getByRole("group", { name: `${left} の行き先`, exact: true }), "明日へ");
  await press(h, tomorrow);
  await expect(tomorrow).toHaveAttribute("aria-pressed", "true");
  await press(h, button(body, "今日を締める"));
  const closed = async (): Promise<void> => {
    await expect(body.getByText("今日のまとめ", { exact: true })).toBeVisible();
    await expect(body.getByText(/^終えたのは 1 件 · /)).toBeVisible();
  };
  await closed();
  await page.reload();
  await closed();
  await press(h, button(page.getByRole("group", { name: "いつの分を出すか", exact: true }), "明日"));
  await expectArrived(page, (u) => u.searchParams.get("date") === jstDay(1), { message: "明日の分に移る" });
  const row = body.getByRole("row").filter({ hasText: left });
  await expect(row, "送ったチケットが明日の分に出る").toBeVisible();
  await expect(row.locator(".k-badge")).toContainText("持ち越し");
  await expect(body.getByRole("row").filter({ hasText: done })).toHaveCount(0);
  expect((await ticketRow(doneId)).stage).toBe("done");
}

// ---------------------------------------------------------------- P-02 渡されたもの
/** 2 人目が自分の端末で、ログインの画面から入る */
async function mateEnters(
  browser: Browser,
  phone: boolean,
  base: string,
  memberId: string,
): Promise<{ ctx: BrowserContext; hand: Hand; watch: Watch }> {
  const [u] = await admin<{ email: string }>(
    `select u.email from members m join kaname_auth."user" u on u.id = m.auth_user_id where m.id = $1`,
    [memberId],
  );
  const ctx = await browser.newContext();
  if (phone) await openHttp(ctx, base);
  await ownIp(ctx, 72);
  const page = await ctx.newPage();
  await hideRealBridge(page);
  const watch = watchPage(page);
  const hand = { page, phone };
  await page.goto("/login");
  await page.getByLabel("メールアドレス", { exact: true }).fill(u!.email);
  await page.getByLabel("パスワード", { exact: true }).fill(PW);
  await press(hand, button(page, "次へ"));
  await expectArrived(page, /\/tickets$/, { message: "2 人目が入る" });
  return { ctx, hand, watch };
}
export async function handFlow(h: Hand, me: Newcomer, browser: Browser, base: string): Promise<void> {
  const name = "受ける 花子";
  const mate = await sameGroupMate(me, name);
  const title = `渡す仕事 ${uniq()}`;
  const id = await makeTicket(h.page, me, title);
  await openTicket(h.page, id, title);
  expect(await passOnScreen(h.page, name, { reason: "担当を替わってほしい" }), "渡す口が受ける").toBe(201);
  const { ctx, hand, watch } = await mateEnters(browser, h.phone, base, mate.memberId);
  try {
    const { page } = hand;
    const marks = page.locator('.k-f7-due-mark[data-kind="handed"]:visible');
    await expect(marks).toHaveCount(1);
    await expect(marks, "渡した人の印").toHaveText(`渡された：${me.name}`);
    const main = page.locator("#k-main");
    if (!hand.phone) {
      const chip = button(page.getByRole("group", { name: "絞りの札", exact: true }), /^渡されたもの\s*\d*$/);
      await expect(chip, "札の数が印の数と合う").toHaveText(/^渡されたもの\s*1$/);
      await press(hand, chip);
      await expectArrived(page, (u) => u.searchParams.get("handed") === "true", { message: "渡されたものに絞る" });
      await expect(marks).toHaveCount(1);
    }
    // スマホの行のリンクの名前には、印・番号・状態も入る
    await enterTicket(hand, main.getByRole("link", { name: new RegExp(esc(title)) }).first(), id, title);
    const answer = answered(page, "PATCH", ANSWER_RE);
    await press(hand, button(page.locator(".k-detail-bands"), "受ける"));
    expect((await answer).status(), "受ける口が受ける").toBe(200);
    await expect(propRow(page, "assignee")).toContainText(name);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(propRow(page, "assignee"), "読み直しても担当者").toContainText(name);
    await expect(button(page.locator(".k-detail-bands"), "受ける")).toHaveCount(0);
    await page.goto("/tickets");
    await expect(main.getByRole("link", { name: new RegExp(esc(title)) }).first()).toBeVisible();
    await expect(marks, "受けた後は印が消える").toHaveCount(0);
    expect(await assigneeOf(id)).toBe(mate.memberId);
    expect(watch.take(), "2 人目の画面の誤りと 5xx が 0").toEqual([]);
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- P-04 カンバン
export async function boardFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const title = `動かす仕事 ${uniq()}`;
  await makeTicket(page, me, title);
  await openView(h, "カンバン", "board");
  const board = page.getByRole("group", { name: "状態ごとのチケット", exact: true });
  const card = (lane: string): Locator =>
    board.getByRole("region", { name: lane, exact: true }).getByRole("link", { name: title, exact: true });
  await expect(card("未着手 1 件")).toBeVisible();
  await toDoing(h, card("未着手 1 件"));
  const moved = async (): Promise<void> => {
    await expect(card("作業中 1 件")).toBeVisible();
    await expect(board.getByRole("region", { name: "未着手 0 件", exact: true })).toBeAttached();
  };
  await moved();
  await page.reload();
  await moved();
}

// ---------------------------------------------------------------- P-05 まとめて変える
export async function bulkFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const [first, next] = ["前の担当 一郎", "次の担当 二郎"];
  const from = await sameGroupMate(me, first);
  const to = await sameGroupMate(me, next);
  const tag = uniq();
  const titles = [`まとめ 親 ${tag}`, `まとめ 子1 ${tag}`, `まとめ 子2 ${tag}`] as const;
  const ids: string[] = [];
  for (const [i, title] of titles.entries())
    ids.push(await ticketAt(page, me, { title, due: jstDay(3), ...(i > 0 ? { assignee: from.memberId } : {}) }));
  const numbers = await Promise.all(ids.map(async (id) => (await ticketRow(id)).number));
  await openView(h, "一覧", "all");
  const table = page.getByRole("table", { name: "チケットの一覧", exact: true });
  const bar = page.getByRole("group", { name: "選んだチケットをまとめて変える", exact: true });
  const dialog = (name: string): Locator => page.getByRole("dialog", { name, exact: true });
  const pick = (n: string): Locator => table.getByRole("checkbox", { name: `${n} を選ぶ`, exact: true });
  const pickAll = async (): Promise<void> => {
    for (const n of numbers) {
      if (!(await pick(n).isChecked())) await press(h, pick(n));
      await expect(pick(n)).toBeChecked();
    }
    await expect(bar.getByText("3 件を選んでいます", { exact: true })).toBeVisible();
  };
  const listed = (at: Locator, name: string | RegExp): Locator => at.getByRole("list", { name }).getByRole("listitem");
  const shut = async (d: Locator): Promise<void> => {
    await press(h, button(d.locator(".k-dialog-actions"), "閉じる"));
    await expect(d).toHaveCount(0);
  };

  // 期限：3 件とも変わる
  const due = jstDay(10);
  await pickAll();
  await press(h, button(bar, "期限を変える"));
  const dueBox = dialog("期限をまとめて変える");
  await dueBox.getByLabel(/^新しい期限/).fill(due);
  await dueBox.getByLabel(/^理由/).fill("先方の都合");
  await press(h, button(dueBox, "3 件を変える"));
  await expect(page.getByText(`3 件の期限を ${md(due)} に変えました`, { exact: true })).toBeVisible();
  await expect(bar).toHaveCount(0);

  // 担当者：ほかの人の 2 件はすぐ替わり、自分の 1 件は引き継ぎの頼みになる
  await pickAll();
  await press(h, button(bar, "担当者を変える"));
  const who = dialog("担当者をまとめて変える");
  await kPick(page, who.getByRole("combobox", { name: /^新しい担当者/ }), new RegExp(esc(next)));
  await who.getByLabel(/^理由/).fill("担当替え");
  await press(h, button(who, "3 件を変える"));
  const asked = dialog("引き継ぎを頼みました");
  await expect(listed(asked, "変えた")).toHaveCount(2);
  await expect(listed(asked, /^引き継ぎを頼んだ/)).toHaveCount(1);
  await expect(listed(asked, /^引き継ぎを頼んだ/)).toContainText(numbers[0]!);
  await shut(asked);

  // 親：選んだ中の 1 件を親にすると、その 1 件だけが訳つきで通らない
  await pickAll();
  await press(h, button(bar, "親チケットを変える"));
  const parent = dialog("親チケットをまとめて変える");
  await parent.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill(titles[0]);
  await parent.getByRole("radio", { name: new RegExp(esc(titles[0])) }).click();
  await press(h, button(parent, "親にする"));
  const refused = dialog("変えられなかったチケットがあります");
  await expect(listed(refused, "変えられなかった")).toHaveCount(1);
  await expect(listed(refused, "変えられなかった")).toContainText(numbers[0]!);
  await expect(listed(refused, "変えられなかった").locator(".k-list-bulk-why"), "訳が出る").toHaveText(/\S/);
  await expect(listed(refused, "変えた")).toHaveCount(2);
  await shut(refused);
  await expect(bar.getByText("1 件を選んでいます", { exact: true })).toBeVisible();
  await expect(pick(numbers[0]!), "通らなかった物は選んだまま").toBeChecked();

  // 読み直して残る：一覧の親子と、子の詳細の期限・担当者
  await page.reload();
  await expect(button(table, `${numbers[0]} の子 2 件を閉じる`)).toBeVisible();
  await openTicket(page, ids[1]!, titles[1]);
  await expect(propRow(page, "due")).toContainText(md(due));
  await expect(propRow(page, "assignee")).toContainText(next);
  const rows = await Promise.all(ids.map((id) => ticketRow(id)));
  expect(rows.map((r) => r.due_on)).toEqual([due, due, due]);
  expect(rows.map((r) => r.assignee_member_id)).toEqual([me.memberId, to.memberId, to.memberId]);
  expect(rows.map((r) => r.parent_ticket_id)).toEqual([null, ids[0], ids[0]]);
}

// ---------------------------------------------------------------- P-07 カレンダーとガント
interface Spans {
  title: string;
  number: string;
  scope: string;
  mate: string;
  milestone: string;
}
/** 開始日・期限・マイルストーンのあるチケットと、2 人目のマイルストーンの無いチケット */
async function spansOf(page: Page, me: Newcomer): Promise<Spans & { id: string }> {
  const mate = "並ぶ 三郎";
  const other = await sameGroupMate(me, mate);
  const tag = uniq();
  const milestone = `初回の納品 ${tag}`;
  const m = await asPerson(page, me.token, "POST", "/ticket_milestones", { name: milestone, due_on: jstDay(7) });
  expect(m.status, "マイルストーンを作る口が受ける").toBe(201);
  const dates = { start: jstDay(0), due: jstDay(2) };
  const title = `並べる仕事 ${tag}`;
  const id = await ticketAt(page, me, { title, ...dates, milestone: String(m.data?.["id"]) });
  await ticketAt(page, me, { title: `ほかの人の仕事 ${tag}`, ...dates, assignee: other.memberId });
  return { id, title, number: (await ticketRow(id)).number, scope: await scopeIdOf(me.memberId), mate, milestone };
}
/** 詳細で期限の時刻を 18:00 に決める（K-1966） */
async function setTime(h: Hand, id: string, title: string): Promise<void> {
  const { page } = h;
  await openTicket(page, id, title);
  await press(h, button(propRow(page, "due"), "時刻を決める"));
  const d = page.getByRole("dialog", { name: "期限を変える", exact: true });
  await d.getByLabel("時刻", { exact: true }).fill("18:00");
  await d.locator("textarea[name='due-reason']").fill("夕方までに");
  const saved = answered(page, "PATCH", UPDATE_TICKET_RE);
  await press(h, button(d, `${md(jstDay(2))} にする`));
  expect((await saved).status(), "時刻を決める口が受ける").toBe(200);
  await expect(button(propRow(page, "due"), "18:00")).toBeVisible();
  await page.reload();
  await expect(button(propRow(page, "due"), "18:00"), "読み直しても時刻が残る").toBeVisible();
}
export async function calendarFlow(h: Hand, me: Newcomer): Promise<Spans> {
  const { page } = h;
  const s = await spansOf(page, me);
  await setTime(h, s.id, s.title);
  expect((await page.goto(`/tickets?view=calendar&scope=${s.scope}`))?.status()).toBe(200);
  const grid = page.locator("table.k-f7-calendar-table");
  const unit = (name: string): Locator => button(page.getByRole("group", { name: "月か週か", exact: true }), name);
  const today = jstDay(0);
  const [m, d] = [Number(today.slice(5, 7)), Number(today.slice(8, 10))];
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  // スマホの月は日の数字の形が変わるので、読み上げの名前でセルを引く
  const cell = page
    .getByRole("button", { name: `${m}月${d}日（${"日月火水木金土"[dow]}）を開く`, exact: true, includeHidden: true })
    .locator("xpath=ancestor::td");
  await expect(grid).toBeVisible();
  const basis = page.getByRole("combobox", { name: "並べる日付", exact: true });
  await kPick(page, basis, "開始日〜期限");
  await expect(grid).toHaveAttribute("data-basis", "range");
  const bar = cell.locator("li[data-days]").filter({ hasText: numRe(s.number) });
  // 帯は 3 日ぶん。土曜をまたぐ分は次の週の頭から続く
  const days = Math.min(3, 7 - dow);
  await expect(bar).toHaveAttribute("data-days", String(days));
  await press(h, unit("週"));
  const week = async (): Promise<void> => {
    await expect(grid).toHaveAttribute("data-span", "week");
    await expect(basis).toContainText("開始日〜期限");
    await expect(unit("週")).toHaveAttribute("aria-pressed", "true");
    // PC の週は 1 本の帯。スマホの週は日が縦に並ぶので帯にせず、掛かる日のそれぞれに出す
    if (!h.phone) await expect(grid).toHaveAttribute("data-basis", "range");
    await expect(grid.getByRole("link").filter({ hasText: numRe(s.number) })).toHaveCount(h.phone ? days : 1);
    const item = cell.getByRole("link").filter({ hasText: numRe(s.number) });
    await expect(item).toBeVisible();
    await expect(item, "何日にも掛かる帯は、終わりの時刻と分かる形").toContainText("〜18:00");
    const q = new URL(page.url()).searchParams;
    expect([q.get("cal_by"), q.get("cal_unit")], "見え方が URL に残る").toEqual(["span", "week"]);
  };
  await week();
  await page.reload();
  await week();
  return s;
}
/** ガントを担当者ごと・マイルストーンごとにまとめ、読み直しても同じ（PC だけ） */
export async function ganttFlow(h: Hand, me: Newcomer, s: Spans): Promise<void> {
  const { page } = h;
  expect((await page.goto(`/tickets?view=gantt&scope=${s.scope}`))?.status()).toBe(200);
  const by = page.getByRole("combobox", { name: "まとめ方", exact: true });
  const rows = (text: string): Locator => page.locator(".wx-grid .wx-row[data-id]").filter({ hasText: text });
  await expect(page.locator(".wx-bar").filter({ hasText: numRe(s.number) })).toBeVisible();
  const grouped = async (kind: string, label: string, heads: readonly string[]): Promise<void> => {
    await expect.poll(() => new URL(page.url()).searchParams.get("gantt_by")).toBe(kind);
    await expect(by).toContainText(label);
    for (const head of heads) await expect(rows(head), head).toHaveCount(1);
  };
  await kPick(page, by, "担当者");
  await grouped("assignee", "担当者", [`${me.name}（1）`, `${s.mate}（1）`]);
  await kPick(page, by, "マイルストーン");
  const heads = [`${s.milestone}（1）`, "マイルストーンなし（1）"];
  await grouped("milestone", "マイルストーン", heads);
  await page.reload();
  await grouped("milestone", "マイルストーン", heads);
}
