// K-2068 の端から端の試験（PC の Chromium・K-2069 で動かした物の 1）：一覧をまとめる・グループの既定・自分に関わるものの見え方（P-36）。
//   本物の口・本物の DB。まとめると既定の流れは _lib/e2e-6.ts（iPhone の形と同じ手順）。自分に関わるものの見え方はスマホの幅では出ない（表と札を隠す）ので PC だけ
import { expect, test, type Locator, type Page } from "@playwright/test";
import { admin, hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { button, md, scopeIdOf, type Hand } from "../_lib/e2e-1";
import { makeGroup } from "../_lib/e2e-2";
import { choose, closeLook, copies, defaultFlow, groupFlow, heads, listTable, openLook } from "../_lib/e2e-6";
import { jstDay, makeTicket, ticketRow } from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<{ me: Newcomer; h: Hand; watch: Watch }> {
  await ownIp(page.context(), 77);
  await hideRealBridge(page);
  const me = await newcomer(page, box, tag);
  return { me, h: { page, phone: false }, watch: watchPage(page) };
}
const clean = (w: Watch): void => expect(w.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);

test("K2068-UI-601 一覧を状態・担当でまとめると、続きを読んでも見出しが切れず件数と中身が合う。読み直しても残る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "まとめる");
  await groupFlow(h, me);
  clean(watch);
});

test("K2068-UI-602 マネージャーがグループの既定の見え方を決めると同僚に効き、同僚が自分で変えると自分の物が勝ち、「はじめに戻す」で既定に戻る。読み直しても残る", async ({
  page,
  browser,
  baseURL,
}) => {
  const { me, h, watch } = await enter(page, "既定");
  await defaultFlow(h, me, browser, baseURL ?? "http://127.0.0.1:3124");
  clean(watch);
});

/** 次の月曜（今週の日曜の次の日）まで何日か */
const toMonday = (): number => {
  const day = new Date(`${jstDay(0)}T00:00:00Z`).getUTCDay();
  return (8 - day) % 7 || 7;
};
const MINE = "自分に関わるものの見え方";
const MOVES = "自分が担当・承認するものの動き";

test("K2068-UI-603 自分に関わるものに今週までの数と動きを出し、表をグループ・状態で分ける。読み直しても残り、「はじめに戻す」で元の形に戻る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "自分の見え方");
  const tag = uniq();
  const [today, next, other] = [`今日の仕事 ${tag}`, `来週の仕事 ${tag}`, `別の組の仕事 ${tag}`];
  const id = await makeTicket(page, me, today, { dueIn: 0 });
  const group = `別の組 ${tag}`;
  const scope = await makeGroup(page, me, group, "BETU");
  await copies(id, [
    { title: next, stage: "doing", assignee: me.memberId, due: jstDay(toMonday()), ago: 1 },
    { title: other, assignee: me.memberId, due: jstDay(0), scope, ago: 2 },
  ]);
  const [home] = await admin<{ name: string }>("select name from scopes where id = $1", [await scopeIdOf(me.memberId)]);
  const { number } = await ticketRow(id);

  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const rows = listTable(page).locator("tbody tr[data-ticket]");
  const cards = page.getByRole("group", { name: "数の札", exact: true });
  const week = cards.getByRole("button", { name: /^今週まで/ });
  const moves = page
    .getByRole("complementary", { name: "自分に関わるものの右の列", exact: true })
    .getByRole("region", { name: MOVES, exact: true });
  await expect(rows).toHaveCount(3);
  await expect(week, "はじめは出ない").toHaveCount(0);
  await expect(moves, "はじめは出ない").toHaveCount(0);

  const look = await openLook(h, MINE);
  await look.getByRole("checkbox", { name: "今週まで", exact: true }).check();
  await look.getByRole("checkbox", { name: MOVES, exact: true }).check();
  await closeLook(h, MINE);
  const extras = async (when: string): Promise<void> => {
    await expect(week, `${when}：今日と今週の日曜までの数`).toHaveText(/^今週まで\s*2/);
    await expect(moves.getByRole("link"), `${when}：最近変わった順`).toHaveText([today, next, other]);
    await expect(moves).toContainText(`${number} ・ ${md(jstDay(0))} ・ 未着手`);
  };
  await extras("出した後");

  // 札を押すと、その数だけに絞れる。もう一度押すと戻る
  await week.click();
  await expectArrived(
    page,
    (u) => u.searchParams.get("due_from") === jstDay(0) && u.searchParams.get("due_to") === jstDay(toMonday() - 1),
    { message: "今日から今週の日曜までに絞る" },
  );
  await expect(rows).toHaveCount(2);
  await expect(listTable(page)).not.toContainText(next);
  // 日曜は「今日まで」と同じ絞りになり、押された形はそちらに付く。押された札をもう一度押す
  await cards.getByRole("button", { pressed: true }).click();
  await expectArrived(page, (u) => !u.searchParams.has("due_from"), { message: "絞りが外れる" });
  await expect(rows).toHaveCount(3);

  // 表の分け方
  const split = async (name: string): Promise<void> => {
    await choose(h, await openLook(h, MINE), "表の分け方", name);
    await closeLook(h, MINE);
  };
  const same = async (at: Locator, want: string[], why: string): Promise<void> => {
    await expect(at, why).toHaveCount(want.length);
    for (const w of want) await expect(at.filter({ hasText: w }), why).toHaveCount(1);
  };
  await split("グループ");
  const byGroup = [`${home!.name} 2 件`, `${group} 1 件`];
  await same(heads(page), byGroup, "グループの名前の見出し");
  await page.reload();
  await same(heads(page), byGroup, "読み直してもグループで分かれる");
  await extras("読み直した後");
  await split("状態");
  await expect(heads(page)).toHaveText(["未着手 2 件", "作業中 1 件"]);
  await page.reload();
  await expect(heads(page), "読み直しても状態で分かれる").toHaveText(["未着手 2 件", "作業中 1 件"]);

  // 動きの題名から、そのチケットに着く
  await moves.getByRole("link", { name: today, exact: true }).click();
  await expectArrived(page, (u) => u.pathname === `/tickets/${id}`, { message: "動きの題名からチケットに着く" });
  await expect(page.getByRole("heading", { level: 1, name: today, exact: true })).toBeVisible();

  // はじめに戻す
  await page.goto("/tickets");
  await expect(heads(page)).toHaveCount(2);
  await button(await openLook(h, MINE), "はじめに戻す").click();
  await closeLook(h, MINE);
  const plain = async (when: string): Promise<void> => {
    await expect(listTable(page).locator("tr[data-section]").first(), `${when}：期限の見出し`).toBeVisible();
    await expect(heads(page), when).toHaveCount(0);
    await expect(week, when).toHaveCount(0);
    await expect(moves, when).toHaveCount(0);
  };
  await plain("戻した後");
  await page.reload();
  await plain("戻して読み直した後");
  clean(watch);
});
