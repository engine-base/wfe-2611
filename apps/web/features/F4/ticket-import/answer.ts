// 取り込みの 3 つの口の答えを読む・断りを文にする（K-2067）。画面の部品は読まない
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import type { CsvReadReason } from "@/features/V2/csv-read";
import type { CallErr } from "@/lib/api/call";

export interface ImportRow {
  line: number;
  title: string;
  ok: boolean;
  /** 入らない訳 */
  reason: string | null;
  /** 替えて入れる値の説明 */
  notes: readonly string[];
  kind: string | null;
  assignee: string | null;
  due_on: string | null;
  stage: string | null;
  priority: string | null;
  id: string | null;
  number: string | null;
}
export interface ImportAnswer {
  id: string;
  scope_id: string;
  file_name: string;
  state: string;
  total: number;
  ok_count: number;
  error_count: number;
  rows: readonly ImportRow[];
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isRow = (v: unknown): boolean =>
  isRec(v) &&
  typeof v["line"] === "number" &&
  typeof v["title"] === "string" &&
  typeof v["ok"] === "boolean" &&
  Array.isArray(v["notes"]);

/** 答えの形を確かめる（形が違う答えは読めない扱い） */
export function isImportAnswer(v: unknown): v is ImportAnswer {
  return (
    isRec(v) &&
    typeof v["id"] === "string" &&
    typeof v["ok_count"] === "number" &&
    typeof v["error_count"] === "number" &&
    Array.isArray(v["rows"]) &&
    v["rows"].every(isRow)
  );
}

const textOf = (code: string): string => CATALOG[code]?.message ?? "";
/** 答えの形が読めない時の文 */
export const unreadableText = (): string => textOf(PAGE_ERROR.loadFailed);
/** 確定の答えが届かなかった時の文（同じ取り込みは 2 回入らないので、押し直してよい） */
export const CUT_TEXT =
  "通信が切れて、取り込めたかを確かめられませんでした。もう一度「取り込む」を押してください。同じチケットが 2 回入ることはありません";
/** 下見の答えが届かなかった時の文 */
export const CHECK_CUT_TEXT = "通信が切れました。まだ 1 件も入っていません。もう一度押してください";

/** 断りの文：欄の訳（行の数の上限など）→ 正本の文 → 口の文 */
export function refusalText(r: CallErr): string {
  const field = r.kind === "invalid" ? Object.values(r.fields).find((m) => m !== "") : undefined;
  return field ?? CATALOG[r.code]?.message ?? r.message ?? textOf(errorCodeOf(r));
}

/** 読めないファイルの文（tooMany は口が断るので、ここでは起きない） */
export function csvText(reason: CsvReadReason): string {
  switch (reason) {
    case "excel":
      return "Excel のファイルはまだ読めません。CSV で保存してから入れてください";
    case "notCsv":
      return "入れられるのは CSV のファイルです";
    case "empty":
      return "このファイルには、取り込める行がありません。1 行目に列の名前、2 行目からチケットを書いてください";
    case "tooMany":
      return "行が多すぎます。ファイルを分けてください";
    case "tooBig":
      return "ファイルが大きすぎます（2 MB まで）";
  }
}
