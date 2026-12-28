// 「リストを取り込む」（K-2019）：顧客リスト（CSV）を、画面の中で行と列に分ける純粋な関数。口も AI も呼ばない。
//   1 行目は列の名前・2 行目からが行。同じ会社をまとめる・下書きにするのは自分のAI（口 requestLedgerImportDraft）で、ここではしない。
//   上限の行の数は口の答え（meta.import_max）を渡す。大きさ（2 MB）は入力の守り
import { parseCsv } from "@/components/ai/artifact";

/** 入れられるファイルの大きさ（入力の守り） */
export const LIST_MAX_BYTES = 2 * 1024 * 1024;

export type ListReadReason = "excel" | "notCsv" | "empty" | "tooMany" | "tooBig";
export type ListRead =
  { ok: true; columns: string[]; lines: number; rows: string[][] } | { ok: false; reason: ListReadReason };

const no = (reason: ListReadReason): ListRead => ({ ok: false, reason });
const ZIP_HEAD = [0x50, 0x4b, 0x03, 0x04] as const;
const startsWith = (bytes: Uint8Array, head: readonly number[]): boolean => head.every((b, i) => bytes[i] === b);

/** 字にする：UTF-8 として読めなければ Shift_JIS */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}

export function readList(bytes: Uint8Array, fileName: string, maxRows: number): ListRead {
  const name = fileName.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls") || startsWith(bytes, ZIP_HEAD)) return no("excel");
  if (!name.endsWith(".csv") || bytes.includes(0)) return no("notCsv");
  if (bytes.length > LIST_MAX_BYTES) return no("tooBig");
  const [head, ...body] = parseCsv(decode(bytes));
  const columns = (head ?? []).map((c) => c.trim());
  const rows = body.map((r) => columns.map((_, i) => (r[i] ?? "").trim())).filter((r) => r.some((c) => c !== ""));
  if (columns.length === 0 || rows.length === 0) return no("empty");
  if (rows.length > maxRows) return no("tooMany");
  return { ok: true, columns, lines: rows.length, rows };
}

/** 読めなかった時に小窓の中に出す文 */
export function listReadText(reason: ListReadReason, maxRows: number): string {
  switch (reason) {
    case "excel":
      return "Excel のファイルはまだ読めません。CSV で保存してから入れてください";
    case "notCsv":
      return "入れられるのは CSV の顧客リストです";
    case "empty":
      return "このファイルには、取り込める行がありません。1 行目に列の名前、2 行目から顧客を書いてください";
    case "tooMany":
      return `一度に取り込めるのは ${maxRows} 件までです。ファイルを分けてください`;
    case "tooBig":
      return "ファイルが大きすぎます（2 MB まで）";
  }
}
