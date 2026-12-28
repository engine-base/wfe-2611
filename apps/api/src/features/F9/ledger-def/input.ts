// 台帳の形の口（K-2018）の入力の確かめ（入口と 2 層）と、DB の関数の答え → 口の答え。
//   ここで見るのは欄の名前と型だけ。数の上限・種類・色・名前の字数は DB の関数が表の行で確かめる（コードに数と一覧を書かない）。
//   断りの言葉：not_found → 404／forbidden → 403／invalid → 422（欄）／name_taken → 409 E-LDG-001／stale → 409 E-LDG-002／
//               limit → 409 E-LDG-003（details { limit, max }）／no_manager → 409 E-LDG-004／done → 409 E-LDG-005／ほか・例外 → 503 E-PAGE-003
import { kanameError } from "@kaname/errors";
import type { HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { fnCaller, invalidField, settlers, type Outcome } from "../settings/fn-reply.js";

type Row = Record<string, unknown>;

export { isUuid };

/** 名前の正規化：前後の空白（全角・タブも）を落として NFC。字でない・NUL が在る時は null（数の上限は見ない） */
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string" || v.includes("\u0000")) return null;
  return v.replace(/^[\s　]+|[\s　]+$/gu, "").normalize("NFC");
}

const LISTS = ["stages", "fields", "layouts", "list_columns", "summary"] as const;
const CREATE_KEYS: readonly string[] = ["name", "scope_id", ...LISTS];
const SAVE_KEYS: readonly string[] = ["version", "name", ...LISTS];

/** 欄を 1 つ除いた新しい物（道と別の引数で渡す欄を体に残さない） */
const without = (input: Row, drop: string): Row =>
  Object.fromEntries(Object.entries(input).filter(([k]) => k !== drop));

/** 知らない欄・並びでない欄の名前（無ければ undefined）。must は必ず要る並び */
function badShape(input: Row, keys: readonly string[], must: readonly string[]): string | undefined {
  const unknown = Object.keys(input).find((k) => !keys.includes(k));
  if (unknown !== undefined) return unknown;
  return LISTS.find((k) => (k in input || must.includes(k)) && !Array.isArray(input[k]));
}

/** 足す口の体 → DB に渡す形（名前は正規化する）。外れは 422 の答え */
export function createInput(input: Row): { scope: string | null; patch: Row } | HookReply {
  const bad = badShape(input, CREATE_KEYS, []);
  if (bad !== undefined) return invalidField(bad);
  const name = cleanName(input["name"]);
  if (name === null) return invalidField("name");
  const scope = input["scope_id"] ?? null;
  if (scope !== null && !isUuid(scope)) return invalidField("scope_id");
  return { scope, patch: { ...without(input, "scope_id"), name } };
}

/** 保存の口の体 → DB に渡す形。外れは 422 の答え */
export function saveInput(input: Row): { version: number; patch: Row } | HookReply {
  const version = input["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return invalidField("version");
  const bad = badShape(input, SAVE_KEYS, ["stages", "fields"]);
  if (bad !== undefined) return invalidField(bad);
  const patch = without(input, "version");
  if (!("name" in input)) return { version, patch };
  const name = cleanName(input["name"]);
  return name === null ? invalidField("name") : { version, patch: { ...patch, name } };
}

/** 届ける口の体。外れは 422 の答え */
export function reportInput(input: Row): { values: unknown[]; done: boolean } | HookReply {
  const unknown = Object.keys(input).find((k) => k !== "values" && k !== "done");
  if (unknown !== undefined) return invalidField(unknown);
  const { values, done } = input;
  if (!Array.isArray(values)) return invalidField("values");
  if (done !== undefined && typeof done !== "boolean") return invalidField("done");
  return { values, done: done === true };
}

const CONFLICTS = {
  name_taken: "E-LDG-001",
  stale: "E-LDG-002",
  no_manager: "E-LDG-004",
  done: "E-LDG-005",
} as const;
const { settleTarget } = settlers(CONFLICTS);

/** 上限の断り：何の上限か（limit）と今の値（max）を details に付ける */
function limitReply(v: Row): HookReply {
  const e = kanameError("E-LDG-003");
  return {
    status: e.status,
    body: { error: e.entry.cls, code: e.code, details: { limit: v["limit"], max: v["max"] } },
  };
}

/** DB の関数の答え → 口の答え（通った時は okStatus と { data }） */
export const answerWith =
  (okStatus: number) =>
  (v: Outcome | undefined): HookReply =>
    v && "error" in v && v.error === "limit" ? limitReply(v) : settleTarget(v, okStatus);

/** 関数を 1 つの取引で呼ぶ（例外は 503・ログに台帳の名前を出さない） */
export const callLedgerFn = fnCaller("ledger-def");
