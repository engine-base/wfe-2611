// 詰まりの値（一覧と詳細の答えの stuck・K-1965）の読みと 1 行の字（純粋な関数）。
//   by：hand＝手で上げた（reason が理由）／hold＝保留が続いた／handover＝渡しの返事が無い。days＝続いた日数（日本時間）
export type StuckBy = "hand" | "hold" | "handover";
export interface Stuck {
  by: StuckBy;
  reason: string | null;
  days: number;
}

const BY: ReadonlySet<unknown> = new Set<StuckBy>(["hand", "hold", "handover"]);

export function stuckOf(v: unknown): Stuck | null {
  if (typeof v !== "object" || v === null) return null;
  const s = v as Record<string, unknown>;
  if (!BY.has(s["by"])) return null;
  return {
    by: s["by"] as StuckBy,
    reason: typeof s["reason"] === "string" ? s["reason"] : null,
    days: typeof s["days"] === "number" ? s["days"] : 0,
  };
}

/** 印の横の 1 行：「保留が 7 日続いています」「渡しの返事が 3 日ありません」・手で上げた物は書いた理由 */
export function stuckText(s: Stuck): string {
  if (s.by === "hold") return `保留が ${s.days} 日続いています`;
  if (s.by === "handover") return `渡しの返事が ${s.days} 日ありません`;
  return s.reason ?? "";
}
