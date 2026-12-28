// K-2053 目標・配分・改訂の画面の、決まりの関数だけを見る単体の試験（ブラウザなし・口を呼ばない）。行 ID（K2053-UT-020〜）は 11_tickets/K-2053.md の表と 1 対 1。
//   見本は tests/k/k2053-goals-sample.ts（画面の試験と同じ物）
import { describe, expect, it } from "vitest";
import { goalChoicesOf, namedGoals } from "@/features/F4/ticket-list/use-goal-choices";
import { allocRows, allocationView } from "@/features/V2/goal-allocation/alloc-view";
import type { AllocOn } from "@/features/V2/goal-allocation/views";
import { CHANGED, editView, reviseBody, settleItems } from "@/features/V2/goal-edit/edit-view";
import type { EditOn } from "@/features/V2/goal-edit/views";
import {
  isAllocation,
  isBoard,
  isRevision,
  isTrend,
  type GoalBoard,
  type GoalRevision,
} from "@/features/V2/goals/answer";
import { flowOf, ganttOf, planNodes, spentOf, trendOf } from "@/features/V2/goals/board-parts";
import { boardView, canAnswer, canHand, landingOf, type BoardAsk, type BoardOn } from "@/features/V2/goals/board-view";
import {
  NO_PARENT,
  checkForm,
  createBody,
  formOf,
  newForm,
  ownerChoices,
  parentChoices,
  readNumber,
  showChoices,
  updateBody,
} from "@/features/V2/goals/goal-form";
import { elapsed, goalNodes, goalState, keepUp, numText, termText } from "@/features/V2/goals/goal-shape";
import {
  ALLOCATION,
  AI,
  BOARD,
  COMPANY,
  K_ACCT,
  K_ADMIN,
  K_DEV,
  K_SALES,
  LOOSE,
  LOOSE_FIXED,
  MEMBER_BOARD,
  MINE,
  NO_BOARD,
  OPEN_TICKET,
  DONE_TICKET,
  OWN,
  REVISION,
  ROOT,
  ROOT_SCOPE,
  TEAM,
  TODAY,
  TREND,
  goalRow,
  mineRow,
  ownRow,
  receiver,
  rootRow,
  teamRow,
} from "../tests/k/k2053-goals-sample";
import { SALES } from "../tests/k/shell-answer";

const none = (): void => undefined;
const ON: BoardOn = {
  add: none,
  menu: none,
  select: none,
  pick: none,
  tab: none,
  entry: none,
  answer: none,
  link: none,
  readLanding: none,
};
const ask = (o: Partial<BoardAsk> = {}): BoardAsk => ({
  tab: "tree",
  selected: null,
  pick: null,
  trend: null,
  built: () => true,
  busy: false,
  ...o,
});
const view = (b: GoalBoard, o: Partial<BoardAsk> = {}) => boardView(b, ask(o), ON)!;
const labels = (xs: readonly { label: string }[] | undefined): string[] => (xs ?? []).map((x) => x.label);

describe("K-2053 目標の行と字", () => {
  it("K2053-UT-020 数と期の字：単位・桁の区切り・無い数・月の頭から終わりまで・半端な期・年またぎ・片方だけ・過ぎた割合", () => {
    expect(numText(1200000, "円")).toBe("1,200,000 円");
    expect(numText(95, "%")).toBe("95%");
    expect(numText(1.25, null, 1)).toBe("1.3");
    expect(numText(null, "件")).toBe("—");
    expect(termText("2026-10-01", "2026-12-31", TODAY)).toBe("10〜12月");
    expect(termText("2026-09-01", "2026-09-30", TODAY)).toBe("9月");
    expect(termText("2026-07-05", "2026-09-30", TODAY)).toBe("7/5〜9/30");
    expect(termText("2026-10-01", "2027-03-31", TODAY)).toBe("2026 年 10月〜2027 年 3月");
    expect(termText("2025-01-01", "2025-01-31", TODAY)).toBe("2025 年 1月");
    expect(termText("2026-10-01", null, TODAY)).toBe("10/1〜");
    expect(termText(null, null, TODAY)).toBe("");
    expect(elapsed({ period_start: "2026-12-20", period_end: "2026-12-29" }, TODAY)).toBe(1);
    expect(elapsed({ period_start: "2027-01-01", period_end: "2027-01-31" }, TODAY)).toBe(0);
    expect(elapsed(ownRow, TODAY)).toBeNull();
  });
  it("K2053-UT-021 状態の札：合意待ち・断られた・達成・遅れ・順調・未達。目標値か実績が無ければ出さない。いまの値を見る目標は目標値そのものと比べる", () => {
    const of = (o: Parameters<typeof goalRow>[0], kids = [] as Parameters<typeof goalState>[2]) =>
      goalState(goalRow(o), TODAY, kids);
    expect(goalState(mineRow, TODAY)?.label).toBe("合意待ち");
    expect(of({ agreement: "declined" })?.label).toBe("断られた");
    expect(goalState(teamRow, TODAY)?.label).toBe("達成");
    expect(of({ pct: 60 })).toEqual({ label: "遅れ", tone: "danger", num: "danger", color_key: "red" });
    expect(of({ pct: 90 })).toEqual({ label: "遅れ", tone: "danger", num: "warning", color_key: "red" });
    expect(of({ pct: 98 })?.label).toBe("順調");
    expect(of({ pct: 60, period_end: "2026-12-28" })?.label).toBe("未達");
    expect(of({ pct: 60, period_start: "2026-12-01", period_end: "2027-02-28" })?.label).toBe("順調");
    expect(of({ pct: 60, period_start: "2026-12-01", period_end: "2027-02-28", entry_mode: "latest" })?.label).toBe(
      "遅れ",
    );
    expect(of({ target_value: null, pct: null })).toBeNull();
    expect(goalState(ownRow, TODAY)).toBeNull();
  });
  it("K2053-UT-022 木の行：親子・段の名前（自主目標・月の内訳）・持ち主を付けた題・未配分・直せない行の印。絞り込みは当たった行の先祖を残す", () => {
    const month = { ...mineRow, id: "m", parent_id: MINE, title: "10月", period_end: "2026-10-31", agreement: null };
    const nodes = goalNodes(
      [...BOARD.rows, month, { ...teamRow, id: "x", parent_id: "見えない", can_edit: false }],
      TODAY,
    );
    expect(nodes.map((n) => [n.parentId, n.layer, n.title])).toEqual([
      [null, "会社", "受注（10〜12月）"],
      [ROOT, "グループ", "営業：受注"],
      [TEAM, "個人", "新規のお客様"],
      [null, "自主目標", "提案の書き方を学ぶ"],
      [MINE, "10月", "10月"],
      [null, "グループ", "営業：受注"],
    ]);
    expect(nodes[0]).toMatchObject({ unallocated: "40 件", target: "100 件", actual: "60 件", pct: 60, due: "12/31" });
    expect(nodes[1]).not.toHaveProperty("unallocated");
    expect(nodes[3]).not.toHaveProperty("target");
    expect(nodes.map((n) => n.fixed ?? false)).toEqual([false, false, false, false, false, true]);
    expect(keepUp(nodes, new Set([MINE])).map((n) => n.id)).toEqual([ROOT, TEAM, MINE]);
  });
});

describe("K-2053 目標の小窓の値", () => {
  it("K2053-UT-023 欄の字 ⇄ 口の体：全角と桁の区切りを読む・数でない字と逆の期と題なしは送らない・直す時は数と期を送らず、つなぎ先は変えた時だけ", () => {
    expect(["１，２００", " 1,200.5 ", "", "-3", "十", "1.2.3"].map(readNumber)).toEqual([
      1200,
      1200.5,
      null,
      -3,
      undefined,
      undefined,
    ]);
    const f = { ...newForm(BOARD, TEAM), title: " 訪問 ", target: "２０" };
    expect(checkForm(f)).toEqual({});
    expect(Object.keys(checkForm({ ...f, title: " ", target: "-1", to: "2026-09-30" }))).toEqual([
      "title",
      "target",
      "to",
    ]);
    expect(Object.keys(checkForm({ ...f, roll: "convert", factor: "0" }))).toEqual(["factor"]);
    expect(checkForm({ ...f, roll: "convert", factor: "1,200,000" })).toEqual({});
    expect(createBody(f)).toEqual({
      owner_kind: "scope",
      owner_scope_id: SALES,
      parent_id: TEAM,
      title: "訪問",
      target_value: 20,
      unit: "件",
      period_start: "2026-10-01",
      period_end: "2026-12-31",
      actual_from: "manual",
      entry_mode: "add",
      rollup_kind: "sum",
      note: "",
    });
    const own = { ...newForm(BOARD, null), title: "本を読む", owner: "ai", fill: "tickets" as const };
    expect(createBody(own)).toEqual({
      owner_kind: "ai",
      title: "本を読む",
      target_value: null,
      actual_from: "tickets",
      entry_mode: "add",
    });
    const same = updateBody(formOf(mineRow), mineRow);
    expect(same).toMatchObject({ version: 1, title: "新規のお客様", rollup_kind: "sum" });
    for (const k of ["parent_id", "target_value", "unit", "period_start", "period_end"])
      expect(same).not.toHaveProperty(k);
    expect(updateBody({ ...formOf(mineRow), parent: NO_PARENT }, mineRow)).toMatchObject({ parent_id: null });
    expect(updateBody({ ...formOf(mineRow), parent: ROOT }, mineRow)).toMatchObject({ parent_id: ROOT });
  });
  it("K2053-UT-024 選ぶ物：持ち主は直せるグループと自分と自分のAI・上の目標は直せて自分の下でない物・見せる相手は層の決まりより広い物を出さない・始めの値は親から引く", () => {
    expect(labels(ownerChoices(BOARD))).toEqual([COMPANY, "営業", "自分", AI]);
    expect(labels(ownerChoices(MEMBER_BOARD))).toEqual(["自分", AI]);
    expect(labels(parentChoices(BOARD.rows, TODAY, TEAM))).toEqual([
      "つながない",
      "受注（10〜12月）",
      "提案の書き方を学ぶ",
    ]);
    expect(parentChoices(MEMBER_BOARD.rows, TODAY).map((c) => c.value)).toEqual([NO_PARENT, MINE, OWN]);
    expect(showChoices("group").map((c) => c.value)).toEqual(["", "top", "owner", "managers", "group"]);
    expect(showChoices("top").map((c) => c.value)).toEqual(["", "top"]);
    expect(newForm(NO_BOARD, null).owner).toBe(`scope:${ROOT_SCOPE}`);
    expect(newForm(BOARD, null)).toMatchObject({ owner: "me", parent: NO_PARENT, unit: "" });
    expect(newForm(BOARD, MINE)).toMatchObject({ owner: "me", parent: MINE, unit: "件", from: "2026-10-01" });
    expect(goalChoicesOf(namedGoals(BOARD)).map((c) => c.label)).toEqual([
      "受注（10〜12月）",
      "営業：受注",
      "新規のお客様",
      "提案の書き方を学ぶ",
      "自主目標にする",
    ]);
  });
});

describe("K-2053 目標の画面の値", () => {
  it("K2053-UT-025 役ごとの出し方：0 本は空の画面・まとめる人は主の操作が「配分する」で見方が 5 つ・担当者は木だけと「自主目標を足す」・閲覧のみは押す物なし", () => {
    expect(boardView(NO_BOARD, ask(), ON)).toBeNull();
    const lead = view(BOARD);
    expect(lead.primary).toEqual({ label: "配分する", href: `/goals/${ROOT}/allocation` });
    expect(labels(lead.secondary)).toEqual(["目標を足す", "グループを足す", "改訂する"]);
    expect(lead.more).toBeDefined();
    expect(lead.tree.selectedId).toBe(MINE);
    expect(lead.tree.layers).toEqual(["会社", "グループ", "個人", "自主目標"]);
    expect(lead.tree.groups).toEqual(["営業"]);
    expect(lead.unallocatedAlert).toContain("受注 40 件が誰にも配られていません");
    expect(view(BOARD, { selected: TEAM }).primary?.href).toBe(`/goals/${TEAM}/allocation`);
    expect(labels(view(BOARD, { built: () => false }).secondary)).not.toContain("グループを足す");

    const member = view(MEMBER_BOARD);
    expect(member.primary?.label).toBe("自主目標を足す");
    expect(member.more).toBeUndefined();
    expect(member.notice).toBeDefined();
    expect(member.tree.details[TEAM]?.acts).toBeUndefined();
    expect(member.tree.details[TEAM]?.locked).toBeDefined();

    const viewer = view({ ...MEMBER_BOARD, role: "viewer", rows: MEMBER_BOARD.rows.slice(0, 1) });
    expect([viewer.primary, viewer.secondary, viewer.ai, viewer.stoppedRepairHref]).toEqual([
      undefined,
      [],
      undefined,
      undefined,
    ]);
  });
  it("K2053-UT-026 行の操作：待っている本人だけ受ける・断る／手で入れる目標だけ実績を入れる／終えた目標は配れない。つながらない物は理由つきで、直せない物は見るだけ", () => {
    const d = view(BOARD).tree.details;
    expect(labels(d[MINE]?.acts)).toEqual(["受ける", "断る", "実績を入れる", "配る", "改訂する"]);
    expect(labels(d[ROOT]?.acts)).toEqual(["実績を入れる", "配る", "改訂する"]);
    expect(canAnswer({ ...mineRow, mine: false })).toBe(false);
    expect(canAnswer({ ...teamRow, agreement: "waiting", can_edit: false })).toBe(false);
    expect(canHand({ ...rootRow, ended_at: TODAY })).toBe(false);
    expect(canHand({ ...mineRow, mine: false })).toBe(false);
    const tickets = view({ ...BOARD, rows: [{ ...rootRow, actual_from: "tickets" }] });
    expect(labels(tickets.tree.details[ROOT]?.acts)).toEqual(["配る", "改訂する"]);
    expect(d[MINE]?.todos?.map((t) => [t.done, t.href])).toEqual([
      [false, `/tickets/${OPEN_TICKET}`],
      [true, `/tickets/${DONE_TICKET}`],
    ]);
    const { loose } = view(BOARD).more!;
    expect(loose.numbers.map((n) => [n.goal, n.rest])).toEqual([["受注（10〜12月）", "40 件"]]);
    expect(loose.tasks.map((t) => [t.key, t.why, t.owner, t.fixed ?? false])).toEqual([
      [LOOSE, "足したときに目標を決めなかった", "高本 聖斗", false],
      [LOOSE_FIXED, "つないでいた目標が終わった", "担当なし", true],
    ]);
  });
  it("K2053-UT-027 着地の読み：まだ・作っている・読めた・失敗の字と押す物。PC がつながっていなければ押す物を出さず、直す画面へ", () => {
    const at = (landing: GoalBoard["landing"], pc = true) => landingOf({ ai_name: AI, landing, pc }, false, none);
    expect(labels(at(null).acts)).toEqual(["着地を読んでもらう"]);
    expect(at({ state: "pending", body: null }).acts).toEqual([{ label: "読んでいます", busy: true }]);
    const ready = at({ state: "ready", body: { text: "あと 39 件です" } });
    expect([ready.text, ...labels(ready.acts)]).toEqual(["あと 39 件です", "もう一度読む"]);
    expect(at({ state: "failed", body: null }).text).toContain("読めませんでした");
    expect(at(null, false).acts).toEqual([]);
    expect(view({ ...BOARD, pc: false }).stoppedRepairHref).toBe("/setup/bridge");
  });
  it("K2053-UT-028 配分と実績の図：列は木の深さ・未配分は点線の箱・上につながない目標は同じ層の列。月の内訳は箱にしない", () => {
    const month = { ...mineRow, id: "m", parent_id: MINE };
    const { layers, cells } = flowOf({ ...BOARD, rows: [...BOARD.rows, month] });
    expect(layers).toEqual(["会社", "グループ", "個人"]);
    expect(cells.map((c) => [c.id, c.col, c.span, c.ghost ?? false, c.root ?? false])).toEqual([
      [ROOT, 0, 2, false, false],
      [TEAM, 1, 1, false, false],
      [MINE, 2, 1, false, false],
      [`rest:${ROOT}`, 1, 1, true, false],
      [OWN, 2, 1, false, true],
    ]);
    expect(cells[0]?.allocated).toBe("配った 60 件 ／ 100 件（未配分 40 件）");
    expect(cells[3]?.target).toBe("40 件");
  });
  it("K2053-UT-029 グラフ・タイムライン・投資と成果：無い物は作らずに訳を出す。途中の月に合否を付けない・期限を過ぎたタスクは遅れ・予算を超えたら赤", () => {
    const g = trendOf(rootRow, TREND);
    expect(g.trend).toMatchObject({ target: 100, actual: [0, 30, 60], landing: 61, months: ["10月", "11月", "12月"] });
    expect(g.bars?.bars.map((b) => [b.label, b.text, b.tone])).toEqual([
      ["10月", "20 件 ／ 20 件", "success"],
      ["11月", "25 件 ／ 33 件", "danger"],
      ["12月（途中）", "15 件 ／ 47 件", undefined],
    ]);
    expect(g.reading).toBe("このままの着地は 61 件 で、目標値まで 39 件 足りません。");
    expect(trendOf(rootRow, { ...TREND, points: [] }).trend).toBeNull();
    expect(trendOf({ ...rootRow, actual_value: null }, TREND).reading).toContain("まだ実績がありません");

    const nodes = [...goalNodes(BOARD.rows, TODAY), ...planNodes(BOARD)];
    const gantt = ganttOf(BOARD, nodes)!;
    expect(gantt.rows.map((r) => [r.id, r.parentId, r.late ?? false, r.done ?? false])).toEqual([
      [ROOT, undefined, false, false],
      [TEAM, ROOT, false, false],
      [MINE, TEAM, false, false],
      [OPEN_TICKET, MINE, true, false],
      [DONE_TICKET, MINE, false, true],
    ]);
    expect(ganttOf({ ...BOARD, rows: [ownRow], tickets: [] }, goalNodes([ownRow], TODAY))).toBeNull();

    const row = { verdict_label: null, verdict_tone: null };
    const spent = spentOf([
      { id: "a", title: "展示会", budget: 50000, cost: 60000, minutes: 90, outcome: "名刺 12 枚", ...row },
      { id: "b", title: "広告", budget: null, cost: null, minutes: null, outcome: null, ...row },
    ]);
    expect(spent.stats.map((s) => s.value)).toEqual(["60,000 円", "1.5 時間", "1 件"]);
    expect(spent.stats[0]).toMatchObject({
      note: "予算 50,000 円 に対して 120%",
      meter: { value: 120, tone: "danger" },
    });
    expect(spentOf([]).stats.map((s) => s.value)).toEqual(["—", "—", "0 件"]);
  });
  it("K2053-UT-030 答えの形の確かめ：見本は通り、鍵が欠けた答え・配列・空は通さない", () => {
    expect([isBoard(BOARD), isTrend(TREND), isAllocation(ALLOCATION), isRevision(REVISION)]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    for (const bad of [null, [], {}, { ...BOARD, rows: null }]) expect(isBoard(bad)).toBe(false);
    expect(isAllocation({ ...ALLOCATION, goal: null })).toBe(false);
    expect(isRevision({ ...REVISION, cascade: {} })).toBe(false);
    expect(isTrend({ points: [], months: [] })).toBe(false);
  });
});

describe("K-2053 配分と改訂の値", () => {
  const on = {} as unknown as AllocOn;
  const alloc = (o: Partial<typeof ALLOCATION> = {}) => allocationView({ ...ALLOCATION, ...o }, { on, busy: false });
  const waiting = receiver({ key: K_ADMIN, name: "総務", child_goal_id: "c", value: 20, agreement: "waiting" });
  const declined = receiver({ key: K_ACCT, name: "経理", child_goal_id: "d", value: 10, agreement: "declined" });

  it("K2053-UT-031 配分：配った合計と未配分・状態の札・未配分の区画に合意待ちと断られた分も出す・配り切って待ちがあれば「合意待ち」・自分と自分のAI だけなら「確定」", () => {
    const a = alloc({ receivers: [...ALLOCATION.receivers, waiting, declined] });
    expect(a.goal).toBe(`${COMPANY} › 受注 100 件`);
    expect(a.primary).toBe("配る");
    expect(a.rows.map((r) => [r.who, r.amount, r.status.label])).toEqual([
      ["営業", "60", "成立"],
      ["開発", "", "まだ配っていない"],
      ["総務", "20", "合意待ち"],
      ["経理", "10", "断られた"],
    ]);
    expect(a.totals.map((t) => [t.label, t.value])).toEqual([
      ["配った", "60 件 ／ 100 件"],
      ["未配分", "40 件"],
      ["積み上がり", "60 件"],
    ]);
    expect(a.unassigned.map((u) => u.amount)).toEqual(["40 件", "20 件", "10 件"]);
    const full = alloc({ goal: { ...rootRow, unallocated: 0, allocated: 100 }, receivers: [waiting] });
    expect([full.totals[1]?.label, full.totals[1]?.value]).toEqual(["合意待ち", "1 件"]);
    expect(alloc({ goal: { ...rootRow, unallocated: 0 } }).unassigned).toEqual([]);
    const ai = receiver({ key: "ai", owner_kind: "ai", child_goal_id: "e", value: 5, agreement: "agreed" });
    const solo = alloc({ receivers: [ai] });
    expect([solo.solo, solo.primary, solo.rows[0]?.status.label]).toEqual([true, "この配分で確定する", "確定"]);
  });
  it("K2053-UT-032 配る時に送る行：変えた行と断られた行だけ・全角も読む・空は終える・数でない字と負の数はだれの分かを返して送らない", () => {
    const a = { ...ALLOCATION, receivers: [...ALLOCATION.receivers, declined] };
    expect(allocRows(a, {})).toEqual({ ok: true, rows: [{ key: K_ACCT, value: 10 }] });
    expect(allocRows(ALLOCATION, { [K_SALES]: "60" })).toEqual({ ok: true, rows: [] });
    expect(allocRows(ALLOCATION, { [K_DEV]: "４０", [K_SALES]: "" })).toEqual({
      ok: true,
      rows: [
        { key: K_SALES, value: null },
        { key: K_DEV, value: 40 },
      ],
    });
    expect(allocRows(ALLOCATION, { [K_SALES]: "たくさん" })).toEqual({ ok: false, who: "営業" });
    expect(allocRows(ALLOCATION, { [K_DEV]: "-1" })).toEqual({ ok: false, who: "開発" });
  });
  it("K2053-UT-033 改訂：逆算の案は今の数の時だけ配れる・紐づく物の行き先・版の履歴は前の版との違いとタスクへの反映・終えた目標と見るだけの人の字", () => {
    const edit = (o: Partial<GoalRevision> = {}) =>
      editView({ ...REVISION, ...o }, { today: TODAY, on: {} as unknown as EditOn, busy: false });
    const now = edit();
    expect(now.canApply).toBe(true);
    expect(now.cascade.map((c) => c.changes[0])).toEqual([`${COMPANY} › 受注 100 件`, "営業 › 受注 60 件 → 100 件"]);
    const tried = edit({ target: 120 });
    expect(tried.canApply).toBe(false);
    expect(tried.cascade[0]?.changes[0]).toBe(`${COMPANY} › 受注 100 件 → 120 件`);
    expect(now.impactTasks.map((t) => t.mark)).toEqual([CHANGED]);
    expect(now.end.orphans).toBe(1);
    expect(now.linked.map((l) => [l.kind, l.title, l.moves.length, l.dest])).toEqual([
      ["タスク", "EG-201 見積書を送る", 3, "担当の人が決める"],
      ["グループ", "受注 60 件", 0, "終了と同時に閉じる"],
    ]);
    expect(edit({ targets: [] }).linked[0]?.moves).toEqual(["self", "stop"]);
    expect(now.history.map((h) => [h.version, h.at, h.what, h.tasks])).toEqual([
      ["第 2 版", "2026/12/10", "80 件 → 100 件（問い合わせが増えた）", "1 件に印 · 2 件は見直し済み"],
      ["第 1 版", "2026/10/1", "初版 80 件", "—"],
    ]);
    expect(edit({ ended_at: TODAY, can_edit: false }).reviseNote).toContain("終えています");
    expect(edit({ can_edit: false }).reviseNote).toContain("見るだけです");
    expect(edit({ cascade: [] }).cascadeNote).toContain("下に配った目標が無い");
  });
  it("K2053-UT-034 振り分けの案と改訂の体：もう終えたチケットと選べない目標への付け替えは落とす・変えた欄だけ送る・同じなら送らない", () => {
    const items = [
      { ticket_id: OPEN_TICKET, to: "self" as const, goal_id: null },
      { ticket_id: DONE_TICKET, to: "stop" as const, goal_id: null },
      { ticket_id: OPEN_TICKET, to: "retarget" as const, goal_id: ROOT },
      { ticket_id: OPEN_TICKET, to: "retarget" as const, goal_id: OWN },
    ];
    const settled = { ...REVISION, settle_note: { state: "ready" as const, body: { text: "案", items } } };
    expect(settleItems(settled)).toEqual([
      { ticket_id: OPEN_TICKET, to: "self" },
      { ticket_id: OPEN_TICKET, to: "retarget", goal_id: OWN },
    ]);
    expect(settleItems(REVISION)).toEqual([]);
    const term = { from: "2026-10-01", to: "2026-12-31" };
    const draft = { amount: "100", unit: "件", reason: "", term };
    expect(reviseBody(REVISION, draft)).toMatchObject({ ok: false });
    expect(reviseBody(REVISION, { ...draft, amount: "百" })).toMatchObject({ ok: false });
    expect(reviseBody(REVISION, { ...draft, term: { ...term, to: "2026-09-01" } })).toMatchObject({ ok: false });
    expect(reviseBody(REVISION, { ...draft, amount: "１２０", reason: " 前倒し " })).toEqual({
      ok: true,
      body: { version: 2, target_value: 120, reason: "前倒し" },
    });
    expect(reviseBody(REVISION, { ...draft, amount: "", term: { from: null, to: null } })).toEqual({
      ok: true,
      body: { version: 2, target_value: null, period_start: null, period_end: null },
    });
  });
});
