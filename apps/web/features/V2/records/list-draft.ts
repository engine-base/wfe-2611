// 「リストを取り込む」（K-2019）：顧客リスト（CSV）を、画面の中で行と列に分ける純粋な関数。口も AI も呼ばない。
//   1 行目は列の名前・2 行目からが行。同じ会社をまとめる・下書きにするのは自分のAI（口 requestLedgerImportDraft）で、ここではしない。
//   上限の行の数は口の答え（meta.import_max）を渡す。大きさ（2 MB）は入力の守り
//   読む所（大きさ・文字コード・行と列）は、チケットの取り込みと共通の features/V2/csv-read.ts（K-2067）
import { CSV_MAX_BYTES, readCsv, type CsvReadReason } from "@/features/V2/csv-read";

/** 入れられるファイルの大きさ（入力の守り） */
export const LIST_MAX_BYTES = CSV_MAX_BYTES;

export type ListReadReason = CsvReadReason;
export type ListRead =
  { ok: true; columns: string[]; lines: number; rows: string[][] } | { ok: false; reason: ListReadReason };

export function readList(bytes: Uint8Array, fileName: string, maxRows: number): ListRead {
  const r = readCsv(bytes, fileName, maxRows);
  if (!r.ok) return r;
  return { ok: true, columns: r.columns, lines: r.rows.length, rows: r.rows.map((x) => x.cells) };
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
