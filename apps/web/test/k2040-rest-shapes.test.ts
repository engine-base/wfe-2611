// K-2040 の下見の行の組み替え（口もブラウザも使わない）：ガントのまとめ方（gantt-group.ts）と、カレンダーの開始日〜期限の帯（calendar-span.ts）。
//   行 ID（K2040-UT-…）は 11_tickets/K-2040.md の表に 1 対 1 で結ぶ
import { describe, expect, it } from "vitest";
import { spanCells, type SpanItem } from "@/features/F7/calendar/calendar-span";
import { buildMonthCells, type CalCell } from "@/features/F7/calendar/month";
import type { GanttRow } from "@/features/F7/gantt/gantt-chart";
import { groupRows } from "@/features/F7/gantt/gantt-group";

const day = (d: number) => new Date(2026, 10, d);
const row = (id: string, owner: string, start: number, end: number, o: Partial<GanttRow> = {}): GanttRow => ({
  id,
  number: id,
  title: id,
  owner,
  stage: "作業中",
  color: "indigo",
  kind: "task",
  start: day(start),
  end: day(end),
  ...o,
});
const byOwner = (r: GanttRow) => (r.owner ? { id: r.owner, name: r.owner } : null);

describe("K-2040 ガントのまとめ方", () => {
  it("K2040-UT-001 担当者ごとに見出し（名前と件数・一番早い開始〜一番遅い期限）と、開始の早い順の行。担当者の無い行は最後の「担当者なし」", () => {
    const rows = groupRows(
      [row("a", "", 1, 2), row("b", "鈴木", 5, 9), row("c", "鈴木", 3, 4, { parentId: "a" }), row("d", "高本", 7, 8)],
      byOwner,
      "担当者なし",
    );
    expect(rows.map((r) => r.title)).toEqual(["鈴木（2）", "c", "b", "高本（1）", "d", "担当者なし（1）", "a"]);
    expect(rows[0]).toMatchObject({ kind: "parent", start: day(3), end: day(9) });
    expect(rows[1]?.parentId).toBe(rows[0]?.id);
  });

  it("K2040-UT-002 旗の行と絞り込みの外の親は並べない・渡した行は書き換えない", () => {
    const input = [
      row("m", "", 1, 1, { kind: "milestone" }),
      row("x", "鈴木", 1, 9, { ctx: true }),
      row("b", "鈴木", 2, 3),
    ];
    const before = structuredClone(input);
    expect(groupRows(input, byOwner, "担当者なし").map((r) => r.title)).toEqual(["鈴木（1）", "b"]);
    expect(input).toEqual(before);
  });
});

const CELLS = buildMonthCells({ year: 2026, month: 11, today: day(2), byDay: {} });
const item = (number: string, due: string, start?: string): SpanItem => ({
  number,
  title: number,
  kindColor: "teal",
  due,
  ...(start ? { start } : {}),
});
const at = (cells: readonly CalCell[], key: string) => cells.find((c) => c.key === key);

describe("K-2040 カレンダーの開始日〜期限", () => {
  it("K2040-UT-003 開始日〜期限が 1 本の帯（3 日ぶん）。通る日は同じ段を空けて場所だけ取り、重なる物は次の段へ", () => {
    const cells = spanCells(CELLS, [item("A", "2026-11-05", "2026-11-03"), item("B", "2026-11-05", "2026-11-04")]);
    expect(at(cells, "2026-11-3")?.items).toMatchObject([{ number: "A", days: 3 }]);
    expect(at(cells, "2026-11-4")?.items).toMatchObject([{ blank: true }, { number: "B", days: 2 }]);
    expect(at(cells, "2026-11-5")?.items.map((i) => i.blank)).toEqual([true, true]);
    expect(at(cells, "2026-11-6")?.items).toEqual([]);
  });

  it("K2040-UT-004 週をまたぐ帯は週の終わりで切れて次の週の頭から続く。開始日が無い・期限より後の物は期限の日だけ", () => {
    const cells = spanCells(CELLS, [
      item("A", "2026-11-09", "2026-11-06"),
      item("B", "2026-11-18"),
      item("C", "2026-11-19", "2026-11-25"),
    ]);
    expect(at(cells, "2026-11-6")?.items).toMatchObject([{ number: "A", days: 2, toAfter: true }]);
    expect(at(cells, "2026-11-8")?.items).toMatchObject([{ number: "A", days: 2, fromBefore: true }]);
    expect(at(cells, "2026-11-18")?.items).toMatchObject([{ number: "B", days: 1 }]);
    expect(at(cells, "2026-11-19")?.items).toMatchObject([{ number: "C", days: 1 }]);
    expect(at(cells, "2026-11-25")?.items).toEqual([]);
  });

  it("K2040-UT-005 1 日 2 段まで。入らない物はその日の「ほか N 件」に数える", () => {
    const cells = spanCells(
      CELLS,
      ["A", "B", "C"].map((n) => item(n, "2026-11-11")),
    );
    expect(at(cells, "2026-11-11")?.items).toHaveLength(2);
    expect(at(cells, "2026-11-11")?.more).toBe(1);
  });
});
