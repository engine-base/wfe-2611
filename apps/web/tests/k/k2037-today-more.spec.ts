// K-2037 チケットの画面の「今日やること」（/tickets?view=today）の試験・その 2：場所（読みを増やさない・枠が消えない）・前の道の送り・窓・
//   例外の 3 つ・申し送りと会話のまとめ・引き継いでもらう・見え方の違う人・空と設定前・幅。実 Chrome。行 ID（K2037-UI-…）は 11_tickets/K-2037.md の行の表と 1 対 1。
//   口は網の手前で差し替える（k2037-today-mock.ts の todayApi。土台は一覧の試験の mockList）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { ME, SALES, gate, mockList, open } from "./list-mock";
import { AI, DAY, MORNING, MSG_012, NOW, PATH, TODAY, body, btn, day } from "./k2037-today-mock";
import { fail, note, notes, nowTab, ok, overflowX, queue, queueRow, rowOf, rows, sect } from "./k2037-today-mock";
import { table, tid, todayApi, views, type Reply, type Row } from "./k2037-today-mock";

const MINE = "今日やること";
const SATO = "33333333-0000-4000-8000-000000000001";
const LEFT = 'nav[aria-label="メニュー"]';
const exceptions = (page: Page) => page.getByRole("navigation", { name: "気を付けるチケット" });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const NO_TICKETS = { list: () => ({ status: 200, body: { data: [], meta: { next_cursor: null } } }) };
const LINES: Row[] = [
  {
    id: tid(501),
    group: "learned",
    title: "請求書は税込を先に書く",
    note: "差し戻しから",
    state: "kept",
    raise_group_id: null,
  },
  { id: tid(502), group: "raise", title: "着手金は契約時に 3 割", note: "", state: "kept", raise_group_id: SALES },
  { id: tid(503), group: "dropped", title: "明日の 10 時に電話", note: "予定", state: "removed", raise_group_id: null },
];
const digestNote = (items: Row[]) =>
  note(
    "ready",
    { from_on: "2026-12-27", to_on: TODAY, conversations: 7, decisions: 5, items },
    "2026-12-27T22:48:00.000Z",
  );

test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(NOW);
});

test("K2037-UI-008 初めの読みを増やさない：/tickets と ?view=all を開いても、今日の分・案・例外の口は 0 回。タブ「今日やること」を押した時に 1 回ずつ読む。直に ?view=today を開いた時は、一覧の口を読まない", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, { day: () => ok(DAY) });
  for (const path of ["/tickets", "/tickets?view=all"]) {
    await open(page, path);
    await expect(page.getByRole("table", { name: "チケットの一覧" })).toBeVisible();
    expect([calls.get.length, calls.notes, calls.queue.length], path).toEqual([0, 0, 0]);
  }
  await views(page).getByRole("link", { name: MINE, exact: true }).click();
  await expectArrived(page, (u) => u.pathname === "/tickets" && u.search === "?view=today");
  await expect(sect(page, "今日やること 2")).toBeVisible();
  await expect.poll(() => [calls.get.length, calls.notes, calls.queue.length]).toEqual([1, 1, 1]);

  const other = await page.context().newPage();
  const m = await mockList(other);
  await todayApi(other, { day: () => ok(DAY) });
  await open(other, PATH);
  await expect(sect(other, "今日やること 2")).toBeVisible();
  expect(m.listCalls).toHaveLength(0);
});

test("K2037-UI-009 タブを替えても枠が消えない：今日やること → 一覧 → 自分に関わるもの → 今日やること と押す間、左のメニュー・題・タブは同じ要素のまま。左のメニューに「タスク」は無い。口の答えを待つ間も題とタブは出ていて、本文だけが読み込み中", async ({
  page,
}) => {
  await mockList(page);
  const hold = gate();
  await todayApi(page, { day: () => ok(DAY) });
  await page.route(/\/api\/v1\/me\/task-day(\?.*)?$/, async (r) => {
    await hold.wait;
    await r.fallback();
  });
  await open(page, PATH);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("チケット");
  await expect(nowTab(page)).toHaveText(MINE);
  await expect(body(page).locator(".k-page-loading-body")).toBeVisible();
  hold.open();
  await expect(sect(page, "今日やること 2")).toBeVisible();
  await expect(page.locator(LEFT).getByRole("link", { name: /タスク/ })).toHaveCount(0);
  const kept = [LEFT, "header.k-page-head h1", ".k-list-views"];
  await page.evaluate((all) => all.forEach((q) => document.querySelector(q)!.setAttribute("data-kept", "1")), kept);
  for (const name of ["一覧", "自分に関わるもの", MINE]) {
    await views(page).getByRole("link", { name, exact: true }).click();
    await expect(nowTab(page), name).toHaveText(name);
    for (const q of kept) await expect(page.locator(`${q}[data-kept="1"]`), `${name}：${q}`).toBeVisible();
  }
});

test("K2037-UI-010 前の道を送る：/today と /tasks は「今日やること」へ。日と見え方（詰まっている ほか）は引き継ぎ、1 件を開く道はチケットの頁、足す道は「チケットを作る」へ", async ({
  page,
}) => {
  await mockList(page);
  await todayApi(page, { day: (d) => ok(d ? day({ date: d }) : DAY) });
  const cases: readonly (readonly [string, string])[] = [
    ["/today", "/tickets?view=today"],
    ["/tasks", "/tickets?view=today"],
    ["/tasks?from=today", "/tickets?view=today"],
    ["/tasks?date=2026-12-29", "/tickets?view=today&date=2026-12-29"],
    ["/tasks?view=blocked", "/tickets?view=today&part=blocked"],
    ["/tasks?view=board", "/tickets?view=today"],
    [`/tasks?open=${tid(2)}`, `/tickets/${tid(2)}`],
    ["/tasks?add=1", "/tickets?new=1"],
  ];
  for (const [from, to] of cases) {
    await page.goto(from);
    await expectArrived(page, (u) => `${u.pathname}${u.search}` === to, { message: `${from} → ${to}` });
  }
});

test("K2037-UI-011 行の題名を押すと、いつものチケットの窓が同じ頁に開く（道に open が付き、表は後ろに残る）。閉じると今日の分を読み直す", async ({
  page,
}) => {
  await mockList(page);
  const calls = await todayApi(page, { day: () => ok(DAY) });
  await open(page, PATH);
  await rowOf(page, MINE, "チケット 2").getByRole("link", { name: "チケット 2", exact: true }).click();
  await expectArrived(page, /[?&]view=today&open=EG-102$/);
  const peek = page.locator(".k-peek");
  await expect(peek).toBeVisible();
  await expect(peek.getByText("チケット 2").first()).toBeVisible();
  await expect(rows(page, MINE)).toHaveCount(2);
  await expect(table(page, MINE).locator("tbody tr[data-open]")).toHaveCount(1);
  await expect.poll(() => calls.get).toHaveLength(1);
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);
  await expectArrived(page, (u) => u.search === "?view=today");
  await expect.poll(() => calls.get.length).toBeGreaterThan(1);
});

test("K2037-UI-012 例外へのリンク：在る物だけ「詰まっている 2」「引き継げる仕事 1」「目標が決まっていないチケット 1」と出る（0 件の物は出さない）。詰まっているは理由の札と［承認待ちを開く］・［引き継ぐ］は kind offer・［目標を選ぶ］は goal_state own が 1 回届く。「今日やることへ戻る」で戻る", async ({
  page,
}) => {
  await mockList(page);
  let orphan = [queueRow(13, { overdue: true, due_on: "2026-12-20" })];
  const blocked = [
    queueRow(10, { reason: { kind: "hold", text: "先方の担当者が異動" } }),
    queueRow(11, { reason: { kind: "approval", text: null }, owner: { member_id: tid(600), name: AI, ai: true } }),
  ];
  const calls = await todayApi(page, {
    day: () => ok(DAY),
    queue: (view) => {
      const counts = { blocked: 2, pool: 1, orphan: orphan.length };
      if (view === "pool") return ok(queue("pool", [queueRow(12, { estimate_minutes: 120 })], counts));
      return ok(view === "orphan" ? queue("orphan", orphan, counts) : queue("blocked", blocked, counts));
    },
    mark: (id) => {
      orphan = [];
      return ok({ ticket_id: id, next_move: null, goal_state: "own", goal: null });
    },
  });
  await open(page, PATH);
  const all = ["詰まっている 2", "引き継げる仕事 1", "目標が決まっていないチケット 1"];
  await expect(exceptions(page).getByRole("link")).toHaveText(all);
  await exceptions(page).getByRole("link", { name: all[0]! }).click();
  await expectArrived(page, /[?&]part=blocked/);
  await expect(table(page, "詰まっている").locator("thead th")).toHaveText([
    "番号",
    "題名",
    "担当",
    "理由",
    "いつから",
    "操作",
  ]);
  await expect(rowOf(page, "詰まっている", "チケット 10").locator(".k-badge")).toHaveText(["保留"]);
  await expect(rowOf(page, "詰まっている", "チケット 10")).toContainText("先方の担当者が異動");
  await expect(
    rowOf(page, "詰まっている", "チケット 11").getByRole("link", { name: "承認待ちを開く" }),
  ).toHaveAttribute("href", "/approvals");
  await body(page).getByRole("link", { name: "今日やることへ戻る" }).click();
  await expect(sect(page, "今日やること 2")).toBeVisible();

  await exceptions(page).getByRole("link", { name: all[1]! }).click();
  await rowOf(page, "引き継げる仕事", "チケット 12").getByRole("button", { name: "引き継ぐ", exact: true }).click();
  await expect(page.getByText("引き継ぎを申し出ました")).toBeVisible();
  const offer = { kind: "offer", reason: "引き継げる仕事から申し出ました" };
  await expect
    .poll(() => calls.wrote)
    .toEqual([{ method: "POST", path: `/tickets/${tid(12)}/handovers`, body: offer }]);

  await open(page, `${PATH}&part=orphan`);
  await btn(page, "目標を選ぶ").click();
  const dlg = dialog(page, "目標を選ぶ");
  await dlg.getByRole("radio", { name: "自主目標にする" }).check();
  await dlg.getByRole("button", { name: "決める", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => calls.mark).toEqual([{ id: tid(13), body: { goal_state: "own" } }]);
  await expect(body(page).getByText("いまは 0 件です。")).toBeVisible();
  await body(page).getByRole("link", { name: "今日やることへ戻る" }).click();
  await expect(exceptions(page).getByRole("link")).toHaveText(all.slice(0, 2));
});

test("K2037-UI-013 申し送りとまとめの入口：申し送りは最初の 1 行だけが畳んで出て、開くと全文。溜まった会話が在ると［まとめる］が出て、PC がつながっていない（409・E-TASK-012）なら正本の文を知らせて移らない・通ればまとめの見え方へ移る", async ({
  page,
}) => {
  await mockList(page);
  let reply: Reply = fail(409, "E-TASK-012");
  const letter = note("ready", { lead: "まず見積もりを今日中に。", text: "昨日の続きは 2 件です。" });
  const calls = await todayApi(page, {
    day: () => ok(DAY),
    notes: () => ok(notes({ backlog: { days: 2, conversations: 7 }, letter })),
    ask: () => reply,
  });
  await open(page, PATH);
  const fold = page.locator("details.k-today-letter");
  await expect(fold.locator("summary")).toContainText(`${AI} · 申し送り`);
  await expect(fold.locator("summary")).toContainText("まず見積もりを今日中に。");
  await expect(fold.getByText("昨日の続きは 2 件です。")).toBeHidden();
  await fold.locator("summary").click();
  await expect(fold.getByText("昨日の続きは 2 件です。")).toBeVisible();
  await expect(fold.getByText("12/28（月）7:30")).toBeVisible();
  await expect(body(page).getByText("2 日分・会話 7（記憶に使わない会話は読みません）")).toBeVisible();
  await btn(page, "まとめる").click();
  await expect(page.getByText(MSG_012)).toBeVisible();
  await expect(page).not.toHaveURL(/part=digest/);
  reply = ok({ job_id: tid(800), kind: "digest", state: "pending" }, 201);
  await btn(page, "まとめる").click();
  await expectArrived(page, /[?&]part=digest/);
  const one = { date: TODAY, kind: "digest" };
  await expect.poll(() => calls.ask).toEqual([one, one]);
});

test("K2037-UI-014 昨日の会話から覚えたこと（part=digest）：範囲の 1 行と、覚えた・上げる候補・捨てた の行。［直す］は title と note・［拾い直す］は state kept・［送る］は state sent・［消す］は state removed が 1 回ずつ届き、行が替わる。まとめが無い日は訳の字", async ({
  page,
}) => {
  await mockList(page);
  let items = LINES;
  const calls = await todayApi(page, {
    day: () => ok(DAY),
    notes: () => ok(notes(items.length > 0 ? { digest: digestNote(items) } : {})),
    digest: (id, b) => {
      const picked = (i: Row) => (i["group"] === "dropped" && b["state"] === "kept" ? { group: "learned" } : {});
      items = items.map((i) => (i["id"] === id ? { ...i, ...b, ...picked(i) } : i));
      return ok(items.find((i) => i["id"] === id));
    },
  });
  await open(page, `${PATH}&part=digest`);
  await expect(sect(page, "昨日の会話から覚えたこと")).toBeVisible();
  await expect(body(page).getByText(/^12\/27〜12\/28 · 会話 7 · 承認・差し戻し 5 · 7:48 にまとめた/)).toBeVisible();
  const learned = page.getByRole("list", { name: "覚えた（あなたの記憶）" });
  const raise = page.getByRole("list", { name: "上のグループに上げる候補（送るまで上がりません）" });
  const dropped = page.getByRole("list", { name: "捨てた（今回だけの話）" });
  await learned.getByRole("button", { name: "直す", exact: true }).click();
  const dlg = dialog(page, "覚えたことを直す");
  await dlg.getByLabel("覚えたこと").fill("請求書は税込を先に書く（全社）");
  await dlg.getByRole("button", { name: "直す", exact: true }).click();
  await expect(learned.getByText("請求書は税込を先に書く（全社）")).toBeVisible();
  await dropped.getByRole("button", { name: "拾い直す", exact: true }).click();
  await expect(learned.getByRole("listitem")).toHaveCount(2);
  await raise.getByRole("button", { name: "送る", exact: true }).click();
  await expect(raise).toHaveCount(0);
  const back = learned.getByRole("listitem").filter({ hasText: "明日の 10 時に電話" });
  await back.getByRole("button", { name: "消す", exact: true }).click();
  await expect(learned.getByRole("listitem")).toHaveCount(1);
  await expect
    .poll(() => calls.digest)
    .toEqual([
      { id: tid(501), body: { title: "請求書は税込を先に書く（全社）", note: "差し戻しから" } },
      { id: tid(503), body: { state: "kept" } },
      { id: tid(502), body: { state: "sent" } },
      { id: tid(503), body: { state: "removed" } },
    ]);
  items = [];
  await page.reload();
  await expect(body(page).getByText(/^まだまとめていません。/)).toBeVisible();
});

test("K2037-UI-015 引き継いでもらう：行の［引き継いでもらう］で小窓が開き、相手は自分のほかのメンバー（人の口は開いた時だけ読む）。相手・ひとことが無ければ訳を出して送らない。口が 403 なら小窓は開いたまま・通れば kind pass が届いて閉じる", async ({
  page,
}) => {
  await mockList(page);
  let read = 0;
  const people = [
    { id: ME, display_name: "高本", kind_id: "human" },
    { id: SATO, display_name: "佐藤", kind_id: "human" },
  ];
  await page.route(/\/api\/v1\/members(\?.*)?$/, (route) => {
    read += 1;
    return route.fulfill({ status: 200, json: { data: people, meta: { limit: 200 } } });
  });
  let reply: Reply | null = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  const calls = await todayApi(page, { day: () => ok(DAY), write: () => reply });
  await open(page, PATH);
  await expect(rows(page, MINE)).toHaveCount(2);
  const before = read;
  await rowOf(page, MINE, "チケット 2").getByRole("button", { name: "引き継いでもらう", exact: true }).click();
  const dlg = dialog(page, "引き継いでもらう");
  await expect(dlg.getByRole("radio")).toHaveCount(1);
  await expect.poll(() => read).toBe(before + 1);
  const go = dlg.getByRole("button", { name: "引き継いでもらう", exact: true });
  await go.click();
  await expect(dlg.getByText("相手を選んでください")).toBeVisible();
  await dlg.getByRole("radio", { name: "佐藤" }).check();
  await go.click();
  await expect(dlg.getByText("ひとことを入れてください")).toBeVisible();
  expect(calls.wrote).toEqual([]);
  await dlg.getByLabel("ひとこと").fill("押印欄を足して送ってください。");
  await go.click();
  await expect(page.getByText("この操作をする権限がありません")).toBeVisible();
  await expect(dlg).toBeVisible();
  reply = null;
  await go.click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText("引き継ぎを頼みました")).toBeVisible();
  const sent = {
    method: "POST",
    path: `/tickets/${tid(2)}/handovers`,
    body: { kind: "pass", to_member_id: SATO, reason: "押印欄を足して送ってください。" },
  };
  await expect.poll(() => calls.wrote).toEqual([sent, sent]);
});

test("K2037-UI-016 見え方の違う人・空・設定前：配られた分だけの人は表と終わりの印だけ（確定・直す・整理・明日へ・例外へのリンクが無い）。チケットが 1 件も無ければ［チケットを作る］が作る面を開く。はじめの設定が残っていれば［はじめの設定へ］", async ({
  page,
}) => {
  await mockList(page);
  await todayApi(page, {
    day: () => ok({ ...DAY, view: "member" }),
    queue: (v) => ok(queue(String(v), [], { blocked: 3, pool: 3, orphan: 3 })),
    shell: { roleId: "member" },
  });
  await open(page, PATH);
  await expect(rows(page, MINE)).toHaveCount(2);
  await expect(table(page, MINE).getByRole("checkbox")).toHaveCount(2);
  for (const name of ["今日を確定する", "直す", "残りを整理する", "明日へ", "引き継いでもらう"])
    await expect(btn(page, name), name).toHaveCount(0);
  await expect(exceptions(page)).toHaveCount(0);

  const empty = await page.context().newPage();
  await mockList(empty, NO_TICKETS);
  await todayApi(empty, { day: () => ok(day()) });
  await open(empty, PATH);
  await expect(body(empty).getByText("まだチケットがありません")).toBeVisible();
  await expect(empty.getByRole("table")).toHaveCount(0);
  await btn(empty, "チケットを作る").click();
  await expectArrived(empty, (u) => u.searchParams.get("new") === "1");

  const setup = await page.context().newPage();
  await mockList(setup, NO_TICKETS);
  await todayApi(setup, { day: () => ok(day()), shell: { setupLeft: 2 } });
  await open(setup, PATH);
  await expect(body(setup).getByText("まだはじめの設定が終わっていません")).toBeVisible();
  await expect(setup.getByRole("link", { name: "はじめの設定へ" })).toHaveAttribute("href", "/setup/bridge");
});

for (const width of [320, 375, 768, 1440])
  test(`K2037-UI-017 幅 ${width}：朝・日中・整理・詰まっている のどれも、頁が横にはみ出さず、題名と押す物が見える`, async ({
    page,
  }) => {
    await mockList(page);
    let now = MORNING;
    const long = "先方の担当者が異動したので、新しい担当が決まるまで待っています";
    await todayApi(page, {
      day: () => ok(now),
      queue: () =>
        ok(
          queue("blocked", [queueRow(10, { reason: { kind: "hold", text: long } })], {
            blocked: 1,
            pool: 0,
            orphan: 0,
          }),
        ),
    });
    await open(page, PATH, width);
    await expect(btn(page, "今日を確定する")).toBeVisible();
    expect(await overflowX(page), "朝").toBeLessThanOrEqual(0);
    now = DAY;
    await page.reload();
    await expect(rowOf(page, MINE, "チケット 2").getByRole("button", { name: "明日へ" })).toBeVisible();
    expect(await overflowX(page), "日中").toBeLessThanOrEqual(0);
    await btn(page, "残りを整理する").click();
    await expect(page.getByRole("group", { name: "チケット 2 の行き先" })).toBeVisible();
    expect(await overflowX(page), "整理").toBeLessThanOrEqual(0);
    await open(page, `${PATH}&part=blocked`, width);
    await expect(body(page).getByText(long)).toBeVisible();
    expect(await overflowX(page), "詰まっている").toBeLessThanOrEqual(0);
  });
