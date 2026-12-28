// K-2017「今日」/today の画面の試験（実 Chrome・行 ID は 11_tickets/K-2017.md の行の表と 1 対 1）。
//   口は網の手前で差し替える（土台は一覧の試験の tests/k/list-mock.ts の mockList：外枠・承認待ちの口。今日の口 3 つだけをこの試験が足す。後から足した道が先に当たる）。
//     GET  /api/v1/me/today[?date=YYYY-MM-DD]                                  → 200 { data: Today }
//     PUT  /api/v1/me/today        ← { date, ticket_ids, capacity_minutes? }  → 200 { data: Today }
//     POST /api/v1/me/today/close  ← { date, moves }                          → 200 { data: Today }
//   今日の日付は口の答えの today（2026-12-28）で決まる（画面は自分の時計で今日を決めない）ので、時計は差し替えない。
//   画面に見えた物だけで終わりを決めない：書く操作は、口に届いた体（calls）と、答えで替わった画面の両方を見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { mockList, open } from "./list-mock";

const TODAY = "2026-12-28";
const TOMORROW = "2026-12-29";
const YESTERDAY = "2026-12-27";
const MSG_002 = "選んだチケットに、今日の分に入れられない物があります。読み直してから、もう一度お試しください";
const tid = (n: number) => `0193c5a0-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;

type Row = Record<string, unknown>;
type Reply = { status: number; body: unknown };
const item = (n: number, o: Row = {}): Row => ({
  id: tid(n),
  number: `EG-${100 + n}`,
  title: `チケット ${n}`,
  stage: { id: "st-todo", name: "未着手", key: "todo", color_key: null },
  due_on: TODAY,
  start_on: null,
  estimate_minutes: 20,
  actual_minutes: null,
  done: false,
  overdue: false,
  delegated_to_clone: false,
  reason: "due",
  moved: null,
  ...o,
});
const today = (o: Row = {}, plan: Row = {}): Row => ({
  date: TODAY,
  today: TODAY,
  plan: {
    state: "open",
    capacity_minutes: null,
    committed_at: null,
    closed_at: null,
    estimate_minutes: 0,
    unestimated: 0,
    over: false,
    ...plan,
  },
  items: [],
  candidates: [],
  more: false,
  ...o,
});
const ok = (data: Row): Reply => ({ status: 200, body: { data } });
const fail = (status: number, code: string): Reply => ({ status, body: { error: "conflict", code } });
const COMMITTED = { state: "committed", committed_at: "2026-12-27T22:42:00.000Z" };
/** 朝の見本：持ち越し 1・期限切れ 1・今日が期限 1・開始日が来た 1（見込みは 20 分ずつ） */
const MORNING = today({
  candidates: [
    item(1, { reason: "carry", due_on: null }),
    item(2, { reason: "overdue", overdue: true, due_on: "2026-12-20" }),
    item(3, { reason: "due" }),
    item(4, { reason: "start", start_on: YESTERDAY, due_on: "2027-01-10" }),
  ],
});
/** 日中の見本：選んだ 3 本（1 本は終えた）と、候補 1 本 */
const DAY = today(
  {
    items: [item(1, { reason: "picked", done: true }), item(2, { reason: "picked" }), item(3, { reason: "picked" })],
    candidates: [item(4, { reason: "start" })],
  },
  { ...COMMITTED, capacity_minutes: 240, estimate_minutes: 40 },
);

interface Calls {
  get: string[];
  put: Row[];
  close: Row[];
}
/** 今日の口 3 つを差し替える。届いた要求を残す（読む口は問い合わせの字・書く口は体） */
async function todayApi(
  page: Page,
  h: { get: (date: string | null, n: number) => Reply; put?: (body: Row, n: number) => Reply; close?: (body: Row) => Reply },
): Promise<Calls> {
  const calls: Calls = { get: [], put: [], close: [] };
  await page.route(/\/api\/v1\/me\/today(\/close)?(\?.*)?$/, async (route, req) => {
    const u = new URL(req.url());
    let r: Reply = fail(404, "NOT_FOUND");
    if (req.method() === "GET" && u.pathname.endsWith("/me/today")) {
      calls.get.push(u.search);
      r = h.get(u.searchParams.get("date"), calls.get.length);
    } else if (req.method() === "PUT" && h.put) {
      calls.put.push(req.postDataJSON() as Row);
      r = h.put(req.postDataJSON() as Row, calls.put.length);
    } else if (req.method() === "POST" && u.pathname.endsWith("/close") && h.close) {
      calls.close.push(req.postDataJSON() as Row);
      r = h.close(req.postDataJSON() as Row);
    }
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return calls;
}
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const tab = (page: Page, name: RegExp) => page.getByRole("tab", { name });
const table = (page: Page, name: string) => page.getByRole("table", { name });
const rows = (page: Page, name: string) => table(page, name).locator("tbody tr");
const rowOf = (page: Page, name: string, title: string) => rows(page, name).filter({ hasText: title });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K2017-UI-001 朝：題は「今日」・候補 4 本が 1 つの表に並び、持ち越し・期限切れ・今日が期限の 3 本に最初から「今日の分」が付く。［今日を確定する］で口に選んだ順の id が 1 回届き、答えの後に「今日やる事 3」と確定の時刻が出る", async ({
  page,
}) => {
  await mockList(page);
  const picked = [tid(1), tid(2), tid(3)];
  const after = today(
    {
      items: [item(1, { reason: "picked" }), item(2, { reason: "picked" }), item(3, { reason: "picked" })],
      candidates: [item(4, { reason: "start" })],
    },
    { ...COMMITTED, estimate_minutes: 60 },
  );
  const calls = await todayApi(page, { get: () => ok(MORNING), put: () => ok(after) });
  await open(page, "/today");
  await expect(h1(page)).toHaveText("今日");
  await expect(h1(page)).toHaveCount(1);
  await expect(tab(page, /^今日の候補 4$/)).toBeVisible();
  await expect(rows(page, "今日の候補")).toHaveCount(4);
  await expect(table(page, "今日の候補").locator(".k-badge", { hasText: "今日の分" })).toHaveCount(3);
  await expect(rowOf(page, "今日の候補", "チケット 4").locator(".k-badge")).toHaveCount(0);
  expect(calls.get).toEqual([""]);
  await btn(page, "今日を確定する").click();
  await expect(tab(page, /^今日やる事 3$/)).toBeVisible();
  await expect(page.getByText("朝の計画 7:42 に確定（3 件）")).toBeVisible();
  await expect(page.getByText("今日を確定しました")).toBeVisible();
  expect(calls.put).toEqual([{ date: TODAY, ticket_ids: picked }]);
  await expect(btn(page, "今日を確定する")).toHaveCount(0);
});

test("K2017-UI-002 朝に選ぶ・使える時間：行を選んで［今日に入れる］で札が付き見込みが増える・［今日から外す］で戻る。［使える時間を変える］で 60 分にすると「見込みが使える時間を 20分 超えています。」が出て、確定の体に capacity_minutes 60 が付く（超えていても確定できる）", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, {
    get: () => ok(MORNING),
    put: (b) =>
      ok(
        today(
          { items: (b["ticket_ids"] as string[]).map((id) => item(Number(id.slice(-4)), { reason: "picked" })) },
          { ...COMMITTED, capacity_minutes: 60, estimate_minutes: 80, over: true },
        ),
      ),
  });
  await open(page, "/today");
  const card = page.locator("section, div").filter({ hasText: "見込みと使える時間" }).last();
  await expect(card.getByText("1h00")).toBeVisible();
  await rowOf(page, "今日の候補", "チケット 4").getByRole("link").click();
  await btn(page, "今日に入れる").click();
  await expect(rowOf(page, "今日の候補", "チケット 4").locator(".k-badge", { hasText: "今日の分" })).toHaveCount(1);
  await expect(card.getByText("1h20")).toBeVisible();
  await expect(btn(page, "今日から外す")).toBeVisible();
  await btn(page, "使える時間を変える").click();
  const dlg = page.getByRole("dialog", { name: "使える時間" });
  await dlg.getByRole("spinbutton", { name: "使える時間（分）" }).fill("60");
  await dlg.getByRole("button", { name: "決める", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText("見込みが使える時間を 20分 超えています。")).toBeVisible();
  expect(calls.put).toEqual([]);
  await btn(page, "今日を確定する").click();
  await expect(tab(page, /^今日やる事 4$/)).toBeVisible();
  expect(calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(1), tid(2), tid(3), tid(4)], capacity_minutes: 60 }]);
});

test("K2017-UI-003 日中：「今日やる事 2」と「終わった 1」の区画。選んだ行の［今日から外す］は、残りの id で口を 1 回呼び、答えの後に行が消える。［今日の分を直す］で候補つきの表に替わり、［やめる］は口を呼ばずに戻る。中身の［チケットを開く］は /tickets/<id>", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, {
    get: () => ok(DAY),
    put: () =>
      ok(
        today(
          {
            items: [item(1, { reason: "picked", done: true }), item(3, { reason: "picked" })],
            candidates: [item(4, { reason: "start" })],
          },
          { ...COMMITTED, capacity_minutes: 240, estimate_minutes: 20 },
        ),
      ),
  });
  await open(page, "/today");
  await expect(tab(page, /^今日やる事 2$/)).toBeVisible();
  await expect(tab(page, /^終わった 1$/)).toBeVisible();
  await expect(rows(page, "今日やる事")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "チケットを開く" })).toHaveAttribute("href", `/tickets/${tid(2)}`);
  await btn(page, "今日から外す").click();
  await expect(tab(page, /^今日やる事 1$/)).toBeVisible();
  await expect(rowOf(page, "今日やる事", "チケット 2")).toHaveCount(0);
  expect(calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(3)] }]);
  await btn(page, "今日の分を直す").click();
  await expect(tab(page, /^今日の候補 2$/)).toBeVisible();
  await expect(rowOf(page, "今日の候補", "チケット 3").locator(".k-badge", { hasText: "今日の分" })).toHaveCount(1);
  await btn(page, "やめる").click();
  await expect(tab(page, /^今日やる事 1$/)).toBeVisible();
  expect(calls.put.length).toBe(1);
});

test("K2017-UI-004 夕方：［今日を締める］で「残ったもの 2」の表に替わり、どの行にも「明日へ」の札。1 本を［今日から外す］に替えて［この内容で今日を締める］を押すと、口に残り全部の行き先が 1 回届き、答えの後に「今日は締めました」とまとめが出て、押す物が消える。［戻る］は口を呼ばない", async ({
  page,
}) => {
  await mockList(page);
  const closed = today(
    {
      items: [
        item(1, { reason: "picked", done: true }),
        item(2, { reason: "picked", moved: "drop" }),
        item(3, { reason: "picked", moved: "tomorrow" }),
      ],
    },
    { ...COMMITTED, state: "closed", closed_at: "2026-12-28T09:05:00.000Z" },
  );
  const calls = await todayApi(page, { get: () => ok(DAY), close: () => ok(closed) });
  await open(page, "/today");
  await btn(page, "今日を締める").click();
  await expect(tab(page, /^残ったもの 2$/)).toBeVisible();
  await expect(table(page, "残ったもの").locator(".k-badge", { hasText: "明日へ" })).toHaveCount(2);
  await btn(page, "戻る").click();
  await expect(tab(page, /^今日やる事 2$/)).toBeVisible();
  expect(calls.close).toEqual([]);
  await btn(page, "今日を締める").click();
  await rowOf(page, "残ったもの", "チケット 2").getByRole("link").click();
  await btn(page, "今日から外す").click();
  await expect(rowOf(page, "残ったもの", "チケット 2").locator(".k-badge", { hasText: "今日から外す" })).toHaveCount(1);
  await btn(page, "この内容で今日を締める").click();
  await expect(page.getByText("今日は締めました")).toBeVisible();
  await expect(page.getByText("終えたのは 1 件 ・ 明日へ 1 件 ・ 今日から外した 1 件")).toBeVisible();
  expect(calls.close).toEqual([
    {
      date: TODAY,
      moves: [
        { ticket_id: tid(2), to: "drop" },
        { ticket_id: tid(3), to: "tomorrow" },
      ],
    },
  ]);
  await expect(tab(page, /^明日へ回した 1$/)).toBeVisible();
  await expect(tab(page, /^今日から外した 1$/)).toBeVisible();
  for (const name of ["今日を締める", "今日の分を直す", "今日を確定する", "この内容で今日を締める"])
    await expect(btn(page, name)).toHaveCount(0);
});

test("K2017-UI-005 失敗：読めない（503・E-PAGE-003）は正本の文「Kaname の調子が悪くなっています。」と［もう一度］で、押すと読み直して表が出る／確定が 409・E-TODAY-002 なら正本の文を知らせて読み直す（読む口が 2 回目）／確定が 503 なら知らせを出し、選んだ札はそのまま残る／403 は見られない形で表を出さない", async ({
  page,
}) => {
  await mockList(page);
  let putReply: Reply = fail(409, "E-TODAY-002");
  const calls = await todayApi(page, {
    get: (_d, n) => (n === 1 ? { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } } : ok(MORNING)),
    put: () => putReply,
  });
  await open(page, "/today");
  await expect(page.getByText("Kaname の調子が悪くなっています。")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await btn(page, "もう一度").click();
  await expect(rows(page, "今日の候補")).toHaveCount(4);
  expect(calls.get.length).toBe(2);
  await btn(page, "今日を確定する").click();
  await expect(page.getByText(MSG_002)).toBeVisible();
  await expect.poll(() => calls.get.length).toBe(3);
  await expect(tab(page, /^今日の候補 4$/)).toBeVisible();
  putReply = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
  await rowOf(page, "今日の候補", "チケット 4").getByRole("link").click();
  await btn(page, "今日に入れる").click();
  await btn(page, "今日を確定する").click();
  await expect.poll(() => calls.put.length).toBe(2);
  await expect(table(page, "今日の候補").locator(".k-badge", { hasText: "今日の分" })).toHaveCount(4);
  await expect(btn(page, "今日を確定する")).toBeEnabled();
  expect(calls.get.length).toBe(3);

  const other = await page.context().newPage();
  await mockList(other);
  await todayApi(other, { get: () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } }) });
  await open(other, "/today");
  await expect(other.getByText("この画面を見る権限がありません。")).toBeVisible();
  await expect(other.getByRole("table")).toHaveCount(0);
});

test("K2017-UI-006 日を替える：［明日］で読む口に date=2026-12-29 が付き、道にも ?date= が残る（読み直しても同じ日）。過ぎた日（計画なし）は「この日の計画はありません」で確定の押す物を出さない。道の date が日付の形でなければ今日を読む（口に date を付けない）", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, {
    get: (d) =>
      d === TOMORROW
        ? ok(today({ date: TOMORROW, candidates: [item(5, { due_on: TOMORROW })] }))
        : d === YESTERDAY
          ? ok(today({ date: YESTERDAY }))
          : ok(MORNING),
  });
  await open(page, "/today");
  await expect(rows(page, "今日の候補")).toHaveCount(4);
  await btn(page, "明日").click();
  await expect(rows(page, "今日の候補")).toHaveCount(1);
  await expect(page).toHaveURL(/\/today\?date=2026-12-29$/);
  expect(calls.get).toEqual(["", `?date=${TOMORROW}`]);
  await expect(btn(page, "今日を確定する")).toBeVisible();
  await page.reload();
  await expect(rows(page, "今日の候補")).toHaveCount(1);
  await open(page, `/today?date=${YESTERDAY}`);
  await expect(page.getByText("この日の計画はありません")).toBeVisible();
  await expect(btn(page, "今日を確定する")).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  const before = calls.get.length;
  await open(page, "/today?date=abc");
  await expect(rows(page, "今日の候補")).toHaveCount(4);
  expect(calls.get.slice(before)).toEqual([""]);
});

test("K2017-UI-007 承認待ち：今ある口（承認待ちの一覧）の行が区画「承認待ち 2」に出て、［承認待ちへ］は /approvals。この区画には決める押す物を置かない。承認待ちの口が失敗しても今日の表は出て、区画には「承認待ちを読み込めませんでした」", async ({
  page,
}) => {
  const wait = (n: number) => ({
    kind: "approval",
    id: tid(900 + n),
    ticket_id: tid(n),
    ticket_number: `EG-${100 + n}`,
    title: `承認 ${n}`,
    from_member_id: tid(800),
    from_name: "佐藤 花子",
    check_summary: "",
    due_on: TODAY,
    decide_inline: false,
    irreversible: false,
  });
  await mockList(page, { approvals: [wait(1), wait(2)] });
  await todayApi(page, { get: () => ok(DAY) });
  await open(page, "/today");
  await tab(page, /^承認待ち 2$/).click();
  await expect(rows(page, "承認待ち")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "承認待ちへ" })).toHaveAttribute("href", "/approvals");
  await expect(table(page, "承認待ち").getByRole("button")).toHaveCount(0);

  const other = await page.context().newPage();
  await mockList(other, { approvalsStatus: 500 });
  await todayApi(other, { get: () => ok(DAY) });
  await open(other, "/today");
  await expect(rows(other, "今日やる事")).toHaveCount(2);
  await tab(other, /^承認待ち/).click();
  await expect(other.getByText("承認待ちを読み込めませんでした")).toBeVisible();
});

test("K2017-UI-008 幅と操作の揺れ：375 では一覧だけが出て、行を押すと道に open= が付いて中身に替わり［一覧へ］で戻る。375・768・1440 で横にはみ出さない。［今日を確定する］を続けて 2 回押しても口は 1 回（答えを待つ間は押せない）", async ({
  page,
}) => {
  await mockList(page);
  let release: () => void = () => undefined;
  const hold = new Promise<void>((r) => (release = r));
  const calls: Row[] = [];
  await todayApi(page, { get: () => ok(MORNING) });
  await page.route(/\/api\/v1\/me\/today$/, async (route, req) => {
    if (req.method() !== "PUT") return route.fallback();
    calls.push(req.postDataJSON() as Row);
    await hold;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: today({ items: [item(1, { reason: "picked" })] }, COMMITTED) }),
    });
  });
  for (const width of [375, 768, 1440]) {
    await open(page, "/today", width);
    await expect(rows(page, "今日の候補")).toHaveCount(4);
    expect(await overflowX(page), `幅 ${width}`).toBeLessThanOrEqual(0);
  }
  await open(page, "/today", 375);
  await expect(btn(page, "今日に入れる")).toBeHidden();
  await rowOf(page, "今日の候補", "チケット 4").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`open=${tid(4)}`));
  await expect(btn(page, "今日に入れる")).toBeVisible();
  await expect(table(page, "今日の候補")).toBeHidden();
  await page.getByRole("link", { name: "一覧へ" }).click();
  await expect(table(page, "今日の候補")).toBeVisible();
  await open(page, "/today", 1440);
  const go = btn(page, "今日を確定する");
  await go.click();
  await expect(go).toBeDisabled();
  await go.click({ force: true });
  release();
  await expect(tab(page, /^今日やる事 1$/)).toBeVisible();
  expect(calls.length).toBe(1);
});
