// CSV の取り込み（K-2067・D-219）の口が受ける体の形の確かめ。DB に触らない純粋な関数だけ。
//   体：scope_id（入れるグループ）・file_name・source（backlog か generic）・mapping（列の合わせ方・記録に残すだけ）・
//       defaults（空の時に入れる種別・担当者・期限）・on_unknown（使えない値の時：skip＝その行を入れない／default＝決めた値で入れる）・rows（列を合わせた後の字の並び）
//   行の値はどれも字のまま受ける（日付や名前が使えないのは、体の誤りでなく「その行が入らない訳」なので 422 にしない）。
//   題名と本文は、入口が字をそろえる（NFKC）前の、画面が送ったままの字を使う（チケットを作る口と同じ・D-150.34）
import { isUuid } from "@kaname/contracts";
import type { Row } from "@kaname/db/repository";
import type { HookReply } from "../../../contract/deps.js";
import { invalid } from "../../F8/handovers/errors.js";
import { readDate } from "./values.js";

/** 行の欄（line のほかは全部が字。無い欄は空の字にする） */
export const ROW_FIELDS = [
  "title",
  "kind",
  "assignee",
  "due_on",
  "start_on",
  "stage",
  "priority",
  "priority_reason",
  "estimate_hours",
  "milestone",
  "body",
  "key",
  "parent_key",
] as const;
export type RowField = (typeof ROW_FIELDS)[number];
/** 1 行。line はファイルの中の行の番号（1 行目は列の名前なので 2 から） */
export type ImportRow = { line: number } & Record<RowField, string>;

export interface ImportOptions {
  source: "backlog" | "generic";
  defaults: { kind_id: string | null; assignee_member_id: string | null; due_on: string | null };
  on_unknown: "skip" | "default";
}
export interface ImportInput {
  scopeId: string;
  fileName: string;
  mapping: Row;
  options: ImportOptions;
  rows: ImportRow[];
}

/** 本文のほかの 1 つの値の字数の守り（題名の 200 字などの決まりは作る関数が見る） */
const CELL_MAX = 2000;
const MAPPING_MAX_BYTES = 16 * 1024;
/** 画面が送ったままの字を使う欄 */
const AS_TYPED: ReadonlySet<string> = new Set(["title", "body"]);

const isObj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const isReply = (v: object): v is HookReply => "status" in v && "body" in v;

function parseRow(sent: unknown, typed: unknown, n: number): ImportRow | HookReply {
  const at = `rows.${n}`;
  if (!isObj(sent)) return invalid(at, "1 行は、行の番号 line と列の値の組で送ってください");
  const line = sent["line"];
  if (typeof line !== "number" || !Number.isInteger(line) || line < 1)
    return invalid(`${at}.line`, "行の番号は 1 以上の整数で送ってください");
  const extra = Object.keys(sent).find((k) => k !== "line" && !(ROW_FIELDS as readonly string[]).includes(k));
  if (extra !== undefined) return invalid(`${at}.${extra}`, "知らない欄です");
  const cells: [RowField, string][] = [];
  for (const f of ROW_FIELDS) {
    const from = AS_TYPED.has(f) && isObj(typed) && typeof typed[f] === "string" ? typed : sent;
    const v = from[f] ?? "";
    if (typeof v !== "string") return invalid(`${at}.${f}`, "値は文字で送ってください");
    if (f !== "body" && v.length > CELL_MAX) return invalid(`${at}.${f}`, `1 つの値は ${CELL_MAX} 文字までです`);
    cells.push([f, v]);
  }
  return { line, ...(Object.fromEntries(cells) as Record<RowField, string>) };
}

const DEFAULT_KEYS = ["kind_id", "assignee_member_id", "due_on"] as const;

function parseDefaults(raw: unknown, today: string): ImportOptions["defaults"] | HookReply {
  const none = { kind_id: null, assignee_member_id: null, due_on: null };
  if (raw === undefined || raw === null) return none;
  if (!isObj(raw)) return invalid("defaults", "空の時に入れる値は、種別・担当者・期限の組で送ってください");
  const extra = Object.keys(raw).find((k) => !(DEFAULT_KEYS as readonly string[]).includes(k));
  if (extra !== undefined) return invalid(`defaults.${extra}`, "知らない欄です");
  for (const k of ["kind_id", "assignee_member_id"] as const) {
    const v = raw[k] ?? null;
    if (v !== null && (typeof v !== "string" || !isUuid(v))) return invalid(`defaults.${k}`, "選び直してください");
  }
  const due = raw["due_on"] ?? null;
  if (due !== null) {
    if (typeof due !== "string" || readDate(due) !== due)
      return invalid("defaults.due_on", "期限は日付で入れてください");
    if (due < today) return invalid("defaults.due_on", "期限は今日か、それより後の日にしてください");
  }
  return {
    kind_id: (raw["kind_id"] as string | null | undefined) ?? null,
    assignee_member_id: (raw["assignee_member_id"] as string | null | undefined) ?? null,
    due_on: due as string | null,
  };
}

/** 体 → 取り込む中身。必須の欄・候補・字数は入口（契約の形）が先に見る。sentRows は入口が字をそろえる前の rows */
export function parseImport(input: Row, sentRows: unknown, today: string): ImportInput | HookReply {
  const mapping = input["mapping"] ?? {};
  if (!isObj(mapping) || Buffer.byteLength(JSON.stringify(mapping), "utf8") > MAPPING_MAX_BYTES)
    return invalid("mapping", "列の合わせ方を確かめてください");
  const defaults = parseDefaults(input["defaults"], today);
  if (isReply(defaults)) return defaults;
  const typed = Array.isArray(sentRows) ? sentRows : [];
  const rows: ImportRow[] = [];
  for (const [n, sent] of (input["rows"] as unknown[]).entries()) {
    const row = parseRow(sent, typed[n], n);
    if (isReply(row)) return row;
    rows.push(row);
  }
  return {
    scopeId: String(input["scope_id"]),
    fileName: String(input["file_name"]),
    mapping,
    options: {
      source: input["source"] === "backlog" ? "backlog" : "generic",
      defaults,
      on_unknown: input["on_unknown"] === "default" ? "default" : "skip",
    },
    rows,
  };
}
