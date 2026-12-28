// K-2054「仮説と施策・自分の目標・ふりかえり」の単体の試験：口の答え → 下見と同じ部品の値。行 ID は 11_tickets/K-2054.md の表と 1 対 1。
//   React を描かない決まりの関数だけを見る（目標の行は K-2053 の GoalRow の形）
import { describe, expect, it } from "vitest";
import type { GoalRow } from "@/features/V2/goals/goal-shape";
import type { TreeNode } from "@/features/V2/goals/tree";
import { isHypBoard, type HypBoard, type HypItem, type MeasureItem } from "@/features/V2/hypotheses/answer";
import {
  boardViewOf,
  countsOf,
  ganttOf,
  hypothesisOf,
  measureId,
  nodesOf,
  withItem,
} from "@/features/V2/hypotheses/hyp-shape";
import { amount, minutesText, numberIn, spanText, sumOf } from "@/features/V2/hypotheses/words";
import { dealsOf, progressViewOf, type MyProgress } from "@/features/V2/my-progress/progress-shape";
import { narrowed } from "@/features/V2/my-progress/narrowed";
import {
  diffText,
  periodsOf,
  shareItems,
  shareOf,
  type ReviewA,
  type ReviewPeriod,
} from "@/features/V2/review/review-shape";

const TODAY = "2026-12-15";
const SATO = { id: "m-sato", name: "佐藤 花子", ai: false };
const goal = (id: string, title: string, o: Partial<GoalRow> = {}): GoalRow => ({
  id,
  parent_id: null,
  depth: 0,
  owner_kind: "scope",
  owner_scope_id: "s1",
  owner_member_id: null,
  owner_name: "営業",
  layer: "グループ",
  title,
  why: null,
  unit: "件",
  decimals: 0,
  target_value: 10,
  actual_value: null,
  pct: null,
  period_start: "2026-12-01",
  period_end: "2026-12-31",
  ended_at: null,
  version: 1,
  revised_at: null,
  rollup_kind: null,
  rollup_spec: null,
  actual_from: "manual",
  allocated: null,
  unallocated: null,
  agreement: null,
  mine: false,
  can_edit: true,
  ...o,
});
const measure = (o: Partial<MeasureItem> = {}): MeasureItem => ({
  id: "ms1",
  title: "1 枚目を替える",
  owner: SATO,
  budget_yen: null,
  cost_yen: null,
  starts_on: null,
  ends_on: null,
  draft_steps: [],
  version: 1,
  minutes: null,
  tickets: [],
  ...o,
});
const hyp = (id: string, o: Partial<HypItem> = {}): HypItem => ({
  id,
  goal_id: "g1",
  need: null,
  title: `仮説 ${id}`,
  reason: null,
  status: "candidate",
  source: "person",
  created_by: SATO,
  created_at: "2026-12-10T03:00:00.000Z",
  owner: SATO,
  mine: true,
  can_edit: true,
  version: 1,
  metric: null,
  unit: null,
  baseline: null,
  target: null,
  judge_on: null,
  judged_at: null,
  adopted_at: null,
  learned: null,
  results: [],
  measures: [],
  ...o,
});
const board = (items: HypItem[], goals: GoalRow[] = [goal("g1", "受注")]): HypBoard => ({
  today: TODAY,
  goals,
  items,
  people: [SATO],
  ideas: [],
});

describe("K-2054 仮説と施策の値", () => {
  it("K2054-UT-011 値の無い仮説：仮の数を作らず「決めていない」「記録なし」と出す。効き目は null", () => {
    const h = hypothesisOf(hyp("h1", { measures: [measure()] }), new Map());
    expect(h).toMatchObject({
      now: "決めていない",
      target: "決めていない",
      budget: "決めていない",
      cost: "記録なし",
      effect: null,
      confidence: "",
      due: "",
      judged: false,
    });
    expect(h).not.toHaveProperty("measured");
    expect(h).not.toHaveProperty("time");
  });

  it("K2054-UT-012 判定した仮説：口が数えた効き目と測った数・かけたお金の足し合わせをそのまま出す", () => {
    const h = hypothesisOf(
      hyp("h1", {
        status: "worked",
        metric: "返信率",
        unit: "%",
        baseline: 10,
        target: 20,
        judged_at: "2026-12-14T16:00:00.000Z",
        results: [
          {
            id: "v1",
            value: 18,
            verdict: "worked",
            effect: 80,
            confidence: "high",
            sample_size: 1200,
            note: "効いた",
            at: "2026-12-14T16:00:00.000Z",
            by: SATO,
          },
        ],
        measures: [
          measure({ budget_yen: 50_000, cost_yen: 41_200, minutes: 90 }),
          measure({ id: "ms2", budget_yen: 10_000 }),
        ],
      }),
      new Map([["g1", goal("g1", "受注")]]),
    );
    expect(h).toMatchObject({
      now: "10%",
      target: "20%",
      measured: "18%",
      effect: 80,
      confidence: "高",
      budget: "60,000 円",
      cost: "41,200 円",
      time: "1 時間 30 分",
      due: "12/15",
      goal: "受注",
      judged: true,
    });
    expect(h.log).toEqual([
      { key: "v1", title: "効いた · 18%", note: "12/15 佐藤 花子 · 1,200 件で確かめた · 効いた", status: "worked" },
    ]);
  });

  it("K2054-UT-013 木：目標 → 課題 → 仮説 → 施策 → チケット。同じ字の課題は 1 行にまとまり、仮説の無い目標は出ない・上の目標は出る", () => {
    const ticket = {
      id: "t1",
      number: "EG-1",
      title: "作る",
      done: true,
      due_on: null,
      start_on: null,
      stage: "完了",
      color_key: "green",
      owner: SATO,
    };
    const goals = [goal("g0", "会社の受注"), goal("g1", "受注", { parent_id: "g0" }), goal("g2", "関係ない目標")];
    const nodes = nodesOf(
      board(
        [
          hyp("h1", { need: "返信が遅い", measures: [measure({ tickets: [ticket] })] }),
          hyp("h2", { need: "返信が遅い" }),
        ],
        goals,
      ),
    );
    expect(nodes.map((n) => [n.id, n.parentId])).toEqual([
      ["g0", null],
      ["g1", "g0"],
      ["need:g1:返信が遅い", "g1"],
      ["h1", "need:g1:返信が遅い"],
      [measureId("ms1"), "h1"],
      ["ticket:t1", measureId("ms1")],
      ["h2", "need:g1:返信が遅い"],
    ]);
    expect(nodes.find((n) => n.id === measureId("ms1"))?.count).toBe("1/1");
  });

  it("K2054-UT-014 最初に選ぶ行：渡した id → 決めていない候補 → 最初の仮説。「やめた」の数は在る時だけ", () => {
    const b = board([hyp("h1", { status: "running" }), hyp("h2")]);
    expect(boardViewOf(b).selectedId).toBe("h2");
    expect(boardViewOf(b, "h1").selectedId).toBe("h1");
    expect(boardViewOf(b, "nai").selectedId).toBe("h2");
    expect(countsOf(b.items).map((c) => [c.status, c.count])).toEqual([
      ["candidate", 1],
      ["running", 1],
      ["worked", 0],
      ["failed", 0],
      ["unknown", 0],
    ]);
    expect(countsOf([hyp("h3", { status: "dropped" })]).at(-1)).toEqual({ status: "dropped", count: 1 });
  });

  it("K2054-UT-015 タイムライン：期間の無い行は出さず、判定の日は旗で出す。1 行も無ければ訳を出す", () => {
    const g = ganttOf(
      board([
        hyp("h1", { judge_on: "2026-12-31", measures: [measure({ starts_on: "2026-12-05", ends_on: "2026-12-20" })] }),
        hyp("h2"),
      ]),
      "h1",
    );
    expect(g.rows.map((r) => [r.id, r.kind])).toEqual([
      ["g1", "parent"],
      ["h1", "parent"],
      [measureId("ms1"), "task"],
      ["check:h1", "milestone"],
    ]);
    expect(g.selectedId).toBe("h1");
    const none = ganttOf(board([hyp("h2")], [goal("g1", "受注", { period_start: null, period_end: null })]), "h2");
    expect(none.rows).toEqual([]);
    expect(none.selectedId).toBe("");
    expect(none.note).toContain("まだありません");
  });

  it("K2054-UT-016 書いた口の答え 1 件を一覧に戻す：在れば差し替え・無ければ末に足す。元の一覧は変えない。形の違う答えは受けない", () => {
    const b = board([hyp("h1"), hyp("h2")]);
    expect(withItem(b, hyp("h1", { version: 2 })).items.map((h) => [h.id, h.version])).toEqual([
      ["h1", 2],
      ["h2", 1],
    ]);
    expect(withItem(b, hyp("h3")).items.map((h) => h.id)).toEqual(["h1", "h2", "h3"]);
    expect(b.items.map((h) => h.version)).toEqual([1, 1]);
    expect(isHypBoard(b)).toBe(true);
    expect(isHypBoard({ ...b, items: [{ id: "h1" }] })).toBe(false);
    expect(isHypBoard(null)).toBe(false);
  });

  it("K2054-UT-017 字の決まり：全角と桁の区切りの数を受け、数でない字は受けない。日・時間・合計は無い時に作らない", () => {
    expect(["１２，３００", " -1.5 ", "", "12円", "1e3"].map(numberIn)).toEqual([
      12300,
      -1.5,
      null,
      undefined,
      undefined,
    ]);
    expect([amount(1234.5, "万円"), amount(20, "%"), amount(3, null)]).toEqual(["1,234.5 万円", "20%", "3"]);
    expect([minutesText(0), minutesText(45), minutesText(120)]).toEqual(["0 分", "45 分", "2 時間"]);
    expect([
      spanText("2026-12-01", "2026-12-31"),
      spanText("2026-12-01", null),
      spanText(null, "2026-12-31"),
      spanText(null, null),
    ]).toEqual(["12/1〜12/31", "12/1 から", "12/31 まで", null]);
    expect([sumOf([null, null]), sumOf([1, null, 2]), sumOf([])]).toEqual([null, 3, null]);
  });
});

describe("K-2054 自分の目標の値", () => {
  const mine = goal("g1", "受注", {
    owner_kind: "member",
    owner_member_id: "me",
    owner_scope_id: null,
    owner_name: "田中",
    mine: true,
    target_value: 10,
    actual_value: 4,
    pct: 40,
  });
  const p: MyProgress = {
    today: TODAY,
    view: "own",
    goals: [mine],
    tickets: [
      { id: "t1", number: "EG-1", title: "送る", goal_id: "g1", stage: "進行中", done: false, due_on: TODAY },
      { id: "t2", number: null, title: "見えない目標の分", goal_id: "gx", stage: null, done: false, due_on: TODAY },
    ],
    shared: [],
  };

  it("K2054-UT-021 自分の数：目標ごとの実績と目標値・達成率と、今日までのチケットの数。見えない目標のチケットは出さない。AI への配分が無い目標に札を出さない", () => {
    const v = progressViewOf(p, { built: () => true });
    expect(v.summary.map((s) => [s.label, s.value])).toEqual([
      ["受注", "4 件 ／ 10 件"],
      ["今日までのチケット", "1 件"],
    ]);
    expect(v.nodes.map((n) => n.id)).toEqual(["g1", "ticket:t1"]);
    expect(v.selectedId).toBe("g1");
    expect(v.aiShares).toEqual({});
    const bare = progressViewOf(
      { ...p, goals: [{ ...mine, actual_value: null, pct: null }], tickets: [] },
      { built: () => true },
    );
    expect(bare.summary[0]?.note).toContain("実績はまだありません");
    expect(bare.summary[1]?.note).toBe("期限が今日までのチケットはありません");
  });

  it("K2054-UT-022 自分のAI への配分：下に自分のAI の目標が在る時だけ出し、配り直す画面が無ければリンクを出さない", () => {
    const ai = goal("g2", "下書きを作る", {
      parent_id: "g1",
      owner_kind: "ai",
      owner_member_id: "me",
      owner_scope_id: null,
      owner_name: "田中のAI",
      target_value: 5,
    });
    const of = (built: boolean) => progressViewOf({ ...p, goals: [mine, ai] }, { built: () => built }).aiShares["g1"];
    expect(of(true)).toMatchObject({
      href: "/goals/g1/allocation",
      rows: [{ id: "g2", name: "田中のAI", target: "5 件", actual: "—" }],
    });
    expect(of(false)).not.toHaveProperty("href");
  });

  it("K2054-UT-023 絞り込み：「自分だけ」と探す言葉は、合う行とその上の目標だけを残す", () => {
    const node = (id: string, parentId: string | null, title: string, own = false): TreeNode => ({
      id,
      parentId,
      kind: "goal",
      layer: "層",
      title,
      owner: { id: "o", name: "営業" },
      ...(own ? { mine: true } : {}),
    });
    const nodes = [node("a", null, "会社"), node("b", "a", "自分の分", true), node("c", "a", "ほかの人")];
    expect(narrowed(nodes, "all", "")).toBe(nodes);
    expect(narrowed(nodes, "mine", "").map((n) => n.id)).toEqual(["a", "b"]);
    expect(narrowed(nodes, "all", " ほか ").map((n) => n.id)).toEqual(["a", "c"]);
    expect(narrowed(nodes, "mine", "ほか")).toEqual([]);
  });

  it("K2054-UT-024 渡された案件：段階も日付も無ければ「—」", () => {
    expect(
      dealsOf({ ...p, view: "shared", shared: [{ id: "r1", title: "案件", stage: null, occurred_on: null }] }),
    ).toEqual([{ id: "r1", deal: "案件", stage: "—", next: "—" }]);
  });
});

describe("K-2054 ふりかえりの値", () => {
  const g1 = goal("g1", "受注", { unit: "万円", period_start: "2026-11-01", period_end: "2026-11-30" });
  const g2 = goal("g2", "面談", { period_start: "2026-11-01", period_end: "2026-11-30" });
  const period = (o: Partial<ReviewPeriod> = {}): ReviewPeriod => ({
    key: "monthly",
    label: "月次",
    form: "period",
    from: "2026-11-01",
    to: "2026-11-30",
    rows: [
      { goal_id: "g1", parent_id: null, judged: true, actual: 341, target: 400, diff: -59, pct: 85, met: false },
      { goal_id: "g2", parent_id: null, judged: true, actual: null, target: 10, diff: null, pct: null, met: null },
    ],
    factors: [],
    carry: [],
    tally: { met: 0, missed: 1, unrecorded: 1 },
    reading: null,
    ...o,
  });
  const review = (p: ReviewPeriod): ReviewA => ({
    today: TODAY,
    periods: [p],
    goals: [g1, g2],
    lead: true,
    shares: null,
  });
  const o = { aiName: "佐藤のAI", aiStopped: false, built: () => true };

  it("K2054-UT-031 期間：差は符号と単位つき。記録の無い目標は「記録なし」と出し、未達の札を付けない", () => {
    const [p] = periodsOf(review(period()), o);
    expect(p!.title).toBe("11月のふりかえり");
    expect(p!.nodes.map((n) => n.status?.label)).toEqual(["未達 −59 万円", "記録なし"]);
    expect(p!.rows["g1"]?.diff).toEqual({ target: "400 万円", actual: "341 万円", diff: "−59 万円", tone: "danger" });
    expect(p!.rows["g2"]).not.toHaveProperty("diff");
    expect(p!.tally.map((t) => [t.label, t.value])).toEqual([
      ["達成", 0],
      ["未達", 1],
      ["記録なし", 1],
    ]);
    expect([diffText(26, g1), diffText(0, g2), diffText(null, g1)]).toEqual(["+26 万円", "±0 件", "—"]);
  });

  it("K2054-UT-032 自分のAI の読み：頼む前・書いている間・書けなかった時・書いた後で、文と押す物が替わる。止まっている間は頼む物を出さない", () => {
    const of = (reading: ReviewPeriod["reading"], aiStopped = false) =>
      periodsOf(review(period({ reading })), { ...o, aiStopped })[0]!;
    const note = { body: null, failed_reason: null, done_at: null };
    expect(of(null)).toMatchObject({ ask: "佐藤のAIに読みを書いてもらう" });
    expect(of(null, true)).not.toHaveProperty("ask");
    expect(of({ ...note, state: "pending" })).toMatchObject({ asking: true });
    expect(of({ ...note, state: "failed", failed_reason: "PC が止まりました" }).writtenBy).toContain(
      "PC が止まりました",
    );
    const ready = of({
      ...note,
      state: "ready",
      done_at: "2026-12-14T16:00:00.000Z",
      body: {
        summary: "1 本足りません",
        rows: [{ goal_id: "g1", text: "返信が遅れた" }],
        factors: [{ goal_id: "g1", title: "人手", verdict: "failed", note: null }],
      },
    });
    expect(ready).toMatchObject({ writtenBy: "佐藤のAIが書きました · 12/15", summary: "1 本足りません" });
    expect(ready.rows["g1"]).toMatchObject({
      reading: { title: "なぜ届かなかったか（佐藤のAIの読み）", text: "返信が遅れた" },
      factors: [{ title: "人手", verdict: "効かなかった" }],
    });
  });

  it("K2054-UT-033 繰り越し：上乗せの式・残り・見通しの字。年をまたぐ月の名前も合う", () => {
    const carry = {
      goal_id: "g1",
      prev_target: 400,
      prev_actual: 341,
      short: 59,
      target: 400,
      carried: 459,
      actual: 200,
      next_target: 400,
      next_carried: 659,
      pct: 44,
      outlook: "hard" as const,
    };
    const [p] = periodsOf(
      review(
        period({
          key: "carry",
          label: "繰り越し",
          form: "carry",
          from: "2026-12-01",
          to: "2026-12-31",
          rows: [],
          carry: [carry],
          tally: { ok: 0, hard: 1, miss: 0 },
        }),
      ),
      o,
    );
    expect(p!.carryHeads).toEqual({ prev: "11月", next: "12月（上乗せ後）", rest: "1月（残り）" });
    expect(p!.carryTable?.rows[0]).toMatchObject({
      prev: "341 万円（目標 400 万円）",
      short: "59 万円",
      next: "400 万円 + 59 万円 = 459 万円 → 実績 200 万円（12/15 時点）",
      rest: "400 万円 + 259 万円 = 659 万円",
      outlook: "厳しい",
    });
  });

  it("K2054-UT-034 見せる相手：管理者の列は変えられず、送る並びにも入らない", () => {
    const s = shareOf({
      version: 3,
      items: [{ key: "monthly", label: "月次", manager: true, member: false, viewer: false }],
    });
    expect(s.rows[0]?.cells.map((c) => [c.on, c.locked])).toEqual([
      [true, true],
      [true, false],
      [false, false],
      [false, false],
    ]);
    expect(shareItems({ monthly: [true, true, true, false] })).toEqual([
      { key: "monthly", manager: true, member: true, viewer: false },
    ]);
  });
});
