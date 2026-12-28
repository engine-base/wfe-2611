// K-2056「カレンダーの帯と週・ガントのまとめ方」の純粋な関数の試験（DB なし）。
//   行 ID（K2056-UN-001〜007）は 11_tickets/K-2056.md の表の行と 1 対 1。
//   見る物：features/F4/ticket-list/ の spans.ts（帯の段と日ごとの件数）・gantt-groups.ts（まとまり）・query.ts（欄の値の確かめ）と、まとめ方の続きの鍵
import { describe, expect, it } from "vitest";
import { buildGanttGroups, type GroupBone } from "../../../src/features/F4/ticket-list/gantt-groups.js";
import { parseListQuery, treeOrderOf } from "../../../src/features/F4/ticket-list/query.js";
import { spanDays, type SpanBone } from "../../../src/features/F4/ticket-list/spans.js";
import { decodeTreeCursor, encodeTreeCursor, pageOf } from "../../../src/features/F4/ticket-list/tree.js";

/** 2027-01-31 は日曜（週の頭） */
const FROM = "2027-01-31";
const span = (n: number, start: string | null, due: string): SpanBone => ({
  id: `s${n}`,
  number: `EG-${100 + n}`,
  start,
  due,
});
const uid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const G1 = uid(901);
const G2 = uid(902);
const bone = (n: number, start: string | null, due: string, group: string | null = null): GroupBone => ({
  id: uid(n),
  start,
  due,
  groupId: group,
  groupName: group === null ? null : group === G1 ? "鈴木" : "田中",
});

describe("帯の段と日ごとの件数（spanDays）", () => {
  it("K2056-UN-001 早く始まる物・長い物・番号の順に 2 段へ置く。段に入らない物は返さないが、件数には掛かる日の全部で数える。前の帯が終わった段には次の帯が入る", () => {
    const got = spanDays(
      [
        span(3, "2027-02-02", "2027-02-03"),
        span(1, "2027-02-01", "2027-02-03"),
        span(2, "2027-02-01", "2027-02-02"),
        span(4, "2027-02-04", "2027-02-04"),
      ],
      FROM,
    );
    expect(new Set(got.ids)).toEqual(new Set(["s1", "s2", "s4"]));
    expect(got.days).toEqual([
      { due_on: "2027-02-01", count: 2 },
      { due_on: "2027-02-02", count: 3 },
      { due_on: "2027-02-03", count: 2 },
      { due_on: "2027-02-04", count: 1 },
    ]);
  });

  it("K2056-UN-002 週ごとに置き直す：1 週目で段に入らなかった長い帯も、2 週目で空けば返る", () => {
    const got = spanDays(
      [span(1, "2027-02-01", "2027-02-06"), span(2, "2027-02-01", "2027-02-06"), span(3, "2027-02-03", "2027-02-09")],
      FROM,
    );
    expect(new Set(got.ids)).toEqual(new Set(["s1", "s2", "s3"]));
    expect(got.days.find((d) => d.due_on === "2027-02-04")?.count).toBe(3);
    expect(got.days.find((d) => d.due_on === "2027-02-08")?.count).toBe(1);
  });

  it("K2056-UN-003 開始日の無い物・開始日が期限より後の物は期限の日だけ。前の月から続く物は最初の日から・後の月へ続く物は 42 日目まで。期間に掛からない物は入らない", () => {
    const got = spanDays(
      [
        span(1, null, "2027-02-10"),
        span(2, "2027-02-20", "2027-02-18"),
        span(3, "2026-12-01", "2027-01-31"),
        span(4, "2027-03-13", "2027-05-01"),
        span(5, "2026-12-01", "2027-01-30"),
        span(6, "2027-03-14", "2027-03-20"),
      ],
      FROM,
    );
    expect(new Set(got.ids)).toEqual(new Set(["s1", "s2", "s3", "s4"]));
    expect(got.days).toEqual([
      { due_on: "2027-01-31", count: 1 },
      { due_on: "2027-02-10", count: 1 },
      { due_on: "2027-02-18", count: 1 },
      { due_on: "2027-03-13", count: 1 },
    ]);
    expect(spanDays([], FROM)).toEqual({ ids: [], days: [] });
  });
});

const BONES: readonly GroupBone[] = [
  bone(1, "2027-02-01", "2027-02-05"),
  bone(2, "2027-02-10", "2027-02-12", G1),
  bone(3, "2027-02-03", "2027-02-20", G2),
  bone(4, null, "2027-02-08", G1),
  bone(5, "2027-02-10", "2027-02-11", G1),
];
describe("まとまり（buildGanttGroups）", () => {
  it("K2056-UN-004 まとまりは中の一番早い開始の順・無い物はいつも最後。中は開始（無ければ期限）→ 期限の早い順。件数と一番早い開始〜一番遅い期限・全部の期間が付き、行にまとまりは入らない", () => {
    const g = buildGanttGroups(BONES);
    expect(g.tree.rows.map((r) => r.id)).toEqual([uid(3), uid(4), uid(5), uid(2), uid(1)]);
    expect(g.tree.total).toBe(5);
    expect(g.groups).toEqual([
      { id: G2, name: "田中", count: 1, start: "2027-02-03", end: "2027-02-20" },
      { id: G1, name: "鈴木", count: 3, start: "2027-02-08", end: "2027-02-12" },
      { id: null, name: null, count: 1, start: "2027-02-01", end: "2027-02-05" },
    ]);
    expect(g.period).toEqual({ from: "2027-02-01", to: "2027-02-20" });
    expect(g.groupOf.get(uid(1))).toBeNull();
    expect(g.spans.get(uid(4))).toEqual({ start: "2027-02-08", end: "2027-02-08" });
    expect(buildGanttGroups([])).toMatchObject({ groups: [], period: null });
  });

  it("K2056-UN-005 続きの鍵：2 行ずつ読んでも全部が 1 回ずつ同じ順で出る。まとめ方の違う鍵・ガントの鍵は読めない", () => {
    const { tree } = buildGanttGroups(BONES);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 5; i += 1) {
      const at = cursor === null ? null : decodeTreeCursor(cursor, "all", "gantt_assignee");
      const { rows, more } = pageOf(tree, at, 2);
      seen.push(...rows.map((r) => r.id));
      if (!more) break;
      cursor = encodeTreeCursor(tree, rows[rows.length - 1]!, "all", "gantt_assignee");
      expect(decodeTreeCursor(cursor, "all", "gantt_milestone")).toBeNull();
      expect(decodeTreeCursor(cursor, "all", "gantt")).toBeNull();
    }
    expect(seen).toEqual(tree.rows.map((r) => r.id));
  });
});

describe("問い合わせの欄（parseListQuery）", () => {
  const read = (raw: Record<string, string>) => parseListQuery({ view: "all", ...raw });
  it("K2056-UN-006 gantt_group は gantt=true のときだけ効く（付けなければ見ない・空は親子）。知らない値は 422 で欄は gantt_group", () => {
    const on = read({ gantt: "true", gantt_group: "milestone" });
    expect(on).toMatchObject({ ok: true, value: { gantt: true, ganttGroup: "milestone" } });
    if (on.ok) expect(treeOrderOf(on.value)).toBe("gantt_milestone");
    expect(read({ gantt_group: "assignee" })).toMatchObject({ ok: true, value: { gantt: false, ganttGroup: null } });
    expect(read({ gantt: "true", gantt_group: "" })).toMatchObject({ ok: true, value: { ganttGroup: null } });
    expect(read({ gantt: "true", gantt_group: "client" })).toMatchObject({
      ok: false,
      code: "VALIDATION_ERROR",
      details: [{ field: "gantt_group" }],
    });
  });

  it("K2056-UN-007 span_days_from：木・ガントより勝ち、days_from と一緒なら days_from の形。続きの鍵とは一緒に使えない。暦に無い日は 422", () => {
    expect(read({ span_days_from: FROM, gantt: "true", tree: "true" })).toMatchObject({
      ok: true,
      value: { spanFrom: FROM, gantt: false, tree: false, ganttGroup: null },
    });
    expect(read({ span_days_from: FROM, days_from: FROM })).toMatchObject({
      ok: true,
      value: { spanFrom: null, byDay: true },
    });
    expect(read({ span_days_from: FROM, cursor: "abc" })).toMatchObject({ ok: false, code: "E-LST-001" });
    for (const name of ["span_from", "span_to", "span_days_from"])
      expect(read({ [name]: "2027-02-30" }), name).toMatchObject({ ok: false, details: [{ field: name }] });
  });
});
