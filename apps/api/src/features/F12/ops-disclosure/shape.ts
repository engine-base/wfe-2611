// 運営：開示資料の口の答えの形と、DB の関数の断りの言葉 → エラーの番号（K-2026・dpa の 2 欄は K-2063）。状態を持たない
const KEYS = [
  "versions",
  "has_diff",
  "can_edit",
  "subprocessors",
  "notice_days",
  "today",
  "dpa",
  "dpa_max_bytes",
] as const;

/** DB の関数の答えを 8 欄にそろえる。鍵が欠けた答えは投げる（口が 503 にする） */
export function toOpsDisclosure(j: unknown): Record<string, unknown> {
  const o = j as Record<string, unknown> | null;
  if (!o || typeof o !== "object") throw new Error("開示資料の答えが空");
  const missing = KEYS.filter((k) => !(k in o));
  if (missing.length > 0) throw new Error(`開示資料の答えに鍵が無い（${missing.join("・")}）`);
  return Object.fromEntries(KEYS.map((k) => [k, o[k]]));
}

const CODES: Readonly<Record<string, string>> = {
  same_as_live: "E-DISC-003",
  changed: "E-DISC-004",
  is_live: "E-DISC-005",
  notice_too_short: "E-DISC-006",
  duplicate: "E-DISC-007",
};

/** 断りの言葉 → エラーの番号。知らない言葉は投げる（口が 503 にする） */
export function errorOf(e: string): string {
  const code = CODES[e];
  if (!code) throw new Error("開示資料の関数が知らない断りを返した");
  return code;
}
