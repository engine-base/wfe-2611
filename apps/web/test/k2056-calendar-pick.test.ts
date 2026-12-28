// K-2056「カレンダーの帯と週・ガントのまとめ方」の画面の段の単体の試験（ブラウザなし）。
//   行 ID（K2056-UN-010〜018）は 11_tickets/K-2056.md の表の行と 1 対 1（UN-001〜007 は API の段）。
//   口（lib/api/call）だけを差し替え、選び（calendar-pick.ts）・帯（calendar-span.ts）・読み（calendar-read.ts）・まとめ方（gantt-group.ts・gantt-read.ts）は本物
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  asked: [] as Record<string, unknown>[],
  answers: [] as Record<string, unknown>[],
}));
vi.mock("@/components/k", async () => await import("@/components/k/error-of"));
vi.mock("@/lib/api/call", () => ({
  call: async (_op: string, a: { query: Record<string, unknown> }) => {
    st.asked.push(a.query);
    return st.answers.shift() ?? { ok: true, status: 200, data: [], meta: { days: [] } };
  },
}));

import { visibleOf } from "@/features/F4/ticket-list/list-tree";
import {
  formatPick,
  parsePick,
  pickLabel,
  rangeOf,
  stepPick,
  unitPick,
  type CalPick,
} from "@/features/F7/calendar/calendar-pick";
import {
  WEEK_CALLS,
  dayKey,
  monthKey,
  readDay,
  readDays,
  readWeek,
  weekKey,
} from "@/features/F7/calendar/calendar-read";
import { coversDay, spanCells, type SpanItem } from "@/features/F7/calendar/calendar-span";
import { buildMonthCells, buildWeekCells } from "@/features/F7/calendar/month";
import type { GanttRow } from "@/features/F7/gantt/gantt-chart";
import { groupLinks, groupedRows, parseGroup } from "@/features/F7/gantt/gantt-group";
import { pageOf, readFor, withPlaced, type GanttItem, type Grouped } from "@/features/F7/gantt/gantt-read";

const TODAY = "2026-11-02";
const pick = (o: Partial<CalPick> = {}): CalPick => ({ by: "due", unit: "month", at: null, ...o });
const Q = { scopeId: "s1", year: 2026, month: 11, band: { done: "false" }, q: "" };
const bar = (n: number, start: string | null, due: string): SpanItem => ({
  number: `EG-${n}`,
  title: `題 ${n}`,
  kindColor: "teal",
  start,
  due,
});

beforeEach(() => {
  st.asked = [];
  st.answers = [];
});

describe("選びと URL", () => {
  it("K2056-UN-010 URL の欄：既定（期限・月・今日の月）は書かない。書いた字を読むと同じ選びに戻る。知らない値・暦に無い日・形の外の日は既定に落とす", () => {
    expect(formatPick(pick())).toEqual({});
    const chosen = pick({ by: "span", unit: "week", at: "2026-12-06" });
    expect(formatPick(chosen)).toEqual({ cal_by: "span", cal_unit: "week", cal_at: "2026-12-06" });
    expect(parsePick(formatPick(chosen))).toEqual(chosen);
    for (const at of ["2026-02-30", "2026-1-1", "0001-01-01", "x"])
      expect(parsePick({ cal_by: "x", cal_unit: "year", cal_at: at }), at).toEqual(pick());
    expect([parseGroup({ gantt_by: "assignee" }), parseGroup({ gantt_by: "client" }), parseGroup({})]).toEqual([
      "assignee",
      null,
      null,
    ]);
  });

  it("K2056-UN-011 送る：月は 1 か月・週は 7 日ずつ（日曜はじまり）。今日の月・週へ戻ったら日を持たない。月から週は、今日の月なら今日の週・ほかの月なら 1 日の週", () => {
    expect(rangeOf(pick(), TODAY)).toEqual({ from: "2026-11-01", to: "2026-12-05" });
    expect(rangeOf(pick({ unit: "week" }), TODAY)).toEqual({ from: "2026-11-01", to: "2026-11-07" });
    expect(stepPick(pick(), 1, TODAY).at).toBe("2026-12-01");
    expect(stepPick(pick({ at: "2026-12-01" }), -1, TODAY).at).toBeNull();
    expect(stepPick(pick({ unit: "week" }), -1, TODAY).at).toBe("2026-10-25");
    expect(stepPick(pick({ unit: "week", at: "2026-10-25" }), 1, TODAY).at).toBeNull();
    expect(unitPick(pick(), "week", TODAY)).toEqual(pick({ unit: "week" }));
    expect(rangeOf(unitPick(pick({ at: "2027-01-01" }), "week", TODAY), TODAY).from).toBe("2026-12-27");
    expect(unitPick(pick({ unit: "week", at: "2027-01-31" }), "month", TODAY).at).toBe("2027-01-31");
  });

  it("K2056-UN-012 道具の題：月は「2026年 11月」・週は「2026年 11/1 〜 11/7」。年をまたぐ週は終わりの年も書く", () => {
    expect(pickLabel(pick(), TODAY)).toBe("2026年 11月");
    expect(pickLabel(pick({ unit: "week" }), TODAY)).toBe("2026年 11/1 〜 11/7");
    expect(pickLabel(pick({ unit: "week", at: "2026-12-30" }), TODAY)).toBe("2026年 12/27 〜 2027年 1/2");
  });
});

describe("帯と週の格子", () => {
  it("K2056-UN-013 月の帯：「ほか N 件」は口の件数から、その日の段に出ている数を引く（届いていない行も数える）", () => {
    const cells = spanCells(
      buildMonthCells({ year: 2026, month: 11, today: new Date(2026, 10, 2), byDay: {} }),
      [bar(1, "2026-11-02", "2026-11-04"), bar(2, "2026-11-03", "2026-11-03")],
      2,
      { "2026-11-02": 1, "2026-11-03": 5, "2026-11-04": 2 },
    );
    const more = (key: string) => cells.find((c) => c.key === key)?.more;
    expect([more("2026-11-2"), more("2026-11-3"), more("2026-11-4"), more("2026-11-5")]).toEqual([0, 3, 1, 0]);
  });

  it("K2056-UN-014 週：7 日・全部の段を出し「ほか N 件」は無い。前の週・次の週へ続く帯は切れ目の印。スマホで並べる日（coversDay）は掛かる日の全部", () => {
    const items = [1, 2, 3, 4].map((n) => bar(n, "2026-10-30", "2026-11-10"));
    const cells = spanCells(
      buildWeekCells("2026-11-01", TODAY, () => []),
      items,
      items.length,
    );
    expect(cells).toHaveLength(7);
    expect(cells[0]!.items.map((i) => [i.number, i.days, i.fromBefore, i.toAfter])).toEqual(
      items.map((i) => [i.number, 7, true, true]),
    );
    expect(cells.every((c) => c.more === 0 && c.inMonth)).toBe(true);
    expect(cells.find((c) => c.today)?.key).toBe("2026-11-2");
    const days = (i: SpanItem) =>
      ["2026-11-01", "2026-11-02", "2026-11-03"].filter((d) => coversDay(i, d)).map((d) => d.slice(-1));
    expect(days(bar(1, "2026-11-02", "2026-11-03"))).toEqual(["2", "3"]);
    expect(days(bar(1, null, "2026-11-02"))).toEqual(["2"]);
    expect(days(bar(1, "2026-11-09", "2026-11-03"))).toEqual(["3"]);
  });
});

describe("カレンダーの読み", () => {
  const span = { ...Q, basis: "span" as const };
  const page = (id: string, next: string | null) => ({
    ok: true,
    status: 200,
    data: [{ id, number: id }],
    meta: { next_cursor: next },
  });

  it("K2056-UN-015 帯の月は span_days_from、日の小窓は span_from・span_to（どちらも fields=start_on・帯の欄つき）。期限の読みの問い合わせと鍵は今までのまま・並べる日付が違えば鍵も違う", async () => {
    await readDays(span, "2026-11-01", "2026-12-05");
    await readDay(span, "2026-11-05", null);
    await readDays(Q, "2026-11-01", "2026-12-05");
    expect(st.asked[0]).toMatchObject({
      span_days_from: "2026-11-01",
      fields: "start_on",
      scope_id: "s1",
      done: "false",
    });
    expect(st.asked[0]).not.toHaveProperty("due_from");
    expect(st.asked[1]).toMatchObject({ span_from: "2026-11-05", span_to: "2026-11-05", fields: "start_on" });
    expect(st.asked[2]).toMatchObject({ days_from: "2026-11-01", due_from: "2026-11-01", due_to: "2026-12-05" });
    expect(st.asked[2]).not.toHaveProperty("fields");
    expect(monthKey({ ...Q, basis: "due" })).toEqual(monthKey(Q));
    expect(monthKey(span)).not.toEqual(monthKey(Q));
    expect(dayKey(span, "2026-11-05")).not.toEqual(dayKey(Q, "2026-11-05"));
    expect(weekKey(span, "2026-11-01")).not.toEqual(weekKey(Q, "2026-11-01"));
  });

  it("K2056-UN-016 週は終わりまで 100 件ずつ続けて読む。多すぎれば決めた回数で止めて続きの鍵を残す。途中で失敗したら半分だけを答えにしない", async () => {
    const week = { from: "2026-11-01", to: "2026-11-07" };
    st.answers = [page("a", "c1"), page("b", null)];
    expect(await readWeek(Q, week, null)).toMatchObject({ rows: [{ id: "a" }, { id: "b" }], next: null });
    expect(st.asked.map((q) => [q["limit"], q["cursor"], q["due_from"], q["due_to"]])).toEqual([
      [100, undefined, "2026-11-01", "2026-11-07"],
      [100, "c1", "2026-11-01", "2026-11-07"],
    ]);
    st.asked = [];
    st.answers = Array.from({ length: WEEK_CALLS + 1 }, (_, i) => page(`r${i}`, `n${i}`));
    const cut = await readWeek(Q, week, null);
    expect(st.asked).toHaveLength(WEEK_CALLS);
    expect(cut.next).toBe(`n${WEEK_CALLS - 1}`);
    st.answers = [page("a", "c1"), { ok: false, status: 500, kind: "server", code: "INTERNAL" }];
    await expect(readWeek(Q, week, null)).rejects.toThrow();
  });
});

const G = "33333333-0000-4000-8000-000000000001";
const item = (id: string, group: string | null): GanttItem => ({
  id,
  tree: { depth: 0, parent_id: null, child_count: 0, context: false },
  span: { start: "2026-11-02", end: "2026-11-05" },
  group_id: group,
});
const gbar = (id: string): GanttRow => ({
  id,
  number: id,
  title: id,
  owner: "",
  stage: "",
  color: "gray",
  kind: "task",
  start: new Date(2026, 10, 2),
});
const GROUPED: Grouped = {
  by: "assignee",
  heads: [
    { id: G, name: "鈴木", count: 12, start: "2026-11-01", end: "2026-12-20" },
    { id: "33333333-0000-4000-8000-000000000002", name: "田中", count: 3, start: "2026-11-09", end: "2026-11-10" },
    { id: null, name: null, count: 1, start: "2026-11-02", end: "2026-11-05" },
  ],
};
describe("ガントのまとめ方", () => {
  it("K2056-UN-017 見出しは口の件数と範囲（届いていない分も）・動かせない・番号なし。届いた行の無いまとまりは出さず、担当者なしは最後。見出しを閉じると中の行は見えない数になる", () => {
    const items = [item("a", G), item("b", G), item("c", null)];
    const rows = groupedRows(
      items,
      items.map((r) => gbar(r.id)),
      GROUPED,
    );
    expect(rows.map((r) => [r.title, r.kind])).toEqual([
      ["鈴木（12）", "parent"],
      ["a", "task"],
      ["b", "task"],
      ["担当者なし（1）", "parent"],
      ["c", "task"],
    ]);
    expect(rows[0]).toMatchObject({ locked: true, start: new Date(2026, 10, 1), end: new Date(2026, 11, 20) });
    expect(rows[0]).not.toHaveProperty("number");
    expect(rows[1]?.parentId).toBe(rows[0]?.id);
    const links = groupLinks(items, "assignee");
    expect(links).toHaveLength(5);
    expect(visibleOf(links, new Set([rows[0]!.id]))).toHaveLength(3);
    const mile = groupedRows([item("c", null)], [gbar("c")], { ...GROUPED, by: "milestone" });
    expect(mile[0]?.title).toBe("マイルストーンなし（1）");
  });

  it("K2056-UN-018 読み：gantt_group を毎回付け、答えの groups を持つ。まとめ方を付けたのに groups が無い答えは読めない扱い。まとめている間、日を入れた行は手元で足さない", async () => {
    const list = vi.fn(async (_q: Readonly<Record<string, string | number>>) =>
      pageOf(
        [item("a", G)],
        { groups: GROUPED.heads, period: { from: "2026-11-01", to: "2026-12-20" }, next_cursor: null },
        "assignee",
      ),
    );
    const got = await readFor(list, { view: "all", gantt_group: "assignee" }, 0, new AbortController().signal);
    expect(list.mock.calls[0]?.[0]).toMatchObject({ gantt: "true", gantt_group: "assignee" });
    expect(got.grouped).toEqual(GROUPED);
    expect(withPlaced(got, { id: "z", due_on: null }, { due: "2026-11-06" })).toBe(got);
    const meta = { period: { from: "2026-11-01", to: "2026-12-20" } };
    expect(() => pageOf([item("a", G)], meta, "assignee")).toThrow();
    expect(pageOf([item("a", G)], meta)).not.toHaveProperty("grouped");
  });
});
