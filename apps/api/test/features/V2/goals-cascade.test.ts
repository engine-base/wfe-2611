// K-2053「逆算の案」の計算の単体の試験（apps/api/src/features/V2/goals/cascade.ts・DB なし）。行 ID（K2053-UT-010〜014）は 11_tickets/K-2053.md の行の表と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import { cascadeOf, splitBy, subtreeOf, type CascadeRow } from "../../../src/features/V2/goals/cascade.js";

const row = (
  id: string,
  parent_id: string | null,
  target_value: number | null,
  o: Partial<CascadeRow> = {},
): CascadeRow => ({
  id,
  parent_id,
  owner_kind: "member",
  owner_scope_id: null,
  owner_member_id: id,
  target_value,
  decimals: 0,
  rollup_kind: parent_id === null ? null : "sum",
  rollup_spec: null,
  ended_at: null,
  ...o,
});
const to = (rows: CascadeRow[], target: number | null, w?: Map<string, number>) =>
  Object.fromEntries(cascadeOf(rows, "top", target, w).map((s) => [s.goal_id, s.to]));

describe("K-2053 逆算の案の計算", () => {
  it("K2053-UT-010 端数を丸めても合計はちょうど合う（3 つに 100・小数 1 桁の 0.3・重みの合計が 0 なら全部 0）", () => {
    expect(splitBy(100, [1, 1, 1], 1)).toEqual([34, 33, 33]);
    expect(splitBy(0.3, [1, 1, 1], 0.1)).toEqual([0.1, 0.1, 0.1]);
    expect(splitBy(10, [0, 0], 1)).toEqual([0, 0]);
    for (const total of [1, 7, 99, 151, 1000])
      expect(
        splitBy(total, [3, 5, 11, 2], 1).reduce((a, b) => a + b, 0),
        String(total),
      ).toBe(total);
  });

  it("K2053-UT-011 足してつないだ目標だけを、今の割合のまま下の下まで割り直す。平均・足さない・終えた物・同じ持ち主の月のゴール・目標値の無い物は変えない", () => {
    const rows = [
      row("top", null, 100, { owner_member_id: "me" }),
      row("a", "top", 60),
      row("b", "top", 40),
      row("a1", "a", 60),
      row("avg", "top", 5, { rollup_kind: "avg" }),
      row("none", "top", 5, { rollup_kind: "none" }),
      row("ended", "top", 50, { ended_at: "2026-12-01T00:00:00Z" }),
      row("month", "top", 30, { owner_member_id: "me" }),
      row("blank", "top", null),
    ];
    expect(to(rows, 200)).toEqual({ a: 120, b: 80, a1: 120 });
  });

  it("K2053-UT-012 目標値が変わらない・決まっていない（null）・まだ配っていない（今の合計が 0）なら案は無い", () => {
    const rows = [row("top", null, 100), row("a", "top", 100)];
    expect(to(rows, 100)).toEqual({});
    expect(to(rows, null)).toEqual({});
    expect(to([row("top", null, 100), row("a", "top", 0)], 50)).toEqual({});
    expect(to([row("top", null, 100)], 50)).toEqual({});
  });

  it("K2053-UT-013 変換して足す目標は、掛けた後の合計が足りるように切り上げる。割合の無い変換は変えない", () => {
    const rows = [
      row("top", null, 10),
      row("calls", "top", 100, { rollup_kind: "convert", rollup_spec: { factor: 0.1 } }),
      row("bad", "top", 5, { rollup_kind: "convert" }),
    ];
    expect(to(rows, 11)).toEqual({ calls: 110 });
    const got = to(
      [row("top", null, 10), row("calls", "top", 30, { rollup_kind: "convert", rollup_spec: { factor: 0.3 } })],
      10,
    );
    expect(Number(got["calls"]) * 0.3).toBeGreaterThanOrEqual(10);
  });

  it("K2053-UT-014 AI の案は割合としてだけ使う（合計は上の目標値に合う）。輪になった行でも止まる。根の下だけを取り出す", () => {
    const rows = [row("top", null, 100), row("a", "top", 60), row("b", "top", 40), row("x", null, 9)];
    expect(
      to(
        rows,
        200,
        new Map([
          ["a", 3],
          ["b", 1],
        ]),
      ),
    ).toEqual({ a: 150, b: 50 });
    expect(to([row("top", "a", 10), row("a", "top", 10)], 20)).toEqual({ a: 20, top: 20 });
    expect(subtreeOf(rows, "top").map((r) => r.id)).toEqual(["top", "a", "b"]);
    expect(subtreeOf(rows, "none")).toEqual([]);
  });
});
