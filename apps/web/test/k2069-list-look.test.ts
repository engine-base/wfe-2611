// K-2069 の純な関数の単体の試験（ブラウザ不要）：行のまとまり・グループの既定の読み・今週の日曜・最後の成果物。
//   行 ID（K2069-UN-…）は 11_tickets/K-2069.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { groupRows, rowGroupsOf } from "../features/F4/ticket-list/list-row-groups";
import { parseLook, sameLook } from "../features/F4/ticket-list/use-group-default";
import type { ListItem } from "../features/F4/ticket-list/use-ticket-list";
import { artifactOf } from "../features/F5/self-edit/back-edit";
import { extraFor, focusOf, sundayOf } from "../features/F7/overview/mine-focus";

const row = (id: string, group_id: string | null, o: Partial<ListItem> = {}) => ({ id, group_id, ...o }) as ListItem;

describe("K-2069 行のまとまり", () => {
  it("K2069-UN-006 続きの行は前の分の同じ見出しに入り、見出しの順は届いた順・件数は口の数。なしのまとまりは決まった字", () => {
    const groups = rowGroupsOf("stage", {
      groups: [
        { id: "a", name: "未着手", count: 9 },
        { id: null, name: null, count: 1 },
      ],
    });
    const out = groupRows([row("1", "a"), row("2", null), row("3", "a")], groups);
    expect(out.map((g) => [g.key, g.label, g.count, g.rows.map((r) => r.id)])).toEqual([
      ["a", "未着手", 9, ["1", "3"]],
      ["none", "状態なし", 1, ["2"]],
    ]);
  });

  it("K2069-UN-007 形の違う見出しは捨て、行は落とさず見出しの字を行から引く（件数は出さない）", () => {
    const groups = rowGroupsOf("assignee", { groups: [{ id: "a", name: "鈴木" }, null, "x"] });
    expect(groups.heads).toEqual([]);
    expect(rowGroupsOf("scope", {}).heads).toEqual([]);
    const assignee = { id: "a", display_name: "鈴木" } as NonNullable<ListItem["assignee"]>;
    const out = groupRows([row("1", "a", { assignee }), row("2", null)], groups);
    expect(out.map((g) => [g.label, g.count])).toEqual([
      ["鈴木", null],
      ["担当者なし", null],
    ]);
  });
});

describe("K-2069 グループの既定", () => {
  const raw = { group_by: "assignee", density: "tight", sort: "due_on", columns: ["title", "number", "stage"] };
  it("K2069-UN-008 口の値を画面の 4 つに直す（列は決まった並び）。知らない言葉・形の違う値は既定が無い物とする", () => {
    expect(parseLook(raw)).toEqual({
      group: "owner",
      density: "tight",
      sort: "due_on",
      columns: ["number", "title", "stage"],
    });
    for (const bad of [
      null,
      undefined,
      "x",
      { ...raw, group_by: "client" },
      { ...raw, density: "wide" },
      { ...raw, sort: "name" },
      { ...raw, columns: "title" },
    ])
      expect(parseLook(bad)).toBeNull();
  });

  it("K2069-UN-009 今の見え方が既定と同じかは 4 つ全部で比べる", () => {
    const a = parseLook(raw)!;
    expect(sameLook(a, { ...a, columns: [...a.columns] })).toBe(true);
    expect(sameLook(a, { ...a, group: "none" })).toBe(false);
    expect(sameLook(a, { ...a, density: "normal" })).toBe(false);
    expect(sameLook(a, { ...a, sort: "created_at" })).toBe(false);
    expect(sameLook(a, { ...a, columns: ["number", "title"] })).toBe(false);
  });
});

describe("K-2069 今週まで", () => {
  it("K2069-UN-010 週は月曜から：月曜・土曜はその週の日曜、日曜はその日、年をまたいでも合う", () => {
    expect(sundayOf("2026-11-16")).toBe("2026-11-22");
    expect(sundayOf("2026-11-21")).toBe("2026-11-22");
    expect(sundayOf("2026-11-22")).toBe("2026-11-22");
    expect(sundayOf("2026-12-30")).toBe("2027-01-03");
  });

  it("K2069-UN-011 札「今週まで」と問い合わせの欄は行き来でき、並びは残る。日曜は「今日まで」と同じ組になる", () => {
    const q = extraFor({ sort: "due_on" }, "week", "2026-11-18", "me");
    expect(q).toEqual({ sort: "due_on", due_from: "2026-11-18", due_to: "2026-11-22", done: "false" });
    expect(focusOf(q, "2026-11-18", "me")).toBe("week");
    expect(focusOf(extraFor({}, "week", "2026-11-22", "me"), "2026-11-22", "me")).toBe("today");
  });
});

describe("K-2069 最後の成果物", () => {
  it("K2069-UN-012 字と版が在る時だけ返す（無い・空の字・形の違う値は null）", () => {
    const of = (artifacts: unknown) => artifactOf({ results: { artifacts } } as Parameters<typeof artifactOf>[0]);
    expect(of({ text: "本文", version: 2 })).toEqual({ text: "本文", version: 2 });
    for (const bad of [null, undefined, {}, { text: "", version: 2 }, { text: "本文", version: "2" }])
      expect(of(bad)).toBeNull();
    expect(artifactOf({} as Parameters<typeof artifactOf>[0])).toBeNull();
  });
});
