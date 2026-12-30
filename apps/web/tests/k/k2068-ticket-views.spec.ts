// K-2068 の端から端の試験（PC の Chromium・チケットまわりの 2）：カンバン（P-04）・まとめて変える（P-05）・条件のまとまり（P-06）・カレンダーとガント（P-07）。
//   本物の口・本物の DB。流れは _lib/e2e-1.ts（iPhone の形と同じ手順）。条件のまとまりは PC だけなのでここに書く
import { expect, test, type Page } from "@playwright/test";
import { admin, hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import {
  boardFlow,
  bulkFlow,
  button,
  calendarFlow,
  ganttFlow,
  sameGroupMate,
  scopeIdOf,
  ticketAt,
  type Hand,
} from "../_lib/e2e-1";
import { answered, esc, jstDay } from "../_lib/f4-flow";
import { SAVED_RE } from "../_lib/f7-flow";
import { kPick } from "../_lib/kselect";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<{ me: Newcomer; h: Hand; watch: Watch }> {
  await ownIp(page.context(), 73);
  await hideRealBridge(page);
  const me = await newcomer(page, box, tag);
  return { me, h: { page, phone: false }, watch: watchPage(page) };
}
const clean = (w: Watch): void => expect(w.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);

test("K2068-UI-105 カンバン：窓で状態を替えると列が移る。読み直しても残る", async ({ page }) => {
  const { me, h, watch } = await enter(page, "カンバン");
  await boardFlow(h, me);
  clean(watch);
});

test("K2068-UI-106 一覧で 3 件を選び、期限・担当者・親をまとめて変える。通らない物は訳つきで分かれ、読み直しても残る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "まとめて");
  await bulkFlow(h, me);
  clean(watch);
});

test("K2068-UI-107 「どれか 1 つに当てはまる」まとまりで絞り、グループの検索条件として保存する。開き直しても同じ並び", async ({
  page,
}) => {
  const { me, watch } = await enter(page, "まとまり");
  const tag = uniq();
  const mate = await sameGroupMate(me, "別の担当 花子");
  const scope = await scopeIdOf(me.memberId);
  const mine = await ticketAt(page, me, { title: `自分の仕事 ${tag}`, due: jstDay(3) });
  await ticketAt(page, me, { title: `外れる仕事 ${tag}`, due: jstDay(20), assignee: mate.memberId });
  const near = await ticketAt(page, me, { title: `期限の合う仕事 ${tag}`, due: jstDay(5), assignee: mate.memberId });

  expect((await page.goto(`/tickets?view=all&scope=${scope}`))?.status()).toBe(200);
  const rows = page.getByRole("table", { name: "チケットの一覧", exact: true }).locator("tbody tr[data-ticket]");
  const order = (): Promise<string[]> => rows.evaluateAll((all) => all.map((e) => e.getAttribute("data-ticket") ?? ""));
  await expect(rows).toHaveCount(3);
  await button(page.getByRole("region", { name: "検索条件", exact: true }), "詳しく").click();
  const builder = page.getByRole("region", { name: "条件を組む", exact: true });
  await button(builder, "＋ まとまり").click();
  const terms = builder.getByRole("list", { name: "まとまりの条件", exact: true }).getByRole("listitem");
  const pick = (n: number, name: string, value: string | RegExp): Promise<void> =>
    kPick(page, terms.nth(n).getByRole("combobox", { name, exact: true }), value);
  await expect(terms).toHaveCount(1);
  await pick(0, "項目", "担当者");
  await pick(0, "値", new RegExp(esc(me.name)));
  await button(builder, "＋ このまとまりに条件").click();
  await expect(terms).toHaveCount(2);
  await pick(1, "項目", "期限");
  await pick(1, "値", "範囲を決める");
  await terms.nth(1).getByLabel("から", { exact: true }).fill(jstDay(4));
  await terms.nth(1).getByLabel("まで", { exact: true }).fill(jstDay(6));
  await button(builder, "この条件で見る").click();
  const groups = `any,assignee_id:${me.memberId},due_on:${jstDay(4)}_${jstDay(6)}`;
  await expect.poll(() => new URL(page.url()).searchParams.get("groups")).toBe(groups);
  await expect(rows, "どちらかに当てはまる 2 件だけ").toHaveCount(2);
  const shown = await order();
  expect([...shown].sort()).toEqual([mine, near].sort());
  const chip = page
    .getByRole("group", { name: "条件のまとまり", exact: true })
    .getByRole("button", { name: / または / });
  await expect(chip).toBeVisible();

  // グループの検索条件として保存する
  const [g] = await admin<{ name: string }>("select name from scopes where id = $1", [scope]);
  const name = `急ぎか自分 ${tag}`;
  await button(builder, "検索条件を保存").click();
  const d = page.getByRole("dialog", { name: "検索条件を保存", exact: true });
  await d.getByRole("textbox", { name: "名前", exact: true }).fill(name);
  await d.getByText(`${g!.name}グループの全員`, { exact: true }).click();
  const saved = answered(page, "POST", SAVED_RE);
  await button(d, "保存する").click();
  expect((await saved).status(), "保存する口が受ける").toBe(201);
  await expect(page.getByText(`「${name}」を保存しました`)).toBeVisible();

  // 左のメニューから開き直し、読み直しても同じ並び
  await page.goto("/tickets");
  const link = page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("link", { name: new RegExp(esc(name)) });
  await link.click();
  await expectArrived(page, (u) => u.searchParams.get("groups") === groups, { message: "保存した条件で開く" });
  const same = async (): Promise<void> => {
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(chip).toBeVisible();
    await expect(rows).toHaveCount(2);
    expect(await order()).toEqual(shown);
  };
  await same();
  await page.reload();
  await same();
  clean(watch);
});

test("K2068-UI-108 カレンダーを帯・週にし、ガントを担当者ごと・マイルストーンごとにする。読み直しても同じ見え方と時刻", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "カレンダー");
  const spans = await calendarFlow(h, me);
  await ganttFlow(h, me, spans);
  clean(watch);
});
