// 検索条件の「まとまり」（K-2055・D-211.3）の字 ⇔ 値の純粋な関数。画面の部品は読まない。
//   URL と口 listTickets の欄 groups の字：まとまりを「;」でつなぎ、1 つのまとまりは `<any か all>,<行>[,<行>…]`、行は `<欄>:<値>`。
//     any＝どれか 1 つ・all＝全部に当てはまる。まとまりどうしとほかの欄は AND。形は口（apps/api の F4/ticket-list/groups.ts）と同じ。
//   形の外の字は、一部だけを落とすと条件の意味が変わるので、欄ごと外す（cleanGroups が null）
import { isUuid } from "@kaname/contracts";

/** URL と口の欄の名前 */
export const GROUPS_KEY = "groups";
/** まとまりの数・1 つのまとまりの行の数の上限（口と同じ値） */
export const GROUP_MAX = 4;
export const GROUP_ROW_MAX = 8;

export type GroupJoin = "any" | "all";
/** まとまりの行 1 つ */
export type GroupTerm =
  | { name: "assignee_id" | "kind_id" | "stage_id"; id: string }
  | { name: "done"; done: boolean }
  | { name: "due_on"; from: string; to: string }
  | { name: "cf"; field: string; option: string };
export interface CondGroup {
  join: GroupJoin;
  terms: readonly GroupTerm[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 暦に在る日（YYYY-MM-DD） */
const isDay = (v: string): boolean => {
  const t = DAY.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
};

function termOf(text: string): GroupTerm | null {
  const at = text.indexOf(":");
  const name = text.slice(0, Math.max(at, 0));
  const value = text.slice(at + 1);
  switch (name) {
    case "assignee_id":
    case "kind_id":
    case "stage_id":
      return isUuid(value) ? { name, id: value.toLowerCase() } : null;
    case "done":
      return value === "true" || value === "false" ? { name, done: value === "true" } : null;
    case "due_on": {
      const [from = "", to = "", ...more] = value.split("_");
      return more.length === 0 && isDay(from) && isDay(to) && from <= to ? { name, from, to } : null;
    }
    case "cf": {
      const [field = "", option = "", ...more] = value.split(":");
      if (more.length > 0 || !isUuid(field) || !isUuid(option)) return null;
      return { name, field: field.toLowerCase(), option: option.toLowerCase() };
    }
    default:
      return null;
  }
}

/** 欄の字 → まとまりの並び。1 つでも形の外なら null（無い・空は空の並び） */
function readGroups(raw: string | undefined): CondGroup[] | null {
  if (!raw) return [];
  const parts = raw.split(";");
  if (parts.length > GROUP_MAX) return null;
  const out: CondGroup[] = [];
  for (const part of parts) {
    const [join, ...rows] = part.split(",");
    if ((join !== "any" && join !== "all") || rows.length < 1 || rows.length > GROUP_ROW_MAX) return null;
    const terms = rows.map(termOf).filter((t): t is GroupTerm => t !== null);
    if (terms.length !== rows.length) return null;
    out.push({ join, terms });
  }
  return out;
}

/** 欄の字 → まとまりの並び（形の外・無しは空の並び） */
export const parseGroups = (raw: string | undefined): CondGroup[] => readGroups(raw) ?? [];

function textOf(t: GroupTerm): string {
  switch (t.name) {
    case "done":
      return `done:${t.done}`;
    case "due_on":
      return `due_on:${t.from}_${t.to}`;
    case "cf":
      return `cf:${t.field}:${t.option}`;
    default:
      return `${t.name}:${t.id}`;
  }
}

/** まとまりの並び → 欄の字（空なら null） */
export function formatGroups(groups: readonly CondGroup[]): string | null {
  const text = groups.filter((g) => g.terms.length > 0).map((g) => [g.join, ...g.terms.map(textOf)].join(","));
  return text.length > 0 ? text.join(";") : null;
}

/** 手で打った URL の字を、口に送れる形に整える（形の外は null＝欄ごと外す） */
export const cleanGroups = (raw: string): string | null => formatGroups(parseGroups(raw));
