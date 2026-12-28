// K-1958「概要の残りの量・分類ごと」の値を読む関数の単体の試験。行 ID は 11_tickets/K-1958.md の表。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { behindText, classCountsOf, hoursText, remainingLineOf } from "../features/F7/overview/amounts-data";

const BASE = {
  milestone: { id: "m", name: "締め", due_on: "2026-11-11" },
  start_on: "2026-11-01",
  today: "2026-11-06",
  total_minutes: 600,
  points: [
    { day: "2026-11-01", minutes: 600 },
    { day: "2026-11-06", minutes: 150 },
  ],
  behind_minutes: -150,
};

describe("K-1958 残りの量・分類ごと", () => {
  it("K1958-UT-001 時間の字：240 分 → 4h・90 分 → 1.5h。差は 遅れ・早い・予定どおり（3 分未満の差も予定どおり）", () => {
    expect([hoursText(240), hoursText(90)]).toEqual(["4h", "1.5h"]);
    expect([behindText(240), behindText(-90), behindText(0), behindText(2)]).toEqual([
      "予定より 4h 遅れ",
      "予定より 1.5h 早い",
      "予定どおり",
      "予定どおり",
    ]);
  });
  it("K1958-UT-002 折れ線の値：位置は 0〜1・期日を過ぎていれば右の端は今日で、予定の線は期日で 0 に着く", () => {
    expect(remainingLineOf(BASE)).toMatchObject({
      actual: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.75 },
      ],
      planEnd: 1,
      from: "11/1",
      to: "11/11",
      top: "10h",
      left: "2.5h",
      behind: "予定より 2.5h 早い",
      late: false,
    });
    const over = remainingLineOf({ ...BASE, today: "2026-11-21" });
    expect([over?.planEnd, over?.to]).toEqual([0.5, "11/21"]);
  });
  it("K1958-UT-003 形の外（null・無い・合計 0・点が無い・日でない）は null（画面で落とさない）", () => {
    for (const v of [
      null,
      undefined,
      {},
      { ...BASE, total_minutes: 0 },
      { ...BASE, points: [] },
      { ...BASE, today: "x" },
    ])
      expect(remainingLineOf(v)).toBeNull();
    for (const v of [null, {}, { field: { id: "f", name: "分類" }, options: [] }])
      expect(classCountsOf(v, "s")).toBeNull();
  });
});
