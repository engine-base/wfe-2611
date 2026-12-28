// 仮説と施策・自分の目標・ふりかえり（K-2054）の字の決まり：日・お金・時間・数。値が無い時は呼ぶ側が訳の字を出す（仮の値を作らない）

/** 「2026-09-30」→「9/30」 */
export const md = (ymd: string): string => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
/** 口の時刻（ISO）→ 日本時間の「2026-09-30」 */
export const jstDay = (iso: string): string => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
/** 日の字 → その日の 0 時（ガントの棒） */
export const dayOf = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
export const yen = (n: number): string => `${n.toLocaleString("ja-JP")} 円`;
export const amount = (n: number, unit: string | null): string =>
  `${n.toLocaleString("ja-JP", { maximumFractionDigits: 6 })}${unit ? (unit === "%" ? "%" : ` ${unit}`) : ""}`;
/** 90 → 「1 時間 30 分」 */
export function minutesText(n: number): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h > 0 ? `${h} 時間` : "", m > 0 || h === 0 ? `${m} 分` : ""].filter(Boolean).join(" ");
}
/** 「9/1〜9/30」。どちらかが無ければ在る方だけ・どちらも無ければ null */
export function spanText(from: string | null, to: string | null): string | null {
  if (from && to) return `${md(from)}〜${md(to)}`;
  if (from) return `${md(from)} から`;
  return to ? `${md(to)} まで` : null;
}
export const sumOf = (list: readonly (number | null)[]): number | null => {
  const known = list.filter((v): v is number => v !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
};

/** 欄に入れた数（全角・桁の区切りを受ける）。空は null・数でなければ undefined */
export function numberIn(text: string): number | null | undefined {
  const s = text.normalize("NFKC").replace(/[,\s]/gu, "");
  if (s === "") return null;
  return /^-?\d+(\.\d+)?$/u.test(s) ? Number(s) : undefined;
}
