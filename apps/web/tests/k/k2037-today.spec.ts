// K-2037 チケットの画面の「今日やること」（/tickets?view=today）の試験・その 1：一日の流れ（朝に決める・日中に片づける・残りを整理する・日を替える・失敗）。
//   実 Chrome。行 ID（K2037-UI-…）は 11_tickets/K-2037.md の行の表と 1 対 1。その 2（場所・送り・例外・まとめ・引き継ぎ・幅）は k2037-today-more.spec.ts。
//   口は網の手前で差し替える（k2037-today-mock.ts の todayApi。土台は一覧の試験の mockList）。
//   書く操作は、口に届いた体（calls）と、答えで替わった画面の両方を見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { mockList, open } from "./list-mock";
import { AI, COMMITTED, DAY, DONE, MORNING, MSG_002, MSG_DOWN, NOW, PATH } from "./k2037-today-mock";
import { TODAY, TOMORROW, YESTERDAY, body, btn, day, doneMark, fail, item, note, notes } from "./k2037-today-mock";
import { nowTab, ok, pick, rowOf, rows, sect, table, tid, todayApi, views, type Reply } from "./k2037-today-mock";

const PICK = "今日やるチケットを選ぶ";
const MINE = "今日やること";
const LEFT = "残ったチケット";
const DOWN: Reply = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };

// 作り物の期限の字が日が進んで替わらないよう、頁の時計を今日（口の today と同じ日）で止める
test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(NOW);
});

test("K2037-UI-001 朝：表「今日やるチケットを選ぶ」に候補 4 件。AI が選んだ 2 件に最初から印と札「高本のAIの案」・持ち越しに札「持ち越し」。［今日を確定する］で口に選んだ順の id が 1 回届き、答えの後に「今日やること 2」と「朝の計画 7:42 に確定（候補 4 → 2）」が出る", async ({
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
  const calls = await todayApi(page, { day: () => ok(MORNING), put: () => ok(after) });
  await open(page, PATH);
  await expect(rows(page, PICK)).toHaveCount(4);
  await expect(pick(page, "チケット 1")).not.toBeChecked();
  await expect(pick(page, "チケット 2")).toBeChecked();
  await expect(pick(page, "チケット 3")).toBeChecked();
  await expect(pick(page, "チケット 4")).not.toBeChecked();
  await expect(table(page, PICK).locator(".k-badge", { hasText: `${AI}の案` })).toHaveCount(2);
  await expect(rowOf(page, PICK, "チケット 1").locator(".k-badge")).toHaveText(["持ち越し"]);
  await expect(body(page).getByText("選んだ 2 件 · 見込み 40分 / 使える時間 まだ決めていません")).toBeVisible();
  await btn(page, "今日を確定する").click();
  await expect(sect(page, "今日やること 2")).toBeVisible();
  await expect(body(page).getByText("朝の計画 7:42 に確定（候補 4 → 2）")).toBeVisible();
  await expect(page.getByText("今日やるチケットを確定しました")).toBeVisible();
  await expect.poll(() => calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(2), tid(3)] }]);
  await expect(btn(page, "今日を確定する")).toHaveCount(0);
});

test("K2037-UI-002 朝に選ぶ・使える時間：印を付けると見込みが「1h00」に増え、外すと「40分」に戻る（口は呼ばない）。［使える時間を変える］で数字でない値は訳を出して小窓を閉じない・30 分にすると「10分 超えています」が出て、確定の体に capacity_minutes 30 が付く", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, { day: () => ok(MORNING), put: () => ok(DAY) });
  await open(page, PATH);
  await pick(page, "チケット 4").click();
  await expect(body(page).getByText(/^選んだ 3 件 · 見込み 1h00/)).toBeVisible();
  await pick(page, "チケット 4").click();
  await expect(body(page).getByText(/^選んだ 2 件 · 見込み 40分/)).toBeVisible();
  await btn(page, "使える時間を変える").click();
  const dlg = page.getByRole("dialog", { name: "使える時間を変える" });
  await dlg.getByLabel("使える時間（分）").fill("たくさん");
  await dlg.getByRole("button", { name: "変える", exact: true }).click();
  await expect(dlg.getByText("0 から 1440 までの数字で入れてください")).toBeVisible();
  await dlg.getByLabel("使える時間（分）").fill("30");
  await dlg.getByRole("button", { name: "変える", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(body(page).getByText("見込みが使える時間を 10分 超えています。このまま確定もできます。")).toBeVisible();
  expect(calls.put).toEqual([]);
  await btn(page, "今日を確定する").click();
  await expect.poll(() => calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(2), tid(3)], capacity_minutes: 30 }]);
  await expect(sect(page, "今日やること 2")).toBeVisible();
});

test("K2037-UI-003 日中：印を付けると完了の口に 1 回届き「完了 2」に移る・もう一度押すと直す口に作業中（stage_key doing）が届いて戻る。［明日へ］は開始日を明日にして、残りの id で確定し直す。［直す］で朝の選ぶ表に戻り、［やめる］で何も送らずに日中の表へ戻る", async ({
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
  const calls = await todayApi(page, {
    day: () => ok(now),
    put: () => ok(now),
    write: (w) => {
      if (w.path.endsWith("/complete")) now = done2;
      if (w.method === "PATCH" && w.body?.["stage_key"]) now = DAY;
      return null;
    },
  });
  await open(page, PATH);
  await expect(sect(page, "今日やること 2")).toBeVisible();
  await expect(sect(page, "完了 1")).toBeVisible();
  await doneMark(page, "チケット 2").click();
  await expect(sect(page, "完了 2")).toBeVisible();
  await expect(page.getByText("終わりにしました").first()).toBeVisible();
  await expect
    .poll(() => calls.wrote)
    .toEqual([{ method: "POST", path: `/tickets/${tid(2)}/complete`, body: { conditions_confirmed: true } }]);
  await doneMark(page, "チケット 2").click();
  await expect(sect(page, "今日やること 2")).toBeVisible();
  await expect
    .poll(() => calls.wrote[1])
    .toEqual({ method: "PATCH", path: `/tickets/${tid(2)}`, body: { stage_key: "doing" } });

  await rowOf(page, MINE, "チケット 3").getByRole("button", { name: "明日へ", exact: true }).click();
  await expect(page.getByText("明日に回しました")).toBeVisible();
  await expect
    .poll(() => calls.wrote[2])
    .toEqual({ method: "PATCH", path: `/tickets/${tid(3)}`, body: { start_on: TOMORROW } });
  await expect.poll(() => calls.put).toEqual([{ date: TODAY, ticket_ids: [tid(2)] }]);

  await btn(page, "直す").click();
  await expect(rows(page, PICK)).toHaveCount(3);
  await expect(pick(page, "チケット 2")).toBeChecked();
  await expect(pick(page, "チケット 4")).not.toBeChecked();
  await btn(page, "やめる").click();
  await expect(sect(page, "今日やること 2")).toBeVisible();
  await expect.poll(() => calls.put.length).toBe(1);
});

test("K2037-UI-004 残りを整理する：［残りを整理する］で「残ったチケット 2」だけの表になり、案を頼む口に kind evening が 1 回届く。案が出来たら札「高本のAIの案：…」が付き、行き先を押して替えられる。［今日を締める］で残り全部の行き先が 1 回届き「今日のまとめ」が出る", async ({
  page,
}) => {
  await mockList(page);
  let reads = -1; // 頼んだ後に案を読んだ回（頼む前は -1）
  const isReady = () => reads >= 2;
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
  const text = { lead: "残った 2 件の行き先の案です。", text: "1 件は明日へ、1 件は今日から外します。", moves: [] };
  const calls = await todayApi(page, {
    day: () => ok(isReady() ? proposed : DAY),
    notes: () => {
      if (reads < 0) return ok(notes());
      reads += 1;
      return ok(notes({ evening: isReady() ? note("ready", text, "2026-12-28T09:00:00.000Z") : note("pending") }));
    },
    ask: () => {
      reads = 0;
      return ok({ job_id: tid(800), kind: "evening", state: "pending" }, 201);
    },
    close: () => ok(closed),
  });
  await open(page, PATH);
  await btn(page, "残りを整理する").click();
  await expect(sect(page, "残ったチケット 2")).toBeVisible();
  await expect(body(page).getByRole("table")).toHaveCount(1);
  await expect.poll(() => calls.ask).toEqual([{ date: TODAY, kind: "evening" }]);
  // 作っている間は 3 秒おきに読む
  const badge = (t: string) => rowOf(page, LEFT, t).locator(".k-badge");
  await expect(badge("チケット 2")).toHaveText([`${AI}の案：明日へ`], { timeout: 15_000 });
  await expect(badge("チケット 3")).toHaveText([`${AI}の案：今日から外す`]);
  await expect(body(page).getByText("残った 2 件の行き先の案です。")).toBeVisible();
  const move = page.getByRole("group", { name: "チケット 3 の行き先" });
  await expect(move.getByRole("button", { name: "今日から外す" })).toHaveAttribute("aria-pressed", "true");
  await move.getByRole("button", { name: "明日へ", exact: true }).click();
  await expect(move.getByRole("button", { name: "明日へ", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(body(page).getByText("「今日から外す」を選んでも、チケットは消えません。")).toBeVisible();
  expect(calls.close).toEqual([]);
  await btn(page, "今日を締める").click();
  await expect(body(page).getByText("今日のまとめ", { exact: true })).toBeVisible();
  await expect(body(page).getByText(/^終えたのは 1 件 · 実時間 12分（見込み 20分）/)).toBeVisible();
  const to = "tomorrow";
  await expect
    .poll(() => calls.close)
    .toEqual([
      {
        date: TODAY,
        moves: [
          { ticket_id: tid(2), to },
          { ticket_id: tid(3), to },
        ],
      },
    ]);
  await expect(btn(page, "残りを整理する")).toHaveCount(0);
});

test("K2037-UI-005 PC が閉じている日の整理：案を頼む口を呼ばずに表が開き、行き先は「明日へ」から選べて締められる。［やめる］は何も送らない", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, {
    day: () => ok(DAY),
    notes: () => ok(notes({ pc: "asleep" })),
    close: () => ok(day({}, { state: "closed", closed_at: "2026-12-28T09:10:00.000Z" })),
  });
  await open(page, PATH);
  await expect.poll(() => calls.notes).toBeGreaterThan(0);
  await btn(page, "残りを整理する").click();
  await expect(rows(page, LEFT)).toHaveCount(2);
  await btn(page, "やめる").click();
  await expect(sect(page, "今日やること 2")).toBeVisible();
  expect(calls.close).toEqual([]);
  await btn(page, "残りを整理する").click();
  const move = page.getByRole("group", { name: "チケット 2 の行き先" });
  await expect(move.getByRole("button", { name: "明日へ", exact: true })).toHaveAttribute("aria-pressed", "true");
  await move.getByRole("button", { name: "今日から外す" }).click();
  await btn(page, "今日を締める").click();
  await expect
    .poll(() => calls.close)
    .toEqual([
      {
        date: TODAY,
        moves: [
          { ticket_id: tid(2), to: "drop" },
          { ticket_id: tid(3), to: "tomorrow" },
        ],
      },
    ]);
  expect(calls.ask).toEqual([]);
});

test("K2037-UI-006 失敗：読めない（503）は本文だけが正本の文になり、題とタブは残る。［もう一度］で表が出る。確定が 409・E-TASK-002 なら正本の文を知らせて読み直す・503 なら選んだ印を残す。403 は見られない形（タブは残る）", async ({
  page,
}) => {
  await mockList(page);
  let putReply: Reply = fail(409, "E-TASK-002");
  const calls = await todayApi(page, { day: (_d, n) => (n === 1 ? DOWN : ok(MORNING)), put: () => putReply });
  await open(page, PATH);
  await expect(body(page).getByText(MSG_DOWN)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("チケット");
  await expect(nowTab(page)).toHaveText("今日やること");
  await btn(page, "もう一度").click();
  await expect(rows(page, PICK)).toHaveCount(4);
  await btn(page, "今日を確定する").click();
  await expect(page.getByText(MSG_002)).toBeVisible();
  await expect.poll(() => calls.get.length).toBe(3);
  putReply = DOWN;
  await pick(page, "チケット 4").click();
  await btn(page, "今日を確定する").click();
  await expect.poll(() => calls.put.length).toBe(2);
  await expect(page.getByText(MSG_DOWN)).toBeVisible();
  await expect(pick(page, "チケット 4")).toBeChecked();
  await expect(btn(page, "今日を確定する")).toBeEnabled();

  const other = await page.context().newPage();
  await mockList(other);
  await todayApi(other, { day: () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } }) });
  await open(other, PATH);
  await expect(other.getByText("この画面を見る権限がありません。")).toBeVisible();
  await expect(other.getByRole("table")).toHaveCount(0);
  await expect(views(other).getByRole("link", { name: "一覧", exact: true })).toBeVisible();
});

test("K2037-UI-007 日を替える：［明日］で読む口に date が付き、道にも date が残る（読み直しても同じ日）。過ぎた日は「12月27日（日）にやること 0」だけで、確定も整理も出さない。道の date が日付の形でなければ今日を読む", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, {
    day: (d) => {
      if (d === TOMORROW)
        return ok(day({ date: TOMORROW, candidates: [item(5, { reason: "due", due_on: TOMORROW })] }));
      if (d === YESTERDAY) return ok(day({ date: YESTERDAY }));
      return ok(MORNING);
    },
  });
  await open(page, PATH);
  await expect(rows(page, PICK)).toHaveCount(4);
  const days = page.getByRole("group", { name: "いつの分を出すか" });
  await expect(days.getByRole("button", { name: "今日", exact: true })).toHaveAttribute("aria-pressed", "true");
  await days.getByRole("button", { name: "明日", exact: true }).click();
  await expectArrived(page, /[?&]date=2026-12-29/);
  await expect(pick(page, "チケット 5")).toBeVisible();
  await expect(btn(page, "この日を確定する")).toBeVisible();
  await expect.poll(() => calls.get).toEqual(["", `?date=${TOMORROW}`]);
  await page.reload();
  await expect(pick(page, "チケット 5")).toBeVisible();

  await open(page, `${PATH}&date=${YESTERDAY}`);
  await expect(sect(page, "12月27日（日）にやること 0")).toBeVisible();
  await expect(body(page).getByText("この日の分はありません。")).toBeVisible();
  await expect(body(page).getByRole("button", { name: /確定する/ })).toHaveCount(0);
  await expect(btn(page, "残りを整理する")).toHaveCount(0);

  const before = calls.get.length;
  await open(page, `${PATH}&date=20261229`);
  await expect(rows(page, PICK)).toHaveCount(4);
  await expect.poll(() => calls.get.slice(before)).toEqual([""]);
});
