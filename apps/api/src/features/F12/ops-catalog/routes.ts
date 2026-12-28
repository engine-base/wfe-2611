// 運営：配るもの（K-2032・画面 /ops/skills・行為 A59・関門 C2・D-200.15）の口 6 本。
//   入口が ops の印・本人確認の取り直し・入力の形・上限を先に見る。DB の関数は頭で ops_require('distribute')（2 層目）。
//   行・版・配り・運営の記録は関数の 1 つの取引。どの口も一覧の全部を返す（画面は読み直さない）。
//   断り：same_name → 409 E-CAT-001／rev → E-CAT-002／in_use → E-CAT-003／not_ready → E-CAT-004／not_live → E-CAT-005／
//     bad_plan・bad_tag・bad_ref → 422（欄の名前つき）／知らない言葉・形の違う答え → 503。ログは場所と SQLSTATE だけ
import type pg from "pg";
import { isUuid } from "../../F3/embedding/shape.js";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsDbReply, opsDown, opsInvalid, opsTx, opsTyped } from "../ops/db.js";
import { anyContent, contentOf, isKind, isObj, type Json } from "./content.js";
import { tagsOf } from "./tags.js";

export interface OpsCatalogDeps {
  appPool: pg.Pool;
}
type Fn = (a: HookArgs) => Promise<HookReply>;

const WHERE = "catalog";
const KEYS = ["items", "tags", "plans", "workspaces", "changed_id"] as const;
const CONFLICTS: Readonly<Record<string, string>> = {
  same_name: "E-CAT-001",
  rev: "E-CAT-002",
  in_use: "E-CAT-003",
  not_ready: "E-CAT-004",
  not_live: "E-CAT-005",
};
const FIELDS: Readonly<Record<string, string>> = { bad_plan: "plan_ids", bad_tag: "tag_ids", bad_ref: "content" };

const invalid = (field: string, message = "形が合いません"): HookReply => opsInvalid([{ field, message }]);

/** 1 件の口（作る・直す・版を出す・止める）だけが返す衝突の断り。一覧とタグの口は衝突を返さない */
function conflictOf(v: unknown): HookReply | null {
  const code = isObj(v) && typeof v["error"] === "string" ? CONFLICTS[v["error"]] : undefined;
  return code ? { status: 409, body: { error: "conflict", code } } : null;
}

/** 関数の答え → 口の答え。tagField＝タグの断りの欄の名前（タグのマスターを保存する口だけ tags） */
export function catalogReply(v: unknown, status: number, tagField = "tag_ids"): HookReply {
  if (!isObj(v)) return opsDown(WHERE, "empty");
  if (typeof v["error"] === "string") {
    const field = v["error"] === "bad_tag" ? tagField : FIELDS[v["error"]];
    return field ? invalid(field, "無い物が入っています") : opsDown(WHERE, "unknown");
  }
  const data = v["data"];
  if (!isObj(data) || KEYS.some((k) => !(k in data))) return opsDown(WHERE, "shape");
  return { status, body: { data: Object.fromEntries(KEYS.map((k) => [k, data[k]])) } };
}

/** 入力を確かめ（合わなければその断り）、関数を 1 回呼んで答える */
function route(
  d: OpsCatalogDeps,
  sql: string,
  status: number,
  params: (a: HookArgs) => unknown[] | HookReply,
  more: { tagField?: string; conflict?: (v: unknown) => HookReply | null } = {},
): Fn {
  return async (a) => {
    // 配る中身・名前・メモ・タグは打ったままの字で持つ（入口の NFKC で SKILL.md の中の「（）」などを変えない）
    const p = params({ ...a, input: await opsTyped(a, ["name", "content", "note", "tags"]) });
    if (!Array.isArray(p)) return p;
    let v: unknown;
    try {
      v = await opsTx(d.appPool, a.ctx, async (c) => (await c.query<{ v: unknown }>(sql, p)).rows[0]?.v);
    } catch (e) {
      return opsDbReply(e, WHERE);
    }
    return more.conflict?.(v) ?? catalogReply(v, status, more.tagField);
  };
}

const ids = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every(isUuid) ? [...new Set(v.map((x) => String(x).toLowerCase()))] : null;
const name = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const note = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function createParams(a: HookArgs): unknown[] | HookReply {
  const b = a.input;
  const kind = b["kind"];
  if (!isKind(kind)) return invalid("kind");
  const title = name(b["name"]);
  if (!title) return invalid("name");
  const plans = ids(b["plan_ids"]);
  if (!plans) return invalid("plan_ids");
  const tags = ids(b["tag_ids"] ?? []);
  if (!tags) return invalid("tag_ids");
  const content = contentOf(kind, b["content"]);
  if (!content.ok) return invalid(content.field);
  return [kind, title, plans, tags, JSON.stringify(content.value), note(b["note"])];
}

/** 直す：渡された欄だけ。渡されない欄は null（DB は変えない） */
function updateParams(a: HookArgs): unknown[] | HookReply {
  if (!isUuid(a.id)) return invalid("id");
  const b: Json = a.input;
  const has = (k: string): boolean => b[k] !== undefined;
  if (!["name", "plan_ids", "tag_ids", "content", "note"].some(has))
    return invalid("body", "変える欄を 1 つ以上入れてください");
  const title = has("name") ? name(b["name"]) : null;
  if (has("name") && !title) return invalid("name");
  const plans = has("plan_ids") ? ids(b["plan_ids"]) : null;
  if (has("plan_ids") && !plans) return invalid("plan_ids");
  const tags = has("tag_ids") ? ids(b["tag_ids"]) : null;
  if (has("tag_ids") && !tags) return invalid("tag_ids");
  const content = has("content") ? anyContent(b["content"]) : null;
  if (content && "field" in content) return invalid(content.field);
  return [
    a.id,
    b["rev"],
    title,
    plans,
    tags,
    content ? JSON.stringify(content.value) : null,
    has("note") ? note(b["note"]) : null,
    content?.kind ?? null,
  ];
}

export const createGetOpsCatalog = (d: OpsCatalogDeps): Fn => route(d, "select app.ops_catalog() as v", 200, () => []);
export const createCreateOpsCatalogItem = (d: OpsCatalogDeps): Fn =>
  route(d, "select app.ops_catalog_add($1, $2, $3::uuid[], $4::uuid[], $5::jsonb, $6) as v", 201, createParams, {
    conflict: conflictOf,
  });
export const createUpdateOpsCatalogItem = (d: OpsCatalogDeps): Fn =>
  route(
    d,
    "select app.ops_catalog_edit($1, $2, $3, $4::uuid[], $5::uuid[], $6::jsonb, $7, $8) as v",
    200,
    updateParams,
    { conflict: conflictOf },
  );
export const createReleaseOpsCatalogItem = (d: OpsCatalogDeps): Fn =>
  route(
    d,
    "select app.ops_catalog_release($1, $2) as v",
    200,
    (a) => (isUuid(a.id) ? [a.id, a.input["rev"]] : invalid("id")),
    { conflict: conflictOf },
  );
export const createSwitchOpsCatalogItem = (d: OpsCatalogDeps): Fn =>
  route(
    d,
    "select app.ops_catalog_switch($1, $2, $3) as v",
    200,
    (a) => (isUuid(a.id) ? [a.id, a.input["rev"], a.input["on"]] : invalid("id")),
    { conflict: conflictOf },
  );
export const createSaveOpsCatalogTags = (d: OpsCatalogDeps): Fn =>
  route(
    d,
    "select app.ops_catalog_tags_save($1::jsonb) as v",
    200,
    (a) => {
      const tags = tagsOf(a.input["tags"]);
      return tags ? [JSON.stringify(tags)] : invalid("tags");
    },
    { tagField: "tags" },
  );
