// K-2055「一覧で選んだチケットをまとめて変える・検索条件のまとまり」の画面の試験（実 Chrome）。
//   口は網の手前で差し替える（list-mock.ts と、この中の mockBulk）。固定の待ちは使わない。
//   行 ID（K2055-UI-…）は 11_tickets/K-2055.md の表に 1 対 1 で結ぶ
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { kPick } from "../_lib/kselect";
import { box, builder } from "./k478-filter-kit";
import { ME, SALES, WS, idOf, item, items, mockList, ok, open, overflowX, rowsOf, table } from "./list-mock";
import { mockPriorities } from "./priorities-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const ALL = "/tickets?view=all";
const SCOPED = `/tickets?scope=${SALES}`;
const SATO = "11111111-0000-4000-8000-000000000002";
const DUE = "2099-12-01";

interface Body {
  ticket_ids: string[];
  assignee_member_id?: string;
  due_on?: string | null;
  parent_ticket_id?: string | null;
  reason?: string;
}
type Answer = (b: Body, n: number) => { status: number; body: unknown };
const answer = (b: Body, o: { state?: string; skip?: Record<string, string> } = {}) => ({
  status: 201,
  body: {
    data: {
      updated: b.ticket_ids
        .filter((id) => !o.skip?.[id])
        .map((id) => ({ id, number: "EG-1", title: "題", state: o.state ?? "changed" })),
      skipped: b.ticket_ids
        .filter((id) => o.skip?.[id])
        .map((id) => ({ id, number: "EG-1", title: "題", code: "E-HND-009", message: o.skip?.[id] })),
    },
  },
});
async function mockBulk(page: Page, reply: Answer = (b) => answer(b)): Promise<Body[]> {
  const sent: Body[] = [];
  await page.route("**/api/v1/tickets/bulk", async (route: Route) => {
    const body = route.request().postDataJSON() as Body;
    sent.push(body);
    const r = reply(body, sent.length);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await page.route(/\/api\/v1\/members(\?|$)/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        ok(
          [
            { id: ME, display_name: "高本", kind_id: "human", tenant_id: WS },
            { id: SATO, display_name: "佐藤", kind_id: "human", tenant_id: WS },
          ],
          { limit: 200 },
        ).body,
      ),
    }),
  );
  return sent;
}
const pick = (page: Page, i: number) =>
  table(page).getByRole("checkbox", { name: `EG-${100 + i} を選ぶ`, exact: true });
const pickAll = (page: Page) => table(page).getByRole("checkbox", { name: "すべて選ぶ", exact: true });
const bar = (page: Page) => page.getByRole("group", { name: "選んだチケットをまとめて変える", exact: true });
const act = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
const dlg = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const btn = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });
const groupParam = (m: { listCalls: URLSearchParams[] }) => m.listCalls.at(-1)?.get("groups") ?? null;

test("K2055-UI-001 期限：2 件を選んで日と理由を入れると口は 1 回（ticket_ids・due_on・reason だけ）。お知らせが出て、選びが空になり、一覧を読み直す", async ({
  page,
}) => {
  const m = await mockList(page);
  const sent = await mockBulk(page);
  await open(page, ALL);
  await expect(bar(page)).toHaveCount(0);
  await pick(page, 1).check();
  await pick(page, 3).check();
  await expect(bar(page).getByText("2 件を選んでいます", { exact: true })).toBeVisible();
  await act(page, "期限を変える").click();
  const d = dlg(page, "期限をまとめて変える");
  await expect(d).toContainText("EG-101 チケット 1・EG-103 チケット 3");
  await d.getByLabel(/^新しい期限/).fill(DUE);
  await btn(page, "2 件を変える").click();
  // 理由が空のままなら口を呼ばない
  await expect(d.getByLabel(/^理由/)).toHaveAttribute("aria-invalid", "true");
  expect(sent).toEqual([]);
  await d.getByLabel(/^理由/).fill("先方の都合");
  const before = m.listCalls.length;
  await btn(page, "2 件を変える").click();
  await expect(page.getByText("2 件の期限を 12/01 に変えました", { exact: true })).toBeVisible();
  await expect(d).toBeHidden();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => sent).toEqual([{ ticket_ids: [idOf(1), idOf(3)], due_on: DUE, reason: "先方の都合" }]);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(before);
});

test("K2055-UI-002 一部だけ通らない：通った物と通らなかった物を分けて出し、通らなかった物だけを選んだまま残す。期限をなくすは due_on が null", async ({
  page,
}) => {
  await mockList(page);
  const sent = await mockBulk(page, (b) => answer(b, { skip: { [idOf(2)]: "完了したチケットは変えられません" } }));
  await open(page, ALL);
  await pickAll(page).check();
  await act(page, "期限を変える").click();
  const d = dlg(page, "期限をまとめて変える");
  await d.getByRole("checkbox", { name: "期限をなくす", exact: true }).check();
  await d.getByLabel(/^理由/).fill("未定になった");
  await btn(page, "3 件を変える").click();
  const r = dlg(page, "変えられなかったチケットがあります");
  await expect(r.getByRole("list", { name: "変えられなかった", exact: true }).getByRole("listitem")).toHaveText([
    /EG-102 チケット 2\s*完了したチケットは変えられません/,
  ]);
  await expect(r.getByRole("list", { name: "変えた", exact: true }).getByRole("listitem")).toHaveCount(2);
  await expect.poll(() => sent[0]).toMatchObject({ due_on: null, reason: "未定になった" });
  await r.locator(".k-dialog-actions").getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(bar(page).getByText("1 件を選んでいます", { exact: true })).toBeVisible();
  await expect(pick(page, 2)).toBeChecked();
  await expect(pick(page, 1)).not.toBeChecked();
});

test("K2055-UI-003 担当者：人と理由が要る。引き継ぎの頼みになった物は「相手が受けるまで担当者は替わりません」と伝える", async ({
  page,
}) => {
  await mockList(page);
  const sent = await mockBulk(page, (b) => answer(b, { state: "asked" }));
  await open(page, ALL);
  await pick(page, 1).check();
  await act(page, "担当者を変える").click();
  const d = dlg(page, "担当者をまとめて変える");
  await btn(page, "1 件を変える").click();
  await expect(d.locator(".k-err")).toHaveCount(2);
  expect(sent).toEqual([]);
  await kPick(page, d.getByRole("combobox", { name: /^新しい担当者/ }), /佐藤/);
  await d.getByLabel(/^理由/).fill("担当替え");
  await btn(page, "1 件を変える").click();
  await expect(dlg(page, "引き継ぎを頼みました")).toContainText("相手が受けるまで担当者は替わりません");
  await expect.poll(() => sent).toEqual([{ ticket_ids: [idOf(1)], assignee_member_id: SATO, reason: "担当替え" }]);
});

test("K2055-UI-004 親：探して選ぶと parent_ticket_id だけを送る（理由は無い）。「親を外す」は null を送る", async ({
  page,
}) => {
  await mockList(page, {
    list: (q) => ok(q.get("q") === "保守" ? [item(9, { title: "保守契約" })] : items(3), { next_cursor: null }),
  });
  const sent = await mockBulk(page);
  await open(page, ALL);
  await pick(page, 1).check();
  await act(page, "親チケットを変える").click();
  const d = dlg(page, "親チケットをまとめて変える");
  await d.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill("保守");
  await d.getByText("保守契約").click();
  await btn(page, "親にする").click();
  await expect(page.getByText("1 件の親チケットを変えました", { exact: true })).toBeVisible();
  await pick(page, 2).check();
  await act(page, "親チケットを変える").click();
  await btn(page, "親を外す").click();
  await expect(page.getByText("1 件の親チケットを外しました", { exact: true })).toBeVisible();
  await expect
    .poll(() => sent)
    .toEqual([
      { ticket_ids: [idOf(1)], parent_ticket_id: idOf(9) },
      { ticket_ids: [idOf(2)], parent_ticket_id: null },
    ]);
});

for (const path of [ALL, SCOPED])
  test(`K2055-UI-005 ${path} 書けるグループの無い人には四角も「すべて選ぶ」も帯も出ない。行と列は前のまま`, async ({
    page,
  }) => {
    await mockList(page, { writable: [] });
    await open(page, path);
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(table(page).locator("td.k-list-pick")).toHaveCount(0);
    await expect(table(page).getByRole("checkbox")).toHaveCount(0);
    await expect(table(page).getByRole("columnheader")).toHaveCount(9);
    await expect(bar(page)).toHaveCount(0);
  });

test("K2055-UI-006 口が全部を断ったとき：小窓は開いたまま訳が出て、書いた理由も選びも残る。もう一度押せる", async ({
  page,
}) => {
  await mockList(page);
  const sent = await mockBulk(page, (b, n) =>
    n === 1 ? { status: 503, body: { error: "dependency", code: "E-PAGE-003" } } : answer(b),
  );
  await open(page, ALL);
  await pick(page, 1).check();
  await act(page, "期限を変える").click();
  const d = dlg(page, "期限をまとめて変える");
  await d.getByLabel(/^新しい期限/).fill(DUE);
  await d.getByLabel(/^理由/).fill("先方の都合");
  await btn(page, "1 件を変える").click();
  await expect(d.getByRole("alert")).toBeVisible();
  await expect(d.getByLabel(/^理由/)).toHaveValue("先方の都合");
  await btn(page, "1 件を変える").click();
  await expect(d).toBeHidden();
  await expect.poll(() => sent).toHaveLength(2);
});

test("K2055-UI-007 「すべて選ぶ」は今出ている行だけ。検索条件を替えると選びは空から。「選ぶのをやめる」で帯が消える", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(25), { next_cursor: null }) });
  const sent = await mockBulk(page);
  await open(page, ALL);
  await pickAll(page).check();
  await expect(bar(page).getByText("25 件を選んでいます", { exact: true })).toBeVisible();
  await act(page, "選ぶのをやめる").click();
  await expect(bar(page)).toHaveCount(0);
  await pickAll(page).check();
  await box(page)
    .getByRole("group", { name: "親子", exact: true })
    .getByRole("button", { name: "親だけ", exact: true })
    .click();
  await expect(bar(page)).toHaveCount(0);
  await expect(pick(page, 1)).not.toBeChecked();
  // 25 件は 20 件と 5 件に分けて送る
  await pickAll(page).check();
  await act(page, "親チケットを変える").click();
  await btn(page, "親を外す").click();
  await expect(page.getByText("25 件の親チケットを外しました", { exact: true })).toBeVisible();
  await expect.poll(() => sent.map((b) => b.ticket_ids.length)).toEqual([20, 5]);
});

test("K2055-UI-008 まとまり：「＋ まとまり」で足し、2 つの条件を「どれか 1 つに当てはまる」で当てると、URL と口の groups に入り、札が出る。誤りのある行があれば当てない。札を押すと外れる", async ({
  page,
}) => {
  const m = await mockList(page);
  await mockBulk(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(3);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  const b = builder(page);
  await b.getByRole("button", { name: "＋ まとまり", exact: true }).click();
  const rows = b.getByRole("list", { name: "まとまりの条件", exact: true }).getByRole("listitem");
  await expect(rows).toHaveCount(1);
  await kPick(page, rows.nth(0).getByRole("combobox", { name: "項目", exact: true }), "担当者");
  const calls = m.listCalls.length;
  await b.getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect(rows.nth(0).getByText("値を選んでください", { exact: true })).toBeVisible();
  await expect.poll(() => m.listCalls.length).toBe(calls);
  await kPick(page, rows.nth(0).getByRole("combobox", { name: "値", exact: true }), "佐藤");
  await b.getByRole("button", { name: "＋ このまとまりに条件", exact: true }).click();
  await kPick(page, rows.nth(1).getByRole("combobox", { name: "項目", exact: true }), "期限");
  await kPick(page, rows.nth(1).getByRole("combobox", { name: "値", exact: true }), "範囲を決める");
  await rows.nth(1).getByLabel("から", { exact: true }).fill("2026-12-01");
  await rows.nth(1).getByLabel("まで", { exact: true }).fill("2026-12-05");
  await expect(rows.nth(1)).toContainText("または");
  await b.getByRole("button", { name: "この条件で見る", exact: true }).click();
  const groups = `any,assignee_id:${SATO},due_on:2026-12-01_2026-12-05`;
  await expect.poll(() => groupParam(m)).toBe(groups);
  expect(new URL(page.url()).searchParams.get("groups")).toBe(groups);
  // つなぎ方を「全部」に
  await kPick(page, b.getByRole("combobox", { name: "まとまりのつなぎ方", exact: true }), "全部に当てはまる");
  await b.getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => groupParam(m)).toBe(groups.replace("any", "all"));
  const chips = page.getByRole("group", { name: "条件のまとまり", exact: true }).getByRole("button");
  await expect(chips).toHaveText(["担当者：佐藤 かつ 期限：2026-12-01〜2026-12-05"]);
  await chips.first().click();
  await expect.poll(() => groupParam(m)).toBeNull();
  expect(new URL(page.url()).searchParams.has("groups")).toBe(false);
});

test("K2055-UI-009 まとまりつきの URL：一覧・カレンダー・ガントのどれも口に同じ groups を送り、札が出る。「詳しく」を開くと今のまとまりが入っている。形の外の groups は送らず URL からも外す", async ({
  page,
}) => {
  const groups = `any,assignee_id:${ME},done:false`;
  const m = await mockList(page);
  await mockPriorities(page);
  for (const view of ["all", "calendar", "gantt"]) {
    m.listCalls.length = 0;
    await open(page, `/tickets?view=${view}&groups=${encodeURIComponent(groups)}`);
    await expect(page.getByRole("button", { name: "担当者：高本 または 状態：完了でない を外す" }), view).toBeVisible();
    await expect.poll(() => m.listCalls.length, view).toBeGreaterThan(0);
    await expect.poll(() => new Set(m.listCalls.map((q) => q.get("groups"))), view).toEqual(new Set([groups]));
  }
  await open(page, `${ALL}&groups=${encodeURIComponent(groups)}`);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  await expect(
    builder(page).getByRole("list", { name: "まとまりの条件", exact: true }).getByRole("listitem"),
  ).toHaveCount(2);
  m.listCalls.length = 0;
  await open(page, `${ALL}&groups=any,bad`);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => m.listCalls.every((q) => !q.has("groups"))).toBe(true);
  await expect.poll(() => new URL(page.url()).searchParams.has("groups")).toBe(false);
});

/** 画面の幅の中に収まる（開く動きが終わるまで測り直す） */
const inScreen = (l: Locator, w: number, name: string): Promise<void> =>
  expect(async () => {
    const r = (await l.boundingBox())!;
    expect(r.x, name).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width, name).toBeLessThanOrEqual(w);
  }).toPass({ timeout: 10_000 });

for (const w of [320, 375, 430])
  test(`K2055-UI-010 幅 ${w}：選んだ帯・期限の小窓・まとまりを組む箱のどれも横にはみ出さず、帯のボタンは画面の中で押せる`, async ({
    page,
  }) => {
    await mockList(page);
    await mockBulk(page);
    await open(page, ALL, w);
    await pick(page, 1).check();
    await expect.poll(() => overflowX(page)).toBe(0);
    for (const name of ["担当者を変える", "期限を変える", "親チケットを変える", "選ぶのをやめる"]) {
      await inScreen(act(page, name), w, name);
    }
    await act(page, "期限を変える").click();
    await inScreen(dlg(page, "期限をまとめて変える"), w, "期限の小窓");
    await btn(page, "やめる").click();
    await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
    await builder(page).getByRole("button", { name: "＋ まとまり", exact: true }).click();
    await expect.poll(() => overflowX(page)).toBe(0);
    await inScreen(builder(page).locator(".k-f7-saved-cond-group"), w, "まとまりの箱");
  });
