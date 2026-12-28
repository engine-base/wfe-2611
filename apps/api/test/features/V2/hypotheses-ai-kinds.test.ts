// K-2054「自分のAI の答えの読み取り（仮説の案・ふりかえりの読み）」の単体の試験。行 ID は 11_tickets/K-2054.md の表と 1 対 1。
import { describe, expect, it } from "vitest";
import { HYPOTHESIS_AI_KINDS } from "../../../src/features/V2/hypotheses/ai-kinds.js";

const G = "0193c5a0-0000-7000-8000-00000000a001";
const parse = (kind: string, raw: Record<string, unknown>) =>
  HYPOTHESIS_AI_KINDS.find((k) => k.kind === kind)!.parse(raw);
const ITEM = { goal_id: G, title: "一覧を先に見せる" };
const EMPTY = {
  need: null,
  reason: null,
  metric: null,
  unit: null,
  baseline: null,
  target: null,
  judge_on: null,
  measure: null,
};

describe("K-2054 自分のAI の答えの読み取り", () => {
  it("K2054-UT-001 仮説の案：決めた欄だけで組み直す（知らない欄は残さない・書いていない数は null）", () => {
    expect(parse("hypothesis_ideas", { text: " 案です ", items: [{ ...ITEM, status: "worked", budget: 1 }] })).toEqual({
      text: "案です",
      items: [{ ...ITEM, ...EMPTY }],
    });
    const measure = {
      title: "施策",
      budget_yen: 1000,
      starts_on: "2027-01-01",
      ends_on: "2027-01-31",
      steps: ["手順"],
    };
    expect(
      parse("hypothesis_ideas", {
        text: "案",
        items: [{ ...ITEM, baseline: 1.5, measure: { ...measure, cost_yen: 9 } }],
      }),
    ).toEqual({
      text: "案",
      items: [{ ...ITEM, ...EMPTY, baseline: 1.5, measure }],
    });
  });

  it("K2054-UT-002 仮説の案：形が 1 か所でも違えば全部を断る（null）", () => {
    const bad: Record<string, unknown>[] = [
      {},
      { text: "", items: [ITEM] },
      { text: "案", items: [] },
      { text: "案", items: Array.from({ length: 6 }, () => ITEM) },
      { text: "案", items: [{ ...ITEM, goal_id: "x" }] },
      { text: "案", items: [ITEM, { goal_id: G, title: " " }] },
      { text: "案", items: [{ ...ITEM, title: "あ".repeat(201) }] },
      { text: "案", items: [{ ...ITEM, target: "20" }] },
      { text: "案", items: [{ ...ITEM, judge_on: "2027-02-30" }] },
      { text: "案", items: [{ ...ITEM, measure: { title: "施策", budget_yen: -1 } }] },
      { text: "案", items: [{ ...ITEM, measure: { title: "施策", starts_on: "2027-02-01", ends_on: "2027-01-01" } }] },
      { text: "案", items: [{ ...ITEM, measure: { title: "施策", steps: ["1", "2", "3", "4", "5", "6"] } }] },
    ];
    for (const raw of bad) expect(parse("hypothesis_ideas", raw), JSON.stringify(raw).slice(0, 80)).toBeNull();
  });

  it("K2054-UT-003 ふりかえりの読み：まとめ・行・要因を受け、知らない判定や空のまとめは断る", () => {
    const factor = { goal_id: G, title: "返信が増えた", verdict: "worked" };
    expect(
      parse("review_reading", { summary: "届いた", rows: [{ goal_id: G, text: "読み", n: 1 }], factors: [factor] }),
    ).toEqual({
      summary: "届いた",
      rows: [{ goal_id: G, text: "読み" }],
      factors: [{ ...factor, note: null }],
    });
    expect(parse("review_reading", { summary: "届いた", rows: [] })).toEqual({
      summary: "届いた",
      rows: [],
      factors: [],
    });
    expect(parse("review_reading", { summary: "", rows: [] })).toBeNull();
    expect(parse("review_reading", { summary: "届いた" })).toBeNull();
    expect(
      parse("review_reading", { summary: "届いた", rows: [], factors: [{ ...factor, verdict: "maybe" }] }),
    ).toBeNull();
  });

  it("K2054-UT-004 答えを受ける口（K-2053）の一覧に 2 つの種類が入っている（入っていないと、届いた答えが全部断られる）", async () => {
    const { GOAL_AI_KINDS } = await import("../../../src/features/V2/goals/ai-kinds.js");
    const kinds = GOAL_AI_KINDS.map((k: { kind: string }) => k.kind);
    expect(kinds).toEqual(expect.arrayContaining(HYPOTHESIS_AI_KINDS.map((k) => k.kind)));
  });
});
