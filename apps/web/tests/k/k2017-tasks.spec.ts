// K-2017 タスク /tasks の画面の試験・その 1：一日の流れ（朝に決める・日中に片づける・夕方に整理する・日を替える・承認待ち・失敗・幅）。
//   実 Chrome。行 ID（K2017-UI-…）は 11_tickets/K-2017.md の行の表と 1 対 1。その 2（道しるべ・小窓・会話のまとめ ほか）は k2017-tasks-more.spec.ts。
//   口は網の手前で差し替える（k2017-tasks-mock.ts の taskApi。土台は一覧の試験の mockList）。
//   画面に見えた物だけで終わりを決めない：書く操作は、口に届いた体（calls）と、答えで替わった画面の両方を見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { mockList, open } from "./list-mock";
import {
  AI,
  COMMITTED,
  DAY,
  DONE,
  MORNING,
  MSG_002,
  MSG_DOWN,
  NOW,
  TODAY,
  TOMORROW,
  YESTERDAY,
} from "./k2017-tasks-mock";
import { btn, day, fail, h1, item, link, note, notes, ok, openRow, overflowX, plain } from "./k2017-tasks-mock";
import { rowOf, rows, tab, table, taskApi, tid, type Reply, type Row } from "./k2017-tasks-mock";

const CAND = `${AI}の候補`;
const DOWN: Reply = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
const badges = (page: Page, name: string, label: string) => table(page, name).locator(".k-badge", { hasText: label });
const exact = (page: Page, text: string) => page.getByText(text, { exact: true });

// 作り物の期限の字が日が進んで替わらないよう、頁の時計を今日（口の today と同じ日）で止める
test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(NOW);
});

test("K2017-UI-001 朝：見出しは「タスク」1 つ・区画のタブは「高本のAIの候補 4」「承認待ち 0」。AI が選んだ 2 本に最初から札「今日の分」・選んでいない持ち越しに「持ち越し」。［今日を確定する］で口に選んだ順の id が 1 回届き、答えの後に「今日のタスク 2」と「朝の計画 7:42 に確定（候補 4 → 2）」が出て、押す物が［タスクを足す］に替わる", async ({
  page,
}) => {
  await mockList(page);
  const after = day(
    {
      items: [item(2, { reason: "picked", overdue: true, due_on: "2026-12-20" }), item(3, { reason: "picked" })],
      candidates: [item(1, { reason: "carry", due_on: null }), item(4, { reason: "start" })],
    },
    { ...COMMITTED, estimate_minutes: 40 },
  );
  const calls = await taskApi(page, { day: () => ok(MORNING), put: () => ok(after) });
  await open(page, "/tasks");
  await expect(h1(page)).toHaveCount(1);
  expect(plain(await h1(page).textContent())).toBe("タスク");
  await expect(tab(page, `${CAND} 4`)).toBeVisible();
  await expect(tab(page, "承認待ち 0")).toBeVisible();
  await expect(rows(page, CAND)).toHaveCount(4);
  await expect(badges(page, CAND, "今日の分")).toHaveCount(2);
  await expect(rowOf(page, CAND, "チケット 1").locator(".k-badge", { hasText: "持ち越し" })).toHaveCount(1);
  await expect(rowOf(page, CAND, "チケット 4").locator(".k-badge")).toHaveCount(0);
  await expect.poll(() => calls.get).toEqual([""]);
  await btn(page, "今日を確定する").click();
  await expect(tab(page, "今日のタスク 2")).toBeVisible();
  await expect(page.getByText("朝の計画 7:42 に確定（候補 4 → 2）")).toBeVisible();
  await expect(page.getByText("今日のタスクを確定しました")).toBeVisible();
  await expect.poll(() => calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(2), tid(3)] }]);
  await expect(btn(page, "今日を確定する")).toHaveCount(0);
  await expect(btn(page, "タスクを足す")).toBeVisible();
});

test("K2017-UI-002 朝に選ぶ・使える時間：行を開いて［今日に入れる］で札「今日の分」が付き見込みが「1h00」に増える・［今日はやらない］で外れて「40分」に戻る（口は呼ばない）。［使える時間を変える］の小窓で 30 分にすると「見込みが使える時間を 10分 超えています。」が出て、確定の体に capacity_minutes 30 が付く（超えていても確定できる）。数字でない値は欄の下に訳を出して小窓を閉じない", async ({
  page,
}) => {
  await mockList(page);
  const calls = await taskApi(page, { day: () => ok(MORNING), put: () => ok(DAY) });
  await open(page, "/tasks");
  await expect(exact(page, "40分")).toBeVisible();
  await openRow(page, CAND, "チケット 4");
  await expectArrived(page, new RegExp(`open=${tid(4)}`));
  await btn(page, "今日に入れる").click();
  await expect(badges(page, CAND, "今日の分")).toHaveCount(3);
  await expect(exact(page, "1h00")).toBeVisible();
  await btn(page, "今日はやらない").click();
  await expect(badges(page, CAND, "今日の分")).toHaveCount(2);
  await expect(exact(page, "40分")).toBeVisible();
  await btn(page, "使える時間を変える").click();
  const dlg = page.getByRole("dialog", { name: "使える時間を変える" });
  await dlg.getByLabel("使える時間（分）").fill("たくさん");
  await dlg.getByRole("button", { name: "変える", exact: true }).click();
  await expect(dlg.getByText("0 から 1440 までの数字で入れてください")).toBeVisible();
  await dlg.getByLabel("使える時間（分）").fill("30");
  await dlg.getByRole("button", { name: "変える", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText("見込みが使える時間を 10分 超えています。")).toBeVisible();
  expect(calls.put).toEqual([]);
  await btn(page, "今日を確定する").click();
  await expect.poll(() => calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(2), tid(3)], capacity_minutes: 30 }]);
  await expect(tab(page, "今日のタスク 2")).toBeVisible();
});

test("K2017-UI-003 日中：区画は「今日のタスク 2」「承認待ち 0」「高本のAIが進めている 0」「完了 1」。開いた 1 件の［終わりにする］は完了の口に conditions_confirmed true を 1 回送り、読み直した後に「終わりにしました」と［取り消す］が出る。［取り消す］は直す口に作業中（stage_key doing）を送る。［明日へ］は開始日を明日にして、残りの終えていない id で確定の口を呼ぶ。朝の計画の［直す］で候補つきの表に替わる", async ({
  page,
}) => {
  await mockList(page);
  let now = DAY;
  const done2 = day(
    {
      items: [
        item(1, { reason: "picked", done: true, stage: DONE, actual_minutes: 12 }),
        item(2, { reason: "picked", done: true, stage: DONE }),
        item(3, { reason: "picked" }),
      ],
      candidates: [item(4, { reason: "start" })],
    },
    { ...COMMITTED, capacity_minutes: 240, estimate_minutes: 20 },
  );
  const calls = await taskApi(page, {
    day: () => ok(now),
    put: () => ok(now),
    write: (w) => {
      if (w.path.endsWith("/complete")) now = done2;
      if (w.method === "PATCH" && w.body?.["stage_key"]) now = DAY;
      return null;
    },
  });
  await open(page, "/tasks");
  for (const name of ["今日のタスク 2", "承認待ち 0", `${AI}が進めている 0`, "完了 1"])
    await expect(tab(page, name)).toBeVisible();
  await expect(rows(page, "今日のタスク")).toHaveCount(2);
  await openRow(page, "今日のタスク", "チケット 2");
  await btn(page, "終わりにする").click();
  await expect(page.getByText("終わりにしました").first()).toBeVisible();
  await expect(tab(page, "完了 2")).toBeVisible();
  await expect
    .poll(() => calls.wrote)
    .toEqual([{ method: "POST", path: `/tickets/${tid(2)}/complete`, body: { conditions_confirmed: true } }]);
  await expect.poll(() => calls.get.length).toBe(2);
  await btn(page, "取り消す").first().click();
  await expect(tab(page, "今日のタスク 2")).toBeVisible();
  await expect
    .poll(() => calls.wrote[1])
    .toEqual({ method: "PATCH", path: `/tickets/${tid(2)}`, body: { stage_key: "doing" } });
  await expect(page.getByText("終わりを取り消しました")).toBeVisible();

  await openRow(page, "今日のタスク", "チケット 3");
  await btn(page, "明日へ").click();
  await expect
    .poll(() => calls.wrote[2])
    .toEqual({ method: "PATCH", path: `/tickets/${tid(3)}`, body: { start_on: TOMORROW } });
  await expect.poll(() => calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(2)] }]);
  await expect(page.getByText("明日に回しました")).toBeVisible();

  await btn(page, "直す").click();
  await expect(tab(page, `${CAND} 3`)).toBeVisible();
  await expect(btn(page, "今日を確定する")).toBeVisible();
  await expect(badges(page, CAND, "今日の分")).toHaveCount(2);
});

test("K2017-UI-004 夕方：［今すぐ整理する］で夕方の案を頼む口に kind evening が 1 回届き、区画が「残ったもの 2」だけになる。案が出来たら札「案：明日へ」「案：消す」が付く。1 件を開いて［明日へ］を押すと札が「明日へ」に替わる。［高本のAIの案どおりに整理する］で締める口に残り全部の行き先が 1 回届き、答えの後に「今日のまとめ」が出て、整理の押す物が消える", async ({
  page,
}) => {
  await mockList(page);
  let asked = false;
  const proposed = day(
    {
      items: [
        item(1, { reason: "picked", done: true, stage: DONE, actual_minutes: 12 }),
        item(2, { reason: "picked", proposal: "tomorrow" }),
        item(3, { reason: "picked", proposal: "drop" }),
      ],
    },
    { ...COMMITTED, capacity_minutes: 240, estimate_minutes: 40 },
  );
  const closed = day(
    {
      items: [
        item(1, { reason: "picked", done: true, stage: DONE, actual_minutes: 12 }),
        item(2, { reason: "picked", moved: "tomorrow" }),
        item(3, { reason: "picked", moved: "tomorrow" }),
      ],
    },
    { ...COMMITTED, state: "closed", closed_at: "2026-12-28T09:10:00.000Z", capacity_minutes: 240 },
  );
  const body = { lead: "残った 2 件の振り分け案です。", text: "1 件は明日へ、1 件は消します。", moves: [] };
  const evening = note("ready", body, "2026-12-28T09:00:00.000Z");
  const calls = await taskApi(page, {
    day: () => ok(asked ? proposed : DAY),
    notes: () => ok(notes(asked ? { evening } : {})),
    ask: () => {
      asked = true;
      return ok({ job_id: tid(800), kind: "evening", state: "pending" }, 201);
    },
    close: () => ok(closed),
  });
  await open(page, "/tasks");
  await expect(page.getByText(`${AI}が残りの振り分け案（消す／明日へ／引き継いでもらう）を出します。`)).toBeVisible();
  await btn(page, "今すぐ整理する").click();
  await expect.poll(() => calls.ask).toEqual([{ date: TODAY, kind: "evening" }]);
  await expect(tab(page, "残ったもの 2")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(4); // 見え方 3 つ＋区画 1 つ
  await expect(rowOf(page, "残ったもの", "チケット 2").locator(".k-badge", { hasText: "案：明日へ" })).toHaveCount(1);
  await expect(rowOf(page, "残ったもの", "チケット 3").locator(".k-badge", { hasText: "案：消す" })).toHaveCount(1);
  await expect(page.getByText("残った 2 件の振り分け案です。")).toBeVisible();
  await openRow(page, "残ったもの", "チケット 3");
  await btn(page, "明日へ").click();
  await expect(rowOf(page, "残ったもの", "チケット 3").locator(".k-badge")).toHaveText(["明日へ"]);
  expect(calls.close).toEqual([]);
  await btn(page, `${AI}の案どおりに整理する`).click();
  await expect(exact(page, "今日のまとめ")).toBeVisible();
  await expect(
    page.getByText("今日終えたのは 1 件 · 実時間 12 分（見込み 20 分）。明日の候補は朝に出し直します。"),
  ).toBeVisible();
  await expect
    .poll(() => calls.close)
    .toEqual([
      {
        date: TODAY,
        moves: [
          { ticket_id: tid(2), to: "tomorrow" },
          { ticket_id: tid(3), to: "tomorrow" },
        ],
      },
    ]);
  await expect(btn(page, `${AI}の案どおりに整理する`)).toHaveCount(0);
  await expect(btn(page, "今すぐ整理する")).toHaveCount(0);
});

test("K2017-UI-005 失敗：読めない（503・E-PAGE-003）は正本の文と［もう一度］で、押すと読み直して表が出る／確定が 409・E-TASK-002 なら正本の文を知らせて読み直す（読む口が 3 回目）／確定が 503 なら知らせを出し、選んだ札はそのまま残って押し直せる／読む口が 403 は見られない形で、表も押す物も出さない", async ({
  page,
}) => {
  await mockList(page);
  let putReply: Reply = fail(409, "E-TASK-002");
  const calls = await taskApi(page, { day: (_d, n) => (n === 1 ? DOWN : ok(MORNING)), put: () => putReply });
  await open(page, "/tasks");
  await expect(page.getByText(MSG_DOWN)).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await btn(page, "もう一度").click();
  await expect(rows(page, CAND)).toHaveCount(4);
  await expect.poll(() => calls.get.length).toBe(2);
  await btn(page, "今日を確定する").click();
  await expect(page.getByText(MSG_002)).toBeVisible();
  await expect.poll(() => calls.get.length).toBe(3);
  await expect(tab(page, `${CAND} 4`)).toBeVisible();
  await expect.poll(() => calls.put.length).toBe(1);
  putReply = DOWN;
  await openRow(page, CAND, "チケット 4");
  await btn(page, "今日に入れる").click();
  await btn(page, "今日を確定する").click();
  await expect.poll(() => calls.put.length).toBe(2);
  await expect(page.getByText(MSG_DOWN)).toBeVisible();
  await expect(badges(page, CAND, "今日の分")).toHaveCount(3);
  await expect(btn(page, "今日を確定する")).toBeEnabled();
  await expect.poll(() => calls.get.length).toBe(3);

  const other = await page.context().newPage();
  await mockList(other);
  await taskApi(other, { day: () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } }) });
  await open(other, "/tasks");
  await expect(other.getByText("この画面を見る権限がありません。")).toBeVisible();
  await expect(other.getByRole("table")).toHaveCount(0);
  await expect(other.getByRole("button", { name: "タスクを足す" })).toHaveCount(0);
});

test("K2017-UI-006 日を替える：［明日］で読む口に date=2026-12-29 が付き、道にも ?date= が残る（読み直しても同じ日）。過ぎた日（計画なし）は区画が「12月27日（日）のタスク 0」の 1 つで、確定の押す物も夕方の予告も出さない。道の date が日付の形でなければ今日を読む（口に date を付けない）", async ({
  page,
}) => {
  await mockList(page);
  const calls = await taskApi(page, {
    day: (d) => {
      if (d === TOMORROW)
        return ok(day({ date: TOMORROW, candidates: [item(5, { reason: "due", due_on: TOMORROW })] }));
      if (d === YESTERDAY) return ok(day({ date: YESTERDAY }));
      return ok(MORNING);
    },
  });
  await open(page, "/tasks");
  await expect(rows(page, CAND)).toHaveCount(4);
  const pick = page.getByRole("group", { name: "いつの分を出すか" });
  await expect(pick.getByRole("button", { name: "今日", exact: true })).toHaveAttribute("aria-pressed", "true");
  await pick.getByRole("button", { name: "明日", exact: true }).click();
  await expectArrived(page, /[?&]date=2026-12-29/);
  await expect(rowOf(page, CAND, "チケット 5")).toHaveCount(1);
  await expect.poll(() => calls.get).toEqual(["", `?date=${TOMORROW}`]);
  await expect(pick.getByRole("button", { name: "明日", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(rowOf(page, CAND, "チケット 5")).toHaveCount(1);
  await expect.poll(() => calls.get[2]).toBe(`?date=${TOMORROW}`);

  await open(page, `/tasks?date=${YESTERDAY}`);
  await expect(tab(page, "12月27日（日）のタスク 0")).toBeVisible();
  await expect(page.getByText("いまは 0 件です。")).toBeVisible();
  await expect(btn(page, "今日を確定する")).toHaveCount(0);
  await expect(btn(page, "今すぐ整理する")).toHaveCount(0);

  const before = calls.get.length;
  await open(page, "/tasks?date=20261229");
  await expect(rows(page, CAND)).toHaveCount(4);
  await expect.poll(() => calls.get.slice(before)).toEqual([""]);
});

test("K2017-UI-007 承認待ち：前から在る口（承認待ちの一覧）の行が区画「承認待ち 2」に出て、［承認待ちへ］は /approvals。その場で決められる行の［送る］は承認の口を 1 回呼び、答えの後に一覧を読み直して「承認待ち 1」になる。その場で決められない行に［送る］は無い。承認待ちの口が失敗してもタスクの表は出て、区画には「承認待ちを読み込めませんでした」", async ({
  page,
}) => {
  const wait = (n: number, o: Row = {}): Row => ({
    id: tid(700 + n),
    ticket_id: tid(n),
    ticket_number: `EG-${100 + n}`,
    title: `承認の件 ${n}`,
    from_member_id: tid(600),
    from_name: AI,
    due_on: "2026-12-30",
    decide_inline: true,
    irreversible: false,
    kind: "approval",
    created_at: "2026-12-27T08:00:00.000Z",
    ...o,
  });
  const m = await mockList(page, { approvals: [wait(1), wait(2, { decide_inline: false })] });
  const calls = await taskApi(page, {
    day: () => ok(DAY),
    write: (w) => {
      if (w.path.endsWith("/approve")) m.approvals = m.approvals.slice(1);
      return null;
    },
  });
  await open(page, "/tasks");
  await tab(page, "承認待ち 2").click();
  await expect(rows(page, "承認待ち")).toHaveCount(2);
  await expect(link(page, "承認待ちへ")).toHaveAttribute("href", "/approvals");
  await expect(rowOf(page, "承認待ち", "承認の件 2").getByRole("button", { name: "送る" })).toHaveCount(0);
  await rowOf(page, "承認待ち", "承認の件 1").getByRole("button", { name: "送る", exact: true }).click();
  await expect(tab(page, "承認待ち 1")).toBeVisible();
  await expect(page.getByText("送りました")).toBeVisible();
  await expect
    .poll(() => calls.wrote.map((w) => `${w.method} ${w.path}`))
    .toEqual([`POST /approvals/${tid(701)}/approve`]);

  const other = await page.context().newPage();
  await mockList(other, { approvalsStatus: 500 });
  await taskApi(other, { day: () => ok(DAY) });
  await open(other, "/tasks");
  await expect(rows(other, "今日のタスク")).toHaveCount(2);
  await tab(other, "承認待ち 0").click();
  await expect(other.getByText("承認待ちを読み込めませんでした")).toBeVisible();
});

test("K2017-UI-008 幅・前の道・操作の揺れ：/today は /tasks?from=today へ送られ、知らせ「「今日」はタスクにまとめました」が出る（/tasks を直に開いた時は出ない）。375 では一覧だけが出て、行を押すと道に open= が付いて中身に替わり［一覧へ］で戻る。375・768・1440 で横にはみ出さない。［今日を確定する］は答えを待つ間は押せず、続けて押しても口は 1 回", async ({
  page,
}) => {
  await mockList(page);
  let release: () => void = () => undefined;
  const hold = new Promise<void>((r) => (release = r));
  const puts: Row[] = [];
  await taskApi(page, { day: () => ok(MORNING) });
  await page.route(/\/api\/v1\/me\/task-day$/, async (route, req) => {
    if (req.method() !== "PUT") return route.fallback();
    puts.push(req.postDataJSON() as Row);
    await hold;
    const data = day({ items: [item(2, { reason: "picked" }), item(3, { reason: "picked" })] }, COMMITTED);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data }) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/today");
  await expectArrived(page, /\/tasks\?from=today$/);
  await expect(page.getByText("「今日」はタスクにまとめました")).toBeVisible();
  for (const width of [375, 768, 1440]) {
    await open(page, "/tasks", width);
    await expect(rows(page, CAND)).toHaveCount(4);
    expect(await overflowX(page), `幅 ${width}`).toBeLessThanOrEqual(0);
  }
  await open(page, "/tasks", 375);
  await expect(rows(page, CAND)).toHaveCount(4);
  await expect(page.getByText("「今日」はタスクにまとめました")).toHaveCount(0);
  await expect(btn(page, "今日に入れる")).toBeHidden();
  await openRow(page, CAND, "チケット 4");
  await expectArrived(page, new RegExp(`open=${tid(4)}`));
  await expect(btn(page, "今日に入れる")).toBeVisible();
  await expect(table(page, CAND)).toBeHidden();
  await page.getByRole("link", { name: "一覧へ" }).click();
  await expect(table(page, CAND)).toBeVisible();
  await open(page, "/tasks", 1440);
  const go = btn(page, "今日を確定する");
  await go.click();
  await expect.poll(() => puts.length).toBe(1);
  await expectDisabled(go);
  await go.click({ force: true });
  release();
  await expect(tab(page, "今日のタスク 2")).toBeVisible();
  await expect.poll(() => puts.length).toBe(1);
});
