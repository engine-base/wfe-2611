// K-2069「一覧を状態・担当でまとめる」の純粋な関数の試験（DB なし）。行 ID（K2069-UN-…）は 11_tickets/K-2069.md の表の行と 1 対 1。
//   見る物：features/F4/ticket-list/ の list-groups.ts（まとまりと並び）・query.ts（group_by の値の確かめ）・tree.ts（続きの鍵）
import { describe, expect, it } from "vitest";
import { buildListGroups, type ListGroupBone } from "../../../src/features/F4/ticket-list/list-groups.js";
import { parseListQuery, treeOrderOf } from "../../../src/features/F4/ticket-list/query.js";
import { decodeTreeCursor, encodeTreeCursor, pageOf, type Dir } from "../../../src/features/F4/ticket-list/tree.js";

const uid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const STAGE = { todo: { id: uid(901), name: "未着手", at: 10 }, doing: { id: uid(902), name: "進行中", at: 20 } };
const staged = (n: number, k0: number | null, s: keyof typeof STAGE): ListGroupBone => ({
  id: uid(n),
  k0,
  k1: n,
  groupId: STAGE[s].id,
  groupName: STAGE[s].name,
  groupPosition: STAGE[s].at,
});
const owned = (n: number, k0: number | null, who: { id: string; name: string } | null): ListGroupBone => ({
  id: uid(n),
  k0,
  k1: n,
  groupId: who?.id ?? null,
  groupName: who?.name ?? null,
  groupPosition: null,
});
const A = { id: uid(911), name: "佐野" };
const B = { id: uid(912), name: "高本" };

describe("まとまりと並び（buildListGroups）", () => {
  it("K2069-UN-001 状態：段の並びの順。向きが昇順でも降順でも、まとまりの順は同じで、中だけが選んだ並びになる", () => {
    const bones = [staged(1, 5, "doing"), staged(2, 9, "todo"), staged(3, 1, "todo"), staged(4, null, "todo")];
    const order = (dir: Dir) => buildListGroups(bones, dir).tree.rows.map((r) => r.id);
    expect(order("asc")).toEqual([uid(3), uid(2), uid(4), uid(1)]);
    expect(order("desc")).toEqual([uid(2), uid(3), uid(4), uid(1)]);
    expect(buildListGroups(bones, "asc").groups).toEqual([
      { id: STAGE.todo.id, name: "未着手", count: 3 },
      { id: STAGE.doing.id, name: "進行中", count: 1 },
    ]);
  });

  it("K2069-UN-002 担当：名前の順で、担当者なしはどちらの向きでも最後（id も name も null）。0 件は空", () => {
    const bones = [owned(1, 1, null), owned(2, 2, B), owned(3, 3, A)];
    for (const dir of ["asc", "desc"] as const) {
      const got = buildListGroups(bones, dir);
      expect(got.groups.map((g) => [g.id, g.name, g.count])).toEqual([
        [A.id, "佐野", 1],
        [B.id, "高本", 1],
        [null, null, 1],
      ]);
      expect(got.groupOf.get(uid(1))).toBeNull();
    }
    expect(buildListGroups([], "asc")).toMatchObject({ groups: [], tree: { rows: [], total: 0 } });
  });

  it("K2069-UN-003 続きの鍵：1 行ずつ読んでも全部が 1 回ずつ同じ順。間にまとまりが 1 つ増えても、読んだ行は 2 回出ず、残りは抜けない", () => {
    const bones = [owned(1, 1, B), owned(2, 2, B), owned(3, 3, B), owned(4, 4, null)];
    const { tree } = buildListGroups(bones, "asc");
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i += 1) {
      const { rows, more } = pageOf(tree, cursor ? decodeTreeCursor(cursor, "all", "assignee:due_on") : null, 1);
      seen.push(...rows.map((r) => r.id));
      if (!more) break;
      cursor = encodeTreeCursor(tree, rows[rows.length - 1]!, "all", "assignee:due_on");
    }
    expect(seen).toEqual([uid(1), uid(2), uid(3), uid(4)]);
    const at = encodeTreeCursor(tree, tree.rows[1]!, "all", "assignee:due_on");
    const later = buildListGroups([owned(5, 0, A), ...bones], "asc").tree;
    const rest = pageOf(later, decodeTreeCursor(at, "all", "assignee:due_on"), 50).rows.map((r) => r.id);
    expect(rest).toEqual([uid(3), uid(4)]);
    const fewer = buildListGroups(bones.slice(2), "asc").tree;
    expect(pageOf(fewer, decodeTreeCursor(at, "all", "assignee:due_on"), 50).rows.map((r) => r.id)).toEqual([
      uid(3),
      uid(4),
    ]);
  });

  it("K2069-UN-004 まとめ方・並び・view の違う鍵は読めない（null）", () => {
    const { tree } = buildListGroups([owned(1, 1, A), owned(2, 2, A)], "asc");
    const key = encodeTreeCursor(tree, tree.rows[0]!, "all", "assignee:due_on");
    expect(decodeTreeCursor(key, "all", "assignee:due_on")).not.toBeNull();
    expect(decodeTreeCursor(key, "mine", "assignee:due_on")).toBeNull();
    for (const order of ["stage:due_on", "assignee:start_on", "due_on", "gantt_assignee"] as const)
      expect(decodeTreeCursor(key, "all", order), order).toBeNull();
  });
});

describe("問い合わせの欄（parseListQuery）", () => {
  const read = (raw: Record<string, string>) => parseListQuery({ view: "all", ...raw });
  it("K2069-UN-005 group_by は stage か assignee。空は付けないのと同じ・知らない値は 422。ガントと日ごとの読みでは見ない・tree と一緒ならこちらが勝つ", () => {
    const on = read({ group_by: "stage", tree: "true", sort: "start_on" });
    expect(on).toMatchObject({ ok: true, value: { groupBy: "stage", tree: true } });
    if (on.ok) expect(treeOrderOf(on.value)).toBe("stage:start_on");
    expect(read({ group_by: "" })).toMatchObject({ ok: true, value: { groupBy: null, tree: false } });
    expect(read({ group_by: "stage", gantt: "true" })).toMatchObject({ ok: true, value: { groupBy: null } });
    expect(read({ group_by: "stage", days_from: "2027-01-31" })).toMatchObject({ ok: true, value: { groupBy: null } });
    expect(read({ group_by: "client" })).toMatchObject({
      ok: false,
      code: "VALIDATION_ERROR",
      details: [{ field: "group_by" }],
    });
  });
});
