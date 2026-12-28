// K-2053 目標の配分 /goals/:id/allocation・目標を改訂する /goals/:id/edit の画面の試験（実 Chrome）：配る・決まりの小窓・改訂・逆算・終える・行き先。
//   口は網の手前で差し替える（k2053-kit.ts）。固定の待ちは使わない。行 ID（K2053-UI-…）は 11_tickets/K-2053.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { ALLOCATION, COMPANY, K_DEV, K_SALES, OPEN_TICKET, OWN, REVISION, ROOT, TODAY } from "./k2053-goals-sample";
import {
  PATHS,
  WAIT,
  box,
  button,
  choose,
  confirm,
  dialog,
  expectKept,
  h1,
  left,
  mark,
  mockGoals,
  openAt,
  refuse,
  tab,
  toast,
} from "./k2053-kit";

const amount = (page: Page, who: string) => box(page, new RegExp(`^${who} に配る数`));
const LINKED = "紐づいているもの（行き先を決めるまで赤で残る）";

test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(new Date(`${TODAY}T00:00:00.000Z`));
});

test("K2053-UI-020 配る：変えた相手の数だけが確かめの後に 1 回届き、「配りました」と新しい数・合意待ちが出る。タブを替えても題と左のメニューは同じ要素のまま", async ({
  page,
}) => {
  const m = await mockGoals(page);
  m.answer = () => {
    const [sales, dev] = ALLOCATION.receivers;
    m.allocation = {
      ...ALLOCATION,
      alloc_version: 4,
      goal: { ...ALLOCATION.goal, allocated: 100, unallocated: 0 },
      receivers: [sales!, { ...dev!, child_goal_id: OWN, value: 40, agreement: "waiting" }],
    };
    return null;
  };
  await openAt(page, PATHS.allocation);
  await expect(amount(page, "営業")).toHaveValue("60", WAIT);
  await mark(left(page), h1(page));
  await amount(page, "開発").fill("４０");
  await button(page, "配る").click();
  await expect(confirm(page)).toContainText(`${COMPANY} › 受注 100 件 を配りますか`);
  expect(m.sent).toEqual([]);
  await button(confirm(page), "配る").click();
  await expect(page.getByText("配りました", { exact: true })).toBeVisible();
  await expect
    .poll(() => m.sent)
    .toEqual([{ op: `PUT /goals/${ROOT}/allocation`, body: { alloc_version: 3, rows: [{ key: K_DEV, value: 40 }] } }]);
  await expect(page.getByRole("table", { name: "配る先" })).toContainText("合意待ち");
  await tab(page, "未配分 1").click();
  await expect(page.getByText("開発 › 受注 40 件")).toBeVisible();
  for (const name of ["見せる範囲 2", "単位の変換 0", "配り方", "配る"]) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
    await expectKept(left(page), h1(page));
  }
});

test("K2053-UI-021 配れない時：数でない字・変えた数なしは送らずに訳・数を空にすると「終える」と確かめ・先に変えられていたら（409）正本の文を出して読み直す", async ({
  page,
}) => {
  const m = await mockGoals(page, { answer: () => refuse(409, "E-GOAL-001") });
  const send = async () => {
    await button(page, "配る").click();
    await button(confirm(page), "配る").click();
    await expect(confirm(page)).toHaveCount(0);
  };
  await openAt(page, PATHS.allocation);
  await expect(amount(page, "営業")).toBeVisible(WAIT);
  await send();
  await expect(toast(page, "変えた数がありません")).toBeVisible();
  await amount(page, "開発").fill("たくさん");
  await send();
  await expect(toast(page, "開発 に配る数を、0 以上の数で入れてください")).toBeVisible();
  expect(m.sent).toEqual([]);
  await amount(page, "開発").fill("");
  await amount(page, "営業").fill("");
  await button(page, "配る").click();
  await expect(confirm(page)).toContainText("営業 は数が空なので、配っていた目標を終えます");
  await button(confirm(page), "配る").click();
  await expect(toast(page, "ほかの人が先に変えました")).toBeVisible();
  await expect
    .poll(() => m.sent.map((s) => s.body))
    .toEqual([{ alloc_version: 3, rows: [{ key: K_SALES, value: null }] }]);
  await expect.poll(() => m.read.filter((r) => r === PATHS.allocation).length).toBe(2);
  await expect(page.getByText("配りました", { exact: true })).toHaveCount(0);
});

test("K2053-UI-022 決まりの小窓：見せる範囲・配り方・つなぎ方・層・単位が、それぞれの口へ版つきで 1 回届く。断られた時（409）は小窓を開いたまま正本の文", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, PATHS.allocation);
  await tab(page, "見せる範囲 2").click();
  await button(page, "営業 の見せる範囲を変える").click();
  const vis = dialog(page, "見せる範囲を変える");
  await choose(page, vis, "この層の目標を見せる相手", "グループのマネージャーまで");
  await button(vis, "保存する").click();
  await expect(vis).toHaveCount(0);
  await tab(page, "配り方").click();
  await button(page, "会社 → グループ の配り方を変える").click();
  const mode = dialog(page, "配り方を変える");
  await choose(page, mode, "いつもの配り方", "合意を取る");
  await choose(page, mode, "この目標だけの配り方", "そのまま指示");
  await button(mode, "保存する").click();
  await expect(mode).toHaveCount(0);
  await tab(page, "単位の変換 0").click();
  await button(page, "変換を足す").click();
  const conv = dialog(page, "単位の変換を足す");
  await button(conv, "足す").click();
  await expect(conv.getByText("下の目標を選んでください")).toBeVisible();
  await choose(page, conv, "下の目標（まだどこにもつながっていない目標）", "高本 聖斗 › 提案の書き方を学ぶ");
  await choose(page, conv, "つなぎ方", "足さない（つなぐだけ）");
  await button(conv, "足す").click();
  await expect(conv).toHaveCount(0);
  await expect
    .poll(() => m.sent)
    .toEqual([
      {
        op: "PUT /goal-rules",
        body: { key: K_SALES, version: 1, show_to: "managers", down: "members", side: "hide" },
      },
      { op: "PUT /goal-rules", body: { key: "group", version: 0, hand_mode: "agree" } },
      { op: `PATCH /goals/${ROOT}`, body: { version: 2, hand_mode: "direct" } },
      { op: `PATCH /goals/${OWN}`, body: { version: 1, parent_id: ROOT, rollup_kind: "none", note: "" } },
    ]);
  m.answer = () => refuse(409, "E-GOAL-008");
  await button(page, "単位を作る").click();
  const unit = dialog(page, "単位を作る");
  await unit.locator('input[name="unit-name"]').fill("件");
  await button(unit, "作る").click();
  await expect(unit.getByRole("alert")).toHaveText("同じ単位がもうあります。今ある単位を選んでください");
  await expect.poll(() => m.sent.at(-1)).toEqual({ op: "POST /goal-units", body: { label: "件", decimals: 0 } });
});

test("K2053-UI-023 直せない人：配分も改訂も見るだけで、欄と押す物が無い", async ({ page }) => {
  const see = { can_edit: false };
  await mockGoals(page, {
    allocation: {
      ...ALLOCATION,
      ...see,
      can_layers: false,
      visibility: ALLOCATION.visibility.map((v) => ({ ...v, ...see })),
      modes: ALLOCATION.modes.map((v) => ({ ...v, ...see })),
    },
    revision: { ...REVISION, ...see, tickets: REVISION.tickets.map((t) => ({ ...t, can_move: false })) },
  });
  await openAt(page, PATHS.allocation);
  await expect(page.getByRole("table", { name: "配る先" })).toBeVisible(WAIT);
  await expect(amount(page, "営業")).toHaveCount(0);
  await expect(button(page, "配る")).toHaveCount(0);
  await expect(button(page, "層を足す")).toHaveCount(0);
  await tab(page, "見せる範囲 2").click();
  await expect(page.getByRole("table", { name: "見せる範囲" })).toContainText("見るだけ");
  await openAt(page, PATHS.edit);
  await expect(page.getByText(/^見るだけです/)).toBeVisible(WAIT);
  await expect(button(page, "改訂する")).toHaveCount(0);
  await expect(button(page, "この案で配る")).toHaveCount(0);
  await tab(page, "無くす・終える").click();
  await expect(page.getByRole("table", { name: LINKED })).toContainText("担当の人が決める");
  await expect(button(page, "終了する")).toHaveCount(0);
});

test("K2053-UI-024 改訂する：数を書き替えるとその数の逆算の案を読み直し（書かない）、押すと変えた欄と訳だけが版つきで届く。前の版と同じなら送らない。版の履歴に新しい版が残る", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, PATHS.edit);
  await mark(left(page));
  await button(page, "改訂する").click();
  await expect(page.getByRole("alert").filter({ hasText: "前の版と同じです" })).toBeVisible(WAIT);
  expect(m.sent).toEqual([]);
  await box(page, "目標").fill("120");
  const plan = page.getByRole("table", { name: "逆算の案" });
  await expect(plan).toContainText("営業 › 受注 60 件 → 120 件");
  await expectDisabled(button(page, "この案で配る"));
  await expect.poll(() => m.read).toContain(`/goals/${ROOT}/revision?target=120`);
  expect(m.sent).toEqual([]);
  await box(page, "なぜ変えるか（版に残る）").fill("受注が増えた");
  m.answer = () => {
    const [last] = REVISION.versions;
    m.revision = {
      ...REVISION,
      version: 3,
      goal: { ...REVISION.goal, version: 3, target_value: 120 },
      target: 120,
      versions: [{ ...last!, version: 3, target_value: 120, reason: "受注が増えた" }, ...REVISION.versions],
    };
    return null;
  };
  await button(page, "改訂する").click();
  await expect(toast(page, "第 3 版として残しました")).toBeVisible();
  await expect
    .poll(() => m.sent)
    .toEqual([
      { op: `POST /goals/${ROOT}/revisions`, body: { version: 2, target_value: 120, reason: "受注が増えた" } },
    ]);
  await expect(button(page, "この案で配る")).toBeEnabled();
  await tab(page, "版の履歴 3").click();
  const rows = page.getByRole("table", { name: "版の履歴" }).locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("100 件 → 120 件（受注が増えた）");
  await expect(h1(page)).toHaveText("目標を改訂する");
  await expectKept(left(page));
});

test("K2053-UI-025 逆算の案で配る・自分のAI に案を頼む：1 回ずつ届き、作っている間は押せない。PC がつながっていなければ頼めないが、案で配る事はできる", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, PATHS.edit);
  await button(page, "この案で配る").click();
  await expect(toast(page, "逆算の案で配りました")).toBeVisible();
  m.answer = () => {
    m.revision = { ...REVISION, cascade_note: { state: "pending", body: null } };
    return null;
  };
  await button(page, "案を変えてもらう").click();
  await expectDisabled(button(page, "案を作っています"));
  await expect
    .poll(() => m.sent)
    .toEqual([
      { op: `POST /goals/${ROOT}/cascade`, body: { version: 2 } },
      { op: "POST /goal-notes", body: { kind: "goal_cascade", goal_id: ROOT } },
    ]);
  m.revision = { ...REVISION, cascade_note: { state: "ready", body: { text: "営業に寄せます" } } };
  await expect(page.getByText("高本のAIの案：営業に寄せます")).toBeVisible(WAIT);
  m.revision = { ...REVISION, pc: false };
  await page.reload();
  await expect(page.getByText("AI は止まっています")).toBeVisible(WAIT);
  await expectDisabled(button(page, "案を変えてもらう"));
  await expect(button(page, "この案で配る")).toBeEnabled();
});

test("K2053-UI-026 タスクの行き先：自主にするはすぐ・付け替えるは目標を選ぶまで送らない・やめるは消すと確かめてから届く", async ({
  page,
}) => {
  const m = await mockGoals(page);
  await openAt(page, PATHS.edit);
  await tab(page, "無くす・終える").click();
  const t = "EG-201 見積書を送る";
  await button(page, `${t} を自主にする`).click();
  await expect(toast(page, "自主のタスクにしました")).toBeVisible();
  await button(page, `${t} を付け替える`).click();
  const d = dialog(page, "目標を選ぶ");
  await button(d, "決める").click();
  await expect(d.getByText("目標を 1 つ選んでください")).toBeVisible();
  await d.getByRole("radio", { name: REVISION.targets[0]!.label }).check();
  await button(d, "決める").click();
  await expect(d).toHaveCount(0);
  await button(page, `${t} をやめる`).click();
  await expect(confirm(page)).toContainText("30 日のあいだは");
  await expect.poll(() => m.sent).toHaveLength(2);
  await button(confirm(page), "やめる（消す）").click();
  await expect(confirm(page)).toHaveCount(0);
  const op = `POST /goals/${ROOT}/links`;
  await expect
    .poll(() => m.sent)
    .toEqual([
      { op, body: { items: [{ ticket_id: OPEN_TICKET, to: "self" }] } },
      { op, body: { items: [{ ticket_id: OPEN_TICKET, to: "retarget", goal_id: OWN }] } },
      { op, body: { items: [{ ticket_id: OPEN_TICKET, to: "stop" }] } },
    ]);
});

test("K2053-UI-027 目標を終える：行き先の決まっていない件数と、下の目標も閉じる事を確かめてから版つきで届く。終えた目標は改訂の欄が無い。振り分けの案はまとめて決められる", async ({
  page,
}) => {
  const items = [{ ticket_id: OPEN_TICKET, to: "self" as const, goal_id: null }];
  const m = await mockGoals(page, {
    revision: { ...REVISION, settle_note: { state: "ready", body: { text: "1 件は自主にします", items } } },
  });
  await openAt(page, PATHS.edit);
  await tab(page, "無くす・終える").click();
  await expect(page.getByText("行き先のないもの 1 件")).toBeVisible(WAIT);
  await button(page, "高本のAIの振り分け案でまとめて決める").click();
  await expect(confirm(page)).toContainText("付け替え 0 件・自主 1 件・やめる 0 件です。");
  await button(confirm(page), "まとめて決める").click();
  await expect(toast(page, "まとめて決めました")).toBeVisible();
  await button(page, "終了する").click();
  await expect(confirm(page)).toContainText("行き先を決めていないタスク 1 件");
  m.answer = () => {
    m.revision = { ...REVISION, can_edit: false, ended_at: TODAY, tickets: [], cascade: [], rows: [REVISION.goal] };
    return null;
  };
  await button(confirm(page), "終了する").click();
  await expect(toast(page, "目標を終えました")).toBeVisible();
  await expect
    .poll(() => m.sent)
    .toEqual([
      { op: `POST /goals/${ROOT}/links`, body: { items: [{ ticket_id: OPEN_TICKET, to: "self" }] } },
      { op: `POST /goals/${ROOT}/end`, body: { version: 2 } },
    ]);
  await expect(button(page, "終了する")).toHaveCount(0);
  await tab(page, /^改訂/).click();
  await expect(page.getByText("この目標は終えています。数は直せません。")).toBeVisible();
  await page.getByRole("link", { name: "目標に戻る" }).click();
  await expectArrived(page, (u) => u.pathname === PATHS.goals && u.searchParams.get("goal") === ROOT);
});
