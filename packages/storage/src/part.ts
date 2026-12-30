// 部分読み（関門 C4 の中だけ・K-2066）：Range の頭を読み、1 回に返す範囲を決める。
//   口の答えに載らない大きさの物を、画面が Kaname の口だけから分けて受け取るための道（上げる側の signed-put.ts と対）。
//   画面は「ここから先」（bytes=N-）だけを頼み、1 回の大きさは口が決める（PART_BYTES まで。頼まれた終わりより短く返してよい・RFC 9110 14.4）
import { createHash } from "node:crypto";
import { PART_BYTES } from "./signed-put.js";

export interface Part {
  from: number;
  /** 終わりのバイト（この番号も含む） */
  to: number;
}
const ONE_RANGE = /^bytes=(\d{1,15})-(\d{0,15})$/;

/** 返す範囲。頼みが無い・読まない形（後ろから・複数・逆向き）・中身が空なら null（全体の答えにする）、始まりが物の外なら "outside" */
export function partOf(range: string | null | undefined, size: number): Part | "outside" | null {
  const m = ONE_RANGE.exec((range ?? "").trim());
  if (!m || size === 0) return null;
  const from = Number(m[1]);
  const end = m[2] ? Number(m[2]) : size - 1;
  if (end < from) return m[2] ? null : "outside";
  if (from >= size) return "outside";
  return { from, to: Math.min(end, size - 1, from + PART_BYTES - 1) };
}

/** つなぐ画面が、途中で別の物に替わっていないかを見る印。参照そのものは出さない */
export const markOf = (ref: string, size: number): string =>
  `"${createHash("sha256").update(`${ref}\n${size}`).digest("base64url").slice(0, 22)}"`;

export const partHeaders = (p: Part, size: number, mark: string): Record<string, string> => ({
  "accept-ranges": "bytes",
  "content-range": `bytes ${p.from}-${p.to}/${size}`,
  etag: mark,
});
