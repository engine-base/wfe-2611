// 選んだ CSV を、画面の中で行と列に分ける純粋な関数（K-2019 の list-draft.ts から出した共通の部品・K-2067）。口も AI も呼ばない。
//   台帳の「リストを取り込む」とチケットの「CSV で取り込む」が同じ物を使う（写しを作らない）。断る文は使う側が持つ。
//   値の在る最初の行が列の名前・その後からが行。line は表計算で開いた時の行の番号（空の行も数える）
import { csvRows } from "@/components/ai/artifact";

/** 入れられるファイルの大きさ（入力の守り） */
export const CSV_MAX_BYTES = 2 * 1024 * 1024;

export type CsvReadReason = "excel" | "notCsv" | "empty" | "tooMany" | "tooBig";
export interface CsvLine {
  line: number;
  /** 列の数にそろえた値（足りない分は空の字・多い分は切る） */
  cells: string[];
}
export type CsvRead = { ok: true; columns: string[]; rows: CsvLine[] } | { ok: false; reason: CsvReadReason };

const no = (reason: CsvReadReason): CsvRead => ({ ok: false, reason });
const ZIP_HEAD = [0x50, 0x4b, 0x03, 0x04] as const;
const startsWith = (bytes: Uint8Array, head: readonly number[]): boolean => head.every((b, i) => bytes[i] === b);
const filled = (cells: readonly string[]): boolean => cells.some((c) => c.trim() !== "");

/** 字にする：UTF-8 として読めなければ Shift_JIS（Excel の「CSV」の書き出し） */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}

/** maxRows は行の数の上限（口が決める所では null を渡す） */
export function readCsv(bytes: Uint8Array, fileName: string, maxRows: number | null): CsvRead {
  const name = fileName.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls") || startsWith(bytes, ZIP_HEAD)) return no("excel");
  if (!name.endsWith(".csv") || bytes.includes(0)) return no("notCsv");
  if (bytes.length > CSV_MAX_BYTES) return no("tooBig");
  const all = csvRows(decode(bytes));
  const at = all.findIndex(filled);
  if (at < 0) return no("empty");
  const columns = all[at]!.map((c) => c.trim());
  const rows = all
    .map((r, i) => ({ line: i + 1, cells: columns.map((_, c) => (r[c] ?? "").trim()) }))
    .filter((r, i) => i > at && filled(r.cells));
  if (rows.length === 0) return no("empty");
  if (maxRows !== null && rows.length > maxRows) return no("tooMany");
  return { ok: true, columns, rows };
}
