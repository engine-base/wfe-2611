// K-2053 目標 /goals の画面の試験（実 Chrome）：左のメニュー・見方・足す・直す・実績・受ける・つなぐ・着地・役・読めない時・幅。
//   口は網の手前で差し替える（k2053-kit.ts）。固定の待ちは使わない。行 ID（K2053-UI-…）は 11_tickets/K-2053.md の表と 1 対 1
import { expect, test } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { hydrated } from "../_lib/hydrated";
import {
  BOARD,
  DONE_TICKET,
  LOOSE,
  MEMBER_BOARD,
  MINE,
  NO_BOARD,
  OPEN_TICKET,
  ROOT,
  ROOT_SCOPE,
  TEAM,
  TODAY,
  gid,
  goalRow,
} from "./k2053-goals-sample";
import {
  NEW_GOAL,
  PATHS,
  WAIT,
  box,
  button,
  choose,
  dialog,
  expectKept,
  group,
  h1,
  inside,
  left,
  mark,
  mockGoals,
  openAt,
  pane,
  refuse,
  tab,
  toast,
  treeRow,
  wide,
} from "./k2053-kit";

const OTHER = "/company-model";
const TITLES = { root: "受注（10〜12月）", team: "営業：受注", mine: "新規のお客様" };
const VIEWS = [
  ["tree", "階層で見る"],
  ["flow", "配分と実績"],
  ["timeline", "タイムライン"],
  ["loose", "目標につながっていないもの（3）"],
  ["spent", "投資と成果"],
] as const;

test("K2053-UI-001 左のメニューの「目標」は台帳のすぐ下の開け閉めの行。ほかの頁では閉じ、押すと頁を移らずに中が開き、中の「目標」を押すと /goals へ移る。左のメニューは作り直されず、いまの場所の印は中の行だけ", async ({
  page,
}) => {
  await mockGoals(page);
  await openAt(page, OTHER);
  await hydrated(page);
  const labels = await left(page).locator(".k-nav-label").allTextContents();
  expect(labels.indexOf("目標")).toBe(labels.indexOf("台帳") + 1);
  await expect(group(left(page))).toHaveAttribute("aria-expanded", "false");
  await mark(left(page));
  await group(left(page)).click();
  expect(new URL(page.url()).pathname).toBe(OTHER);
  const row = inside(left(page)).getByRole("link", { name: "目標", exact: true });
  await row.click();
  await expectArrived(page, (u) => u.pathname === PATHS.goals);
  await expect(h1(page)).toHaveText("目標");
  await expect(row).toHaveAttribute("aria-current", "page");
  await expect(left(page).locator('[aria-current="page"]')).toHaveCount(1);
  await expectKept(left(page));
});

test("K2053-UI-002 見方のタブを全部押しても、左のメニュー・題・タブは同じ要素のまま。道の ?tab= に残り、読み直しても同じ見方に戻る。目標の口は読み直さない", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, PATHS.goals);
  await expect(treeRow(page, TITLES.root)).toBeVisible(WAIT);
  const kept = [left(page), h1(page), page.getByRole("tablist", { name: "見方" })];
  await mark(...kept);
  for (const [key, name] of VIEWS) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
    if (key !== "tree") expect(new URL(page.url()).searchParams.get("tab")).toBe(key);
    await expectKept(...kept);
  }
  await expect.poll(() => m.read.filter((r) => r === "/goals")).toHaveLength(1);
  await page.reload();
  await expect(tab(page, "投資と成果")).toHaveAttribute("aria-selected", "true", WAIT);
});

test("K2053-UI-003 目標が 0 本：空の画面から会社の目標を作る。題が無ければ送らず欄の下に訳・通ると小窓が閉じ、木にその行が出て選ばれる", async ({
  page,
}) => {
  const m = await mockGoals(page, { board: NO_BOARD });
  m.answer = (s) => {
    if (s.op === "POST /goals") m.board = { ...NO_BOARD, rows: [goalRow({ id: NEW_GOAL, title: "売上" })] };
    return null;
  };
  await openAt(page, PATHS.goals);
  await expect(page.getByText("まだ目標がありません")).toBeVisible(WAIT);
  await button(page, "目標を作る").click();
  const d = dialog(page, "目標を足す");
  await button(d, "足す").click();
  await expect(d.getByText("目標の題を入れてください")).toBeVisible();
  expect(m.sent).toEqual([]);
  await d.locator('input[name="title"]').fill("売上");
  await box(d, "目標値").fill("１，２００");
  await box(d, "単位").fill("万円");
  await button(d, "足す").click();
  await expect(d).toHaveCount(0);
  await expect(toast(page, "目標を足しました")).toBeVisible();
  await expect
    .poll(() => m.sent)
    .toEqual([
      {
        op: "POST /goals",
        body: {
          owner_kind: "scope",
          owner_scope_id: ROOT_SCOPE,
          title: "売上",
          target_value: 1200,
          unit: "万円",
          actual_from: "manual",
          entry_mode: "add",
        },
      },
    ]);
  await expect(treeRow(page, "売上（10〜12月）")).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).searchParams.get("goal")).toBe(NEW_GOAL);
});

test("K2053-UI-004 行の「＋」は親の単位と上の目標を引いて足す小窓を開き、断られたら開いたまま訳を出す。「…」の「直す」は版つきで送り、目標値の欄を持たない", async ({
  page,
}) => {
  const m = await mockGoals(page, { answer: () => refuse(409, "E-GOAL-004") });
  await openAt(page, PATHS.goals);
  await button(page, `${TITLES.team} の下に足す`).click();
  const add = dialog(page, "目標を足す");
  await expect(box(add, "単位")).toHaveValue("件");
  await expect(add.getByRole("combobox", { name: "上の目標", exact: true })).toContainText(TITLES.team);
  await add.locator('input[name="title"]').fill("訪問");
  await button(add, "足す").click();
  await expect(add.getByRole("alert")).toHaveText(
    "単位が違うので、そのままは足せません。「変換して足す」か「足さない」を選んでください",
  );
  await expect.poll(() => m.sent[0]?.body).toMatchObject({ parent_id: TEAM, rollup_kind: "sum", unit: "件" });
  await button(add, "やめる").click();
  await expect(add).toHaveCount(0);

  m.answer = () => null;
  await button(page, `${TITLES.root} のほかの操作`).click();
  await page.getByRole("menuitem", { name: "直す", exact: true }).click();
  const fix = dialog(page, "目標を直す");
  await expect(fix.locator('input[name="target"]')).toHaveCount(0);
  await expect(fix.getByRole("alert")).toHaveCount(0);
  await fix.locator('input[name="title"]').fill("受注の件数");
  await button(fix, "直す").click();
  await expect(fix).toHaveCount(0);
  await expect
    .poll(() => m.sent[1])
    .toMatchObject({ op: `PATCH /goals/${ROOT}`, body: { version: 2, title: "受注の件数" } });
  expect(m.sent[1]?.body).not.toHaveProperty("target_value");
});

test("K2053-UI-005 見せる相手：層の決まりより広い相手は選べず、選んだ相手を版つきで送る。「配る」は配分の画面へ移る", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, PATHS.goals);
  const menu = button(page, `${TITLES.root} のほかの操作`);
  await menu.click();
  await page.getByRole("menuitem", { name: "見せる相手を変える", exact: true }).click();
  const d = dialog(page, "見せる相手を変える");
  await expect(d.getByRole("radio", { name: "会社の全員" })).toHaveCount(0);
  await d.getByRole("radio", { name: "経営層だけ", exact: true }).check();
  await button(d, "変える").click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.sent).toEqual([{ op: `PATCH /goals/${ROOT}`, body: { version: 2, show_to: "top" } }]);
  await menu.click();
  await page.getByRole("menuitem", { name: "配る", exact: true }).click();
  await expectArrived(page, (u) => u.pathname === PATHS.allocation);
});

test("K2053-UI-006 実績を入れる：前に入れた分が出て、取り消せるのは自分の分だけ。数でない字は送らず、通ると日と数が 1 回届く", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, `${PATHS.goals}?goal=${ROOT}`);
  await button(pane(page, TITLES.root), "実績を入れる").click();
  const d = dialog(page, "実績を入れる");
  await expect(d.getByRole("list", { name: "前に入れた分" }).getByRole("listitem")).toHaveCount(2);
  await expect(d.getByRole("button", { name: /を取り消す$/ })).toHaveCount(1);
  await d.locator('input[name="value"]').fill("三");
  await button(d, "入れる").click();
  await expect(d.getByText("数で入れてください")).toBeVisible();
  expect(m.sent).toEqual([]);
  await button(d, "2026-12-20 の 5 件 を取り消す").click();
  await expect.poll(() => m.sent.map((s) => s.op)).toEqual([`DELETE /goal-entries/${gid(41)}`]);
  await d.locator('input[name="value"]').fill("３");
  await box(d, "覚え書き").fill("訪問から");
  await button(d, "入れる").click();
  await expect(d).toHaveCount(0);
  await expect
    .poll(() => m.sent[1])
    .toEqual({
      op: `POST /goals/${ROOT}/entries`,
      body: { occurred_on: TODAY, value: 3, note: "訪問から" },
    });
});

test("K2053-UI-007 配られた目標：自分の目標に「合意待ち」と 受ける・断る が出て、受けると 1 回届き、口の答えで札が替わる。結んだタスクはタスクの頁へのリンク", async ({
  page,
}) => {
  const m = await mockGoals(page);
  m.answer = () => {
    m.board = { ...BOARD, rows: BOARD.rows.map((r) => (r.id === MINE ? { ...r, agreement: "agreed" as const } : r)) };
    return null;
  };
  await openAt(page, PATHS.goals);
  const p = pane(page, TITLES.mine);
  await expect(p.getByText("合意待ち")).toBeVisible(WAIT);
  await expect(p.getByRole("link", { name: "見積書を送る" })).toHaveAttribute("href", `/tickets/${OPEN_TICKET}`);
  await expect(p.getByRole("link", { name: "訪問の日を決める" })).toHaveAttribute("href", `/tickets/${DONE_TICKET}`);
  await button(p, "受ける").click();
  await expect(toast(page, "目標を受けました")).toBeVisible();
  await expect(button(p, "受ける")).toHaveCount(0);
  await expect(p.getByText("合意待ち")).toHaveCount(0);
  await expect.poll(() => m.sent).toEqual([{ op: `POST /goals/${MINE}/answer`, body: { answer: "agree" } }]);
});

test("K2053-UI-008 つながっていないもの：未配分の数とタスクが分かれて出る。直せないタスクは見るだけ・選ばずに決めると訳が出て送らず、選ぶと目標の id が届く", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, `${PATHS.goals}?tab=loose`);
  const numbers = page.getByRole("table", { name: "まだ配っていない目標値" });
  await expect(numbers.locator("tbody tr")).toHaveCount(1, WAIT);
  await expect(numbers).toContainText("40 件");
  const tasks = page.getByRole("table", { name: "どの目標にもつながっていないタスク" });
  await expect(tasks.locator("tbody tr").filter({ hasText: "棚を直す" })).toContainText("見るだけ");
  await button(tasks, "EG-210 名刺を整理する を目標につなぐ").click();
  const d = dialog(page, "目標を選ぶ");
  await expect(d.getByRole("radio")).toHaveCount(BOARD.rows.length + 1);
  await button(d, "決める").click();
  await expect(d.getByText("目標を 1 つ選んでください")).toBeVisible();
  await d.getByRole("radio", { name: TITLES.team, exact: true }).check();
  await button(d, "決める").click();
  await expect(d).toHaveCount(0);
  await expect
    .poll(() => m.sent)
    .toEqual([{ op: `PUT /tickets/${LOOSE}/task-mark`, body: { goal_state: "goal", goal_id: TEAM } }]);
});

test("K2053-UI-009 自分のAI の着地：頼むと 1 回届き「読んでいます」になり、書き終わると字が出る。PC がつながっていなければ押す物を出さず、つなぐ画面への道を出す", async ({
  page,
}) => {
  const m = await mockGoals(page);
  m.answer = () => {
    m.board = { ...BOARD, landing: { state: "pending", body: null } };
    return null;
  };
  await openAt(page, PATHS.goals);
  await button(page, "着地を読んでもらう").click();
  await expect(page.getByText("このままの着地を読んでいます")).toBeVisible();
  await expect.poll(() => m.sent).toEqual([{ op: "POST /goal-notes", body: { kind: "goal_landing" } }]);
  m.board = { ...BOARD, landing: { state: "ready", body: { text: "このままだと 61 件です" } } };
  await expect(page.getByText("このままだと 61 件です")).toBeVisible(WAIT);
  m.board = { ...BOARD, pc: false };
  await page.reload();
  await expect(page.getByText("自分のAIは止まっています")).toBeVisible(WAIT);
  await expect(button(page, "着地を読んでもらう")).toHaveCount(0);
  await expect(page.locator("#k-main").getByRole("link", { name: "止まっているものを直す" })).toHaveAttribute(
    "href",
    "/setup/bridge",
  );
});

test("K2053-UI-010 役：担当者は見方のタブが無く、主の操作は「自主目標を足す」、直せない行に「＋」と「…」が無い。閲覧のみは足す物も押す物も無い", async ({
  page,
}) => {
  const m = await mockGoals(page, { board: MEMBER_BOARD, roleId: "member" });
  await openAt(page, PATHS.goals);
  await expect(button(page, "自主目標を足す")).toBeVisible(WAIT);
  await expect(page.getByRole("tablist", { name: "見方" })).toHaveCount(0);
  await expect(button(page, `${TITLES.root} の下に足す`)).toHaveCount(0);
  await expect(button(page, `${TITLES.mine} の下に足す`)).toHaveCount(1);
  m.board = { ...MEMBER_BOARD, role: "viewer", rows: MEMBER_BOARD.rows.slice(0, 1) };
  m.roleId = "viewer";
  await page.reload();
  await expect(page.locator("button.k-v2tree-main")).toHaveCount(1, WAIT);
  await expect(page.getByRole("button", { name: /足す/ })).toHaveCount(0);
  m.board = { ...NO_BOARD, role: "viewer", groups: MEMBER_BOARD.groups };
  await page.reload();
  await expect(page.getByText("まだ目標がありません")).toBeVisible(WAIT);
  await expect(button(page, "目標を作る")).toHaveCount(0);
});

test("K2053-UI-011 3 画面の読み込み中・503・403：題と左のメニューは出たまま。503 は E-PAGE-003、見る権限が無ければ E-PAGE-002、無い目標は 404 の訳", async ({
  page,
}) => {
  const m = await mockGoals(page);
  const pages = [
    [PATHS.goals, "目標"],
    [PATHS.allocation, "目標の配分"],
    [PATHS.edit, "目標を改訂する"],
  ] as const;
  for (const [path, title] of pages) {
    m.down = null;
    const release = m.hold();
    await openAt(page, path);
    await expect(h1(page), path).toHaveText(title);
    await expect(page.locator("#k-main [data-state='loading']"), path).toHaveCount(1);
    await expect(group(left(page)), path).toBeVisible();
    release();
    await expect(page.getByRole("tablist"), path).toBeVisible(WAIT);
    m.down = refuse(503, "E-PAGE-003");
    await page.reload();
    await expect(page.locator('[data-state="error"][data-code="E-PAGE-003"]'), path).toBeVisible(WAIT);
    await expect(h1(page), path).toHaveText(title);
    await expect(group(left(page)), path).toBeVisible();
    m.down = refuse(403, "FORBIDDEN");
    await page.reload();
    await expect(page.locator('[data-state="error"][data-code="E-PAGE-002"]'), path).toBeVisible(WAIT);
  }
  m.down = refuse(404, "NOT_FOUND");
  await page.reload();
  await expect(page.locator('[data-state="error"][data-code="E-PAGE-001"]')).toBeVisible(WAIT);
});

test("K2053-UI-012 幅 320・375・430・768・1440 で、目標の 5 つの見方と配分・改訂の全部のタブが横にはみ出さず、題が出たまま", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await mockGoals(page);
  for (const path of [PATHS.goals, PATHS.allocation, PATHS.edit]) {
    await openAt(page, path);
    const tabs = page.getByRole("tab");
    await expect(tabs.first()).toBeVisible(WAIT);
    const count = await tabs.count();
    for (const width of [320, 375, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      for (let i = 0; i < count; i += 1) {
        await tabs.nth(i).click();
        await expect(h1(page)).toBeVisible();
        await expect.poll(() => wide(page), `${path} 幅 ${width} のタブ ${i + 1}`).toBe(0);
      }
    }
  }
});

test("K2053-UI-013 幅 375：下のタブの「メニュー」の引き出しに「目標」が在り、中の「目標」から /goals を開ける。足す小窓も横にはみ出さない", async ({
  page,
}) => {
  await mockGoals(page);
  await openAt(page, OTHER, 375);
  await hydrated(page);
  await button(page.getByRole("navigation", { name: "下のタブ" }), "メニュー").click();
  const sheet = page.getByRole("navigation", { name: "メニュー（全部）" });
  await group(sheet).click();
  await inside(sheet).getByRole("link", { name: "目標", exact: true }).click();
  await expectArrived(page, (u) => u.pathname === PATHS.goals);
  await button(page, `${TITLES.root} の下に足す`).click();
  const d = dialog(page, "目標を足す");
  await choose(page, d, "上への積み上げ方", "変換して足す");
  await button(d, "足す").click();
  await expect(d.getByText(/0 より大きい数で入れてください/)).toBeVisible();
  await expect.poll(() => wide(page)).toBe(0);
});
