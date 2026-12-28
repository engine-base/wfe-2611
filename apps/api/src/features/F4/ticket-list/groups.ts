// チケットの一覧の口（listTickets）の、条件のまとまり groups（K-2055・D-211）。
//   形：まとまりを「;」でつなぐ。1 つのまとまりは `<any か all>,<行>[,<行>…]`。行は `<欄>:<値>`（空白なし）。
//     any＝どれか 1 つに当てはまる・all＝全部に当てはまる。まとまりどうしと、ほかの欄（kind_id・cf など）は AND。
//     行の欄：assignee_id・kind_id・stage_id（uuid）・done（true・false）・due_on（`<始め>_<終わり>`・両端を含む）・cf（`<追加項目の id>:<選択肢の id>`）。
//   数：まとまりは 4 つまで・1 つのまとまりの行は 8 つまで（届いた数で数える）。同じ行の重なりは断らない（答えは変わらない）。
//   無い id・別の会社の id は 422 にせず、その行が何にも当たらないだけ（ほかの欄と同じ・在るかを答えない）。形の外だけが 422（欄 groups）。
//   行の条件の SQL は、一覧の口の欄の表（FILTERS）の物をそのまま使う（写しを作らない）。どの行もチケットの見える範囲の守りの中で効く（守りを緩めない）。
import type { FilterDef } from "./query.js";

/** まとまりの数・1 つのまとまりの行の数の上限 */
export const GROUP_MAX = 4;
export const GROUP_ROW_MAX = 8;
/** 一番長い行：cf:<uuid>:<uuid>（3＋36＋1＋36） */
const ROW_TEXT_MAX = 76;
/** groups の字の長さの上限（(3＋8×(1＋76))×4＋「;」3＝2479。契約 05_flow/screen_api.d/K-472.py の maxLength と同じ値・保存した見方の口も同じ上限） */
export const GROUPS_TEXT_MAX = (3 + GROUP_ROW_MAX * (1 + ROW_TEXT_MAX)) * GROUP_MAX + (GROUP_MAX - 1);

export type GroupJoin = "any" | "all";
/** 行の中の条件 1 つ（一覧の口の欄の名前と、確かめた値） */
export interface GroupTerm {
  name: string;
  value: unknown;
}
/** まとまり 1 つ。行は条件の並び（期限は始めと終わりの 2 つ。行の中は AND） */
export interface CondGroup {
  join: GroupJoin;
  rows: readonly (readonly GroupTerm[])[];
}

export const GROUPS_MESSAGE = `any か all の後に <欄>:<値> をコンマで（まとまりは ; で ${GROUP_MAX} つまで・行は ${GROUP_ROW_MAX} つまで）`;

/** そのまま一覧の口の同じ名前の欄に渡す行 */
const SAME_NAME: ReadonlySet<string> = new Set(["assignee_id", "kind_id", "stage_id", "done"]);

const isJoin = (s: string): s is GroupJoin => s === "any" || s === "all";

/** 行の字 → 一覧の口の欄と値の字。知らない欄・形の外は null */
function rawTerms(row: string): [string, string][] | null {
  const [name = "", ...rest] = row.split(":");
  const value = rest.join(":");
  if (SAME_NAME.has(name)) return [[name, value]];
  if (name === "cf") return value.split(":").length === 2 ? [[name, value]] : null; // 1 行は 1 つの選択肢
  if (name === "due_on") {
    const days = value.split("_");
    if (days.length !== 2 || days[0]! > days[1]!) return null;
    return [
      ["due_from", days[0]!],
      ["due_to", days[1]!],
    ];
  }
  return null;
}

/** 欄の表を後から渡す（表 FILTERS が groups 自身を持つので、読むときに引く） */
export function groupsFilter(table: () => readonly FilterDef[]): FilterDef {
  const defOf = (name: string): FilterDef => table().find((f) => f.name === name)!;
  const parseRow = (row: string): GroupTerm[] | null => {
    const terms: GroupTerm[] = [];
    for (const [name, raw] of rawTerms(row) ?? []) {
      const r = defOf(name).parse(raw);
      if (!r.ok) return null;
      terms.push({ name, value: r.value });
    }
    return terms.length ? terms : null;
  };
  return {
    name: "groups",
    parse: (raw) => {
      const bad = { ok: false, message: GROUPS_MESSAGE } as const;
      const groups = raw.split(";");
      if (raw.length > GROUPS_TEXT_MAX || groups.length > GROUP_MAX) return bad;
      const out: CondGroup[] = [];
      for (const g of groups) {
        const [join = "", ...rows] = g.split(",");
        if (!isJoin(join) || rows.length < 1 || rows.length > GROUP_ROW_MAX) return bad;
        const parsed = rows.map(parseRow);
        if (parsed.some((r) => r === null)) return bad;
        out.push({ join, rows: parsed as GroupTerm[][] });
      }
      return { ok: true, value: out };
    },
    sql: (value, add) =>
      (value as readonly CondGroup[])
        .map((g) => {
          const rows = g.rows.map((r) => `(${r.map((t) => defOf(t.name).sql(t.value, add)).join(" and ")})`);
          return `(${rows.join(g.join === "any" ? " or " : " and ")})`;
        })
        .join("\n     and "),
  };
}
