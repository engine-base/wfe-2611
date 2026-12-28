// K-2017 タスク /tasks の画面の試験・その 2：申し送りと会話のまとめ・道しるべの 3 つの見え方・足す小窓・引き継いでもらう小窓・
//   カンバンとガント・担当者の見え方・空と設定前・止まっている 1 件。実 Chrome。行 ID（K2017-UI-…）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   口は網の手前で差し替える（k2017-tasks-mock.ts の taskApi。土台は一覧の試験の mockList）。
//   書く操作は、口に届いた体（calls）と、答えで替わった画面の両方を見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { ME, SALES, TASK, mockList, open } from "./list-mock";
import { AI, COMMITTED, DAY, MSG_012, NOW, TODAY } from "./k2017-tasks-mock";
import { btn, day, fail, h1, item, link, note, notes, ok, openRow, plain, queue, queueRow } from "./k2017-tasks-mock";
import { rowOf, rows, tab, table, taskApi, tid, type Reply, type Row } from "./k2017-tasks-mock";

const SATO = "33333333-0000-4000-8000-000000000001";
const COUNTS = { blocked: 4, pool: 1, orphan: 1 };
const nav = (page: Page) => page.getByRole("navigation", { name: "タスクの見方" });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const DIGEST = {
  from_on: "2026-12-27",
  to_on: TODAY,
  conversations: 7,
  decisions: 5,
  items: [
    {
      id: tid(501),
      group: "learned",
      title: "請求書は税込を先に書く",
      note: "差し戻し 1 件から",
      state: "kept",
      raise_group_id: null,
    },
    {
      id: tid(502),
      group: "raise",
      title: "着手金は契約時に 3 割",
      note: "上げ先 営業",
      state: "kept",
      raise_group_id: SALES,
    },
    {
      id: tid(503),
      group: "dropped",
      title: "明日の 10 時に電話する",
      note: "予定",
      state: "removed",
      raise_group_id: null,
    },
  ],
};
const digestNote = (items: Row[] = DIGEST.items) => note("ready", { ...DIGEST, items }, "2026-12-27T22:48:00.000Z");

// 作り物の期限の字が日が進んで替わらないよう、頁の時計を今日（口の today と同じ日）で止める
test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(NOW);
});

test("K2017-UI-009 申し送りと会話のまとめの入口：出来ている申し送りは「高本のAI · 申し送り」と最初の 1 行が畳んで出て、開くと全文とリンク［高本のAIの動きを見る］（/ai）。溜まった会話が在ると「昨日の会話をまとめる」の行が出て、［まとめる］は頼む口に kind digest を 1 回送り /tasks?view=digest へ移る。PC がつながっていない（409・E-TASK-012）は正本の文を知らせて移らない", async ({
  page,
}) => {
  await mockList(page);
  let askReply: Reply = fail(409, "E-TASK-012");
  const letter = note("ready", {
    lead: "まず見積もりを今日中に。",
    text: "おはようございます。昨日の続きは 2 件です。",
  });
  const calls = await taskApi(page, {
    day: () => ok(DAY),
    notes: () => ok(notes({ backlog: { days: 2, conversations: 7 }, letter })),
    ask: () => askReply,
  });
  await open(page, "/tasks");
  const fold = page.locator("details.k-v2task-letter");
  await expect(fold.locator("summary")).toContainText(`${AI} · 申し送り`);
  await expect(fold.locator("summary")).toContainText("まず見積もりを今日中に。");
  await expect(fold.getByText("おはようございます。昨日の続きは 2 件です。")).toBeHidden();
  await fold.locator("summary").click();
  await expect(fold.getByText("おはようございます。昨日の続きは 2 件です。")).toBeVisible();
  await expect(fold.getByText("12/28（月）7:30")).toBeVisible();
  await expect(fold.getByRole("link", { name: `${AI}の動きを見る` })).toHaveAttribute("href", "/ai");
  await expect(page.getByText("溜まっている分：2 日分・会話 7（記憶に使わない会話は読みません）")).toBeVisible();
  await btn(page, "まとめる").click();
  await expect(page.getByText(MSG_012)).toBeVisible();
  await expect.poll(() => calls.ask).toEqual([{ date: TODAY, kind: "digest" }]);
  await expect(page).not.toHaveURL(/view=digest/);
  askReply = ok({ job_id: tid(800), kind: "digest", state: "pending" }, 201);
  await btn(page, "まとめる").click();
  await expectArrived(page, /[?&]view=digest/);
  await expect.poll(() => calls.ask.length).toBe(2);
  await expect(page.getByText("昨日の会話をまとめ始めました")).toBeVisible();
});

test("K2017-UI-010 昨日の会話をまとめた（/tasks?view=digest）：範囲の 1 行と、区画 覚えた 1・上げる候補 1・捨てた 1。［消す］は直す口に state removed を送り行が消える・［送る］は state sent・［拾い直す］は state kept。［直す］の小窓で題を替えると title と note が届く。［タスクの一覧へ戻る］は /tasks。まだ出来ていない間は「まとめています」・まとめが無い日は「まだまとめていません」", async ({
  page,
}) => {
  await mockList(page);
  let items: Row[] = DIGEST.items;
  const calls = await taskApi(page, {
    day: () => ok(DAY),
    notes: () => ok(notes({ digest: digestNote(items) })),
    digest: (id, body) => {
      items = items.map((i) =>
        i["id"] === id
          ? { ...i, ...body, ...(i["group"] === "dropped" && body["state"] === "kept" ? { group: "learned" } : {}) }
          : i,
      );
      return ok(items.find((i) => i["id"] === id));
    },
  });
  await open(page, "/tasks?view=digest");
  expect(plain(await h1(page).textContent())).toBe("タスク");
  await expect(page.getByRole("heading", { name: "昨日の会話から覚えたこと" })).toBeVisible();
  await expect(
    page.getByText("12/27〜12/28 · 会話 7 · 承認・差し戻し 5 · 7:48 にまとめた（あなたの PC で読みました）"),
  ).toBeVisible();
  const learned = page.getByRole("list", { name: "覚えた（あなたの記憶）" });
  const raise = page.getByRole("list", { name: "上のグループに上げる候補（送るまで上がりません）" });
  const dropped = page.getByRole("list", { name: "捨てた（今回だけの話）" });
  await expect(learned.getByRole("listitem")).toHaveCount(1);
  await learned.getByRole("button", { name: "直す", exact: true }).click();
  const dlg = dialog(page, "覚えたことを直す");
  await dlg.getByLabel("覚えたこと").fill("請求書は税込を先に書く（全社）");
  await dlg.getByRole("button", { name: "直す", exact: true }).click();
  await expect(learned.getByText("請求書は税込を先に書く（全社）")).toBeVisible();
  await expect
    .poll(() => calls.digest[0])
    .toEqual({ id: tid(501), body: { title: "請求書は税込を先に書く（全社）", note: "差し戻し 1 件から" } });
  await dropped.getByRole("button", { name: "拾い直す", exact: true }).click();
  await expect(learned.getByRole("listitem")).toHaveCount(2);
  await expect(dropped).toHaveCount(0);
  await expect.poll(() => calls.digest[1]).toEqual({ id: tid(503), body: { state: "kept" } });
  await raise.getByRole("button", { name: "送る", exact: true }).click();
  await expect(raise).toHaveCount(0);
  await expect.poll(() => calls.digest[2]).toEqual({ id: tid(502), body: { state: "sent" } });
  await learned
    .getByRole("listitem")
    .filter({ hasText: "明日の 10 時に電話する" })
    .getByRole("button", { name: "消す", exact: true })
    .click();
  await expect(learned.getByRole("listitem")).toHaveCount(1);
  await expect.poll(() => calls.digest[3]).toEqual({ id: tid(503), body: { state: "removed" } });
  await expect(link(page, "タスクの一覧へ戻る")).toHaveAttribute("href", "/tasks");

  const other = await page.context().newPage();
  await mockList(other);
  let state = "pending";
  await taskApi(other, { day: () => ok(DAY), notes: () => ok(notes(state === "none" ? {} : { digest: note(state) })) });
  await open(other, "/tasks?view=digest");
  await expect(other.getByText("まとめています。あなたの PC で読んでいるので、少し待つと出ます")).toBeVisible();
  state = "none";
  await other.reload();
  await expect(other.getByText("まだまとめていません。タスクの一覧の［まとめる］から頼めます")).toBeVisible();
});

test("K2017-UI-011 道しるべと 3 つの見え方：道しるべは「一覧」「詰まっている 4」「引き継げる仕事 1」「行き先のないタスク 1」（数は口の counts）。詰まっているは列 やること・担当・理由・いつから・一手 と理由の札、承認待ちの行は［承認待ちを開く］（/approvals）。引き継げる仕事の［引き継ぐ］は引き継ぎの口に kind offer を 1 回送る。行き先のないタスクの［目標を選ぶ］の小窓で「自主目標にする」を選ぶと印の口に goal_state own が届き、読み直して 0 件になる", async ({
  page,
}) => {
  await mockList(page);
  let orphan = [queueRow(13, { overdue: true, due_on: "2026-12-20", reason: { kind: "no_goal", text: null } })];
  const blocked = [
    queueRow(10, { reason: { kind: "hold", text: "先方の担当者が異動" } }),
    queueRow(11, { reason: { kind: "approval", text: null }, owner: { member_id: tid(600), name: AI, ai: true } }),
  ];
  const calls = await taskApi(page, {
    day: () => ok(DAY),
    queue: (view) => {
      const counts = { ...COUNTS, orphan: orphan.length };
      if (view === "pool")
        return ok(queue("pool", [queueRow(12, { due_on: "2026-12-29", estimate_minutes: 120 })], counts));
      if (view === "orphan") return ok(queue("orphan", orphan, counts));
      return ok(queue("blocked", blocked, counts));
    },
    mark: (id) => {
      orphan = [];
      return ok({ ticket_id: id, next_move: null, goal_state: "own", goal: null });
    },
  });
  await open(page, "/tasks");
  await expect(nav(page).getByRole("link")).toHaveText([
    "一覧",
    "詰まっている 4",
    "引き継げる仕事 1",
    "行き先のないタスク 1",
  ]);
  await expect(nav(page).getByRole("link", { name: "一覧" })).toHaveAttribute("aria-current", "page");
  await nav(page).getByRole("link", { name: "詰まっている 4" }).click();
  await expectArrived(page, /[?&]view=blocked/);
  await expect(table(page, "詰まっている").locator("thead th")).toContainText([
    "やること",
    "担当",
    "理由",
    "いつから",
    "一手",
  ]);
  await expect(rowOf(page, "詰まっている", "チケット 10").locator(".k-badge")).toHaveText(["保留"]);
  await expect(rowOf(page, "詰まっている", "チケット 10")).toContainText("先方の担当者が異動");
  await expect(
    rowOf(page, "詰まっている", "チケット 11").getByRole("link", { name: "承認待ちを開く" }),
  ).toHaveAttribute("href", "/approvals");
  await expect.poll(() => calls.queue).toContain("blocked");

  await nav(page).getByRole("link", { name: "引き継げる仕事 1" }).click();
  await expect(rows(page, "引き継げる仕事")).toHaveCount(1);
  await rowOf(page, "引き継げる仕事", "チケット 12").getByRole("button", { name: "引き継ぐ", exact: true }).click();
  await expect(page.getByText("引き継ぎを申し出ました")).toBeVisible();
  await expect
    .poll(() => calls.wrote)
    .toEqual([
      {
        method: "POST",
        path: `/tickets/${tid(12)}/handovers`,
        body: { kind: "offer", reason: "引き継げる仕事から申し出ました" },
      },
    ]);

  await nav(page).getByRole("link", { name: "行き先のないタスク 1" }).click();
  await expect(rowOf(page, "行き先のないタスク", "チケット 13").locator(".k-badge")).toHaveText(["行き先がない"]);
  await rowOf(page, "行き先のないタスク", "チケット 13")
    .getByRole("button", { name: "目標を選ぶ", exact: true })
    .click();
  const dlg = dialog(page, "目標を選ぶ");
  await dlg.getByRole("radio", { name: "自主目標にする" }).check();
  await dlg.getByRole("button", { name: "決める", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => calls.mark).toEqual([{ id: tid(13), body: { goal_state: "own" } }]);
  await expect(nav(page).getByRole("link", { name: "行き先のないタスク 0" })).toBeVisible();
  await expect(page.getByText("いまは 0 件です。")).toBeVisible();
});

test("K2017-UI-012 足す小窓：［タスクを足す］で小窓「タスクを足す」が開く。やることが空のままの［足す］は欄の下に訳を出して口を呼ばない。入れて［足す］を押すと、作る口（グループ・種類・担当は自分・期限・見込み）→ 印の口（次の一手・目標の選び）の順に 1 回ずつ届き、小窓が閉じて「タスクを足しました」と読み直し。［高本のAIにやらせる］は作る口の後に任せる口も呼ぶ。Esc は口を呼ばずに閉じる", async ({
  page,
}) => {
  await mockList(page);
  const calls = await taskApi(page, { day: () => ok(DAY) });
  await open(page, "/tasks");
  await btn(page, "タスクを足す").click();
  const dlg = dialog(page, "タスクを足す");
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await btn(page, "タスクを足す").click();
  await dlg.getByRole("button", { name: "足す", exact: true }).click();
  await expect(dlg.getByText("やることを入れてください")).toBeVisible();
  expect(calls.wrote).toEqual([]);
  await dlg.getByLabel("やること").fill("SOICO 概算見積を出す");
  await dlg.getByLabel("次の一手").fill("先方の工数表を読む");
  await dlg.getByRole("radio", { name: "自主目標にする" }).check();
  await dlg.getByLabel("見込み時間").fill("90");
  await dlg.getByLabel("期限").fill("2026-12-30");
  await dlg.getByRole("button", { name: "足す", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText("タスクを足しました")).toBeVisible();
  await expect
    .poll(() => calls.wrote)
    .toEqual([
      {
        method: "POST",
        path: "/tickets",
        body: {
          title: "SOICO 概算見積を出す",
          scope_id: SALES,
          kind_id: TASK,
          assignee_member_id: ME,
          due_on: "2026-12-30",
          estimate_minutes: 90,
        },
      },
    ]);
  await expect
    .poll(() => calls.mark)
    .toEqual([{ id: tid(900), body: { next_move: "先方の工数表を読む", goal_state: "own" } }]);
  await expect.poll(() => calls.get.length).toBe(2);

  await btn(page, "タスクを足す").click();
  await dlg.getByLabel("やること").fill("新着の確認");
  await dlg.getByLabel("期限").fill("2026-12-29");
  await dlg.getByRole("button", { name: `${AI}にやらせる`, exact: true }).click();
  await expect(page.getByText(`${AI}に頼みました`)).toBeVisible();
  await expect
    .poll(() => calls.wrote.slice(1).map((w) => `${w.method} ${w.path}`))
    .toEqual(["POST /tickets", `POST /tickets/${tid(900)}/delegate`]);
  await expect.poll(() => calls.mark[1]).toEqual({ id: tid(900), body: { goal_state: "none" } });
});

test("K2017-UI-013 引き継いでもらう小窓：開いた 1 件の［引き継いでもらう］で小窓が開き、相手は自分のほかのメンバー。ひとことが空のままでは訳を出して口を呼ばない。相手とひとことを入れて［引き継いでもらう］を押すと、引き継ぎの口に kind pass・相手・ひとことが 1 回届き「引き継ぎを頼みました」。［担当だけ変える（指示）］は kind distribute。口が 403 なら正本の文を知らせて小窓は開いたまま", async ({
  page,
}) => {
  await mockList(page);
  await page.route(/\/api\/v1\/members(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [
          { id: ME, display_name: "高本", kind_id: "human" },
          { id: SATO, display_name: "佐藤", kind_id: "human" },
        ],
        meta: { limit: 200 },
      }),
    }),
  );
  let reply: Reply | null = null;
  const calls = await taskApi(page, { day: () => ok(DAY), write: () => reply });
  await open(page, "/tasks");
  await openRow(page, "今日のタスク", "チケット 2");
  await btn(page, "引き継いでもらう").click();
  const dlg = dialog(page, "引き継いでもらう");
  await expect(dlg.getByRole("radio")).toHaveCount(1);
  await dlg.getByRole("radio", { name: "佐藤" }).check();
  await dlg.getByRole("button", { name: "引き継いでもらう", exact: true }).click();
  await expect(dlg.getByText("ひとことを入れてください")).toBeVisible();
  expect(calls.wrote).toEqual([]);
  await dlg.getByLabel("ひとこと").fill("押印欄を足して送るところまでお願いします。");
  reply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  await dlg.getByRole("button", { name: "引き継いでもらう", exact: true }).click();
  await expect(page.getByText("この操作をする権限がありません")).toBeVisible();
  await expect(dlg).toBeVisible();
  await expect.poll(() => calls.wrote.length).toBe(1);
  reply = null;
  await dlg.getByRole("button", { name: "引き継いでもらう", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText("引き継ぎを頼みました")).toBeVisible();
  const sent = { to_member_id: SATO, reason: "押印欄を足して送るところまでお願いします。" };
  await expect
    .poll(() => calls.wrote[1])
    .toEqual({ method: "POST", path: `/tickets/${tid(2)}/handovers`, body: { kind: "pass", ...sent } });
  await btn(page, "引き継いでもらう").click();
  await dlg.getByRole("radio", { name: "佐藤" }).check();
  await dlg.getByLabel("ひとこと").fill("押印欄を足して送るところまでお願いします。");
  await dlg.getByRole("button", { name: "担当だけ変える（指示）", exact: true }).click();
  await expect(page.getByText("担当を変えました")).toBeVisible();
  await expect
    .poll(() => calls.wrote[2])
    .toEqual({ method: "POST", path: `/tickets/${tid(2)}/handovers`, body: { kind: "distribute", ...sent } });
});

test("K2017-UI-014 カンバン・ガント・担当者の見え方・空・設定前：カンバンの列は会社の状態の並び（未着手 … 完了）で、カードは今日の分と候補。ガントは 1440 で出て、375 では「スマホではガントを出しません。リストかカンバンで見てください」。見え方 member は札「配られた分だけ」で道しるべも［タスクを足す］も出さない。チケットが 1 本も無い時は「まだタスクがありません」、はじめの設定が残っていれば「まだはじめの設定が終わっていません」と［はじめの設定へ］", async ({
  page,
}) => {
  await mockList(page);
  await taskApi(page, { day: () => ok(DAY) });
  await open(page, "/tasks");
  await tab(page, "カンバン").click();
  const board = page.getByRole("group", { name: "カンバン" });
  const lanes = board.locator("section.k-v2kb-col");
  await expect(lanes).toHaveCount(7);
  await expect(lanes.first()).toHaveAttribute("aria-label", "未着手 3 件");
  await expect(lanes.last()).toHaveAttribute("aria-label", "完了 1 件");
  await expect(board.getByText("チケット 2")).toBeVisible();
  await expect(board.getByText("チケット 4")).toBeVisible();
  await tab(page, "ガント").click();
  await expect(page.locator(".k-v2task-gantt")).toBeVisible();
  await expect(page.getByText("スマホではガントを出しません。リストかカンバンで見てください")).toBeHidden();
  await open(page, "/tasks", 375);
  await tab(page, "ガント").click();
  await expect(page.getByText("スマホではガントを出しません。リストかカンバンで見てください")).toBeVisible();

  const member = await page.context().newPage();
  await mockList(member);
  await taskApi(member, { day: () => ok({ ...DAY, view: "member" }), shell: { roleId: "member" } });
  await open(member, "/tasks");
  await expect(member.getByText("配られた分だけ")).toBeVisible();
  await expect(rows(member, "今日のタスク")).toHaveCount(2);
  await expect(member.getByRole("navigation", { name: "タスクの見方" })).toHaveCount(0);
  await expect(member.getByRole("button", { name: "タスクを足す" })).toHaveCount(0);

  const empty = await page.context().newPage();
  await mockList(empty, { list: () => ({ status: 200, body: { data: [], meta: { next_cursor: null } } }) });
  await taskApi(empty, { day: () => ok(day()) });
  await open(empty, "/tasks");
  await expect(empty.getByText("まだタスクがありません")).toBeVisible();
  await expect(empty.getByRole("table")).toHaveCount(0);
  await empty.getByRole("link", { name: "タスクを足す" }).click();
  await expect(empty.getByRole("dialog", { name: "タスクを足す" })).toBeVisible();

  const setup = await page.context().newPage();
  await mockList(setup, { list: () => ({ status: 200, body: { data: [], meta: { next_cursor: null } } }) });
  await taskApi(setup, { day: () => ok(day()), shell: { setupLeft: 2 } });
  await open(setup, "/tasks");
  await expect(setup.getByText("まだはじめの設定が終わっていません")).toBeVisible();
  await expect(setup.getByRole("link", { name: "はじめの設定へ" })).toHaveAttribute("href", "/setup/bridge");
});

test("K2017-UI-015 止まっている：AI に任せた 1 件の最新の実行が止まっていれば、開いた中身に「このスキルは止まっています」「運営が直しています。」と札「止まっている」が出て、押す物は［高本のAIの動きを見る］（/ai）だけ（直す画面への入口は置かない）。詰まっている物に止まった実行が在れば、上に知らせ「AI は止まっています」。実行の口が失敗しても中身は出て、止まっている知らせは出さない", async ({
  page,
}) => {
  await mockList(page);
  const mine = day(
    { items: [item(2, { reason: "picked", delegated_to_clone: true }), item(3, { reason: "picked" })] },
    { ...COMMITTED, estimate_minutes: 40 },
  );
  let runs: Reply = ok([
    {
      id: tid(950),
      status: "stopped",
      reason_kind: "skill_stopped",
      stopped_reason: "スキルが止まった",
      created_at: "2026-12-27T23:00:00.000Z",
    },
  ]);
  await taskApi(page, {
    day: () => ok(mine),
    runs: () => runs,
    queue: () =>
      ok(
        queue("blocked", [queueRow(2, { reason: { kind: "stopped", text: null } })], {
          blocked: 1,
          pool: 0,
          orphan: 0,
        }),
      ),
  });
  await open(page, "/tasks");
  await expect(page.getByText("AI は止まっています")).toBeVisible();
  await tab(page, `${AI}が進めている 1`).click();
  await openRow(page, `${AI}が進めている`, "チケット 2");
  await expect(page.getByText("このスキルは止まっています")).toBeVisible();
  await expect(page.getByText("運営が直しています。")).toBeVisible();
  await expect(page.locator(".k-badge", { hasText: "止まっている" }).first()).toBeVisible();
  await expect(link(page, `${AI}の動きを見る`)).toHaveAttribute("href", "/ai");
  await expect(btn(page, "終わりにする")).toHaveCount(0);

  runs = { status: 500, body: { error: "server_error", code: "INTERNAL" } };
  await page.reload();
  await tab(page, `${AI}が進めている 1`).click();
  await expect(rowOf(page, `${AI}が進めている`, "チケット 2")).toHaveCount(1);
  await expect(page.getByText("このスキルは止まっています")).toHaveCount(0);
});
