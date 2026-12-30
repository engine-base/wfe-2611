// グループの一覧の既定の見え方を決める・やめる口（K-2069・D-220.3）：setScopeListView。
//   入口（op.ts）が先に確かめる：ログイン・上限・道の id の形・知らない欄（strict）・型。
//   ここで確かめる：on が在る・true なら見え方の 4 欄が揃い、値が決めた言葉の中（422・欄つき。契約 05_flow/screen_api.d/K-2069.py と同じ決まり）。
//   DB の関数 app.scope_list_view_set が、見えるグループか（404）・そのグループのマネージャーか（403）を確かめて書き、証跡を残す。
//   読むのは外枠の口（read.ts）の groups[].list_view。DB の失敗は 503・E-PAGE-003
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface ListViewDeps {
  appPool: pg.Pool;
}
type Word = "ok" | "not_found" | "forbidden";

const REFUSED: Readonly<Record<Exclude<Word, "ok">, HookReply>> = {
  not_found: { status: 404, body: { error: "not_found", code: "NOT_FOUND" } },
  forbidden: { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } },
};

const WORDS: Readonly<Record<"group_by" | "density" | "sort", readonly string[]>> = {
  group_by: ["family", "stage", "assignee", "none"],
  density: ["normal", "tight"],
  sort: ["due_on", "start_on", "updated_at", "created_at"],
};
const COLUMNS_MAX = 50;
const COLUMN = /^[a-z_]{1,40}$/;
const isColumns = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= COLUMNS_MAX && v.every((x) => typeof x === "string" && COLUMN.test(x));

/** 形の合わない欄（無ければ空） */
function badFields(input: Record<string, unknown>): string[] {
  if (typeof input["on"] !== "boolean") return ["on"];
  if (!input["on"]) return [];
  const words = Object.entries(WORDS)
    .filter(([k, list]) => !list.includes(String(input[k])))
    .map(([k]) => k);
  return isColumns(input["columns"]) ? words : [...words, "columns"];
}
const invalid = (fields: readonly string[]): HookReply => ({
  status: 422,
  body: {
    error: "validation_failed",
    code: "VALIDATION_ERROR",
    details: fields.map((field) => ({ field, message: "決めた値の中から指定してください" })),
  },
});

/** 確かめた体から、置く見え方（やめるなら null） */
function viewOf(input: Record<string, unknown>): Record<string, unknown> | null {
  if (input["on"] !== true) return null;
  const { group_by, density, sort } = input;
  return { group_by, density, sort, columns: [...new Set(input["columns"] as string[])] };
}

export function createSetScopeListView(d: ListViewDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const bad = badFields(a.input);
    if (bad.length > 0) return invalid(bad);
    const view = viewOf(a.input);
    try {
      const word = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Word }>("select app.scope_list_view_set($1::uuid, $2::jsonb) as v", [
          a.id,
          view === null ? null : JSON.stringify(view),
        ]);
        return r.rows[0]!.v;
      });
      if (word !== "ok") return REFUSED[word];
      return { status: 200, body: { data: { list_view: view } } };
    } catch (e) {
      console.error(`[scope-list-view] グループの既定の見え方を変えられなかった（${(e as Error)?.name ?? "Error"}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
}
