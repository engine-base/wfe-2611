// カレンダーの選び（並べる日付・月か週か・見ている日）と URL の欄（K-2056・D-212）。どれも純な計算（時計を読まない・口を呼ばない）。
//   cal_by=span（開始日〜期限）・cal_unit=week（週）・cal_at=YYYY-MM-DD（見ている月か週に入る日）。既定（期限・月・今日の月）は URL に書かない。
//   週は日曜はじまり（月の格子と同じ）
import { addDays, monthOf, shiftMonth, weekday, type MonthView } from "../due/due-dates";
import { gridRange, ymdOfKey } from "./month";

export type CalBasis = "due" | "span";
export type CalUnit = "month" | "week";
export interface CalPick {
  by: CalBasis;
  unit: CalUnit;
  /** 見ている月か週に入る日。null は今日 */
  at: string | null;
}
export const CAL_KEYS = ["cal_by", "cal_unit", "cal_at"] as const;

/** 暦に在る日か（年は 1900〜2199。手で打った遠い年で格子を作らない） */
function realDay(v: string | undefined): string | null {
  if (!v || !/^(?:19|20|21)\d{2}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}
export const parsePick = (raw: Readonly<Record<string, string>>): CalPick => ({
  by: raw["cal_by"] === "span" ? "span" : "due",
  unit: raw["cal_unit"] === "week" ? "week" : "month",
  at: realDay(raw["cal_at"]),
});
export const formatPick = ({ by, unit, at }: CalPick): Record<string, string> => ({
  ...(by === "span" ? { cal_by: "span" } : {}),
  ...(unit === "week" ? { cal_unit: "week" } : {}),
  ...(at ? { cal_at: at } : {}),
});

/** その日の週の日曜 */
export const sundayOf = (ymd: string): string => addDays(ymd, -weekday(ymd));
/** 見ている月 */
export const monthIn = (p: CalPick, today: string): MonthView => monthOf(p.at ?? today);
/** 読む期間（両端を含む）：月は格子の全部・週は 7 日 */
export function rangeOf(p: CalPick, today: string): { from: string; to: string } {
  if (p.unit === "week") {
    const from = sundayOf(p.at ?? today);
    return { from, to: addDays(from, 6) };
  }
  const m = monthIn(p, today);
  return gridRange(m.year, m.month);
}
const firstOf = (m: MonthView): string => ymdOfKey(`${m.year}-${m.month}-1`);
/** 今日の入る月・週なら null（URL に書かない＝日が替わっても「今」のまま） */
function settle(p: CalPick, at: string, today: string): CalPick {
  const same = p.unit === "week" ? sundayOf(at) === sundayOf(today) : at.slice(0, 7) === today.slice(0, 7);
  return { ...p, at: same ? null : at };
}
/** 前（-1）・次（1）の月か週 */
export const stepPick = (p: CalPick, delta: number, today: string): CalPick =>
  p.unit === "week"
    ? settle(p, addDays(sundayOf(p.at ?? today), delta * 7), today)
    : settle(p, firstOf(shiftMonth(monthIn(p, today), delta)), today);
/** 月と週を替える。今日の入る月なら今日の週・ほかの月ならその月の 1 日の週。週から月へは、その週の日曜の月 */
export function unitPick(p: CalPick, unit: CalUnit, today: string): CalPick {
  if (p.unit === unit) return p;
  return p.at === null ? { ...p, unit } : settle({ ...p, unit }, p.at, today);
}

const md = (ymd: string): string => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
/** 道具の題：「2026年 11月」・「2026年 11/1 〜 11/7」（年をまたぐ週は終わりにも年を付ける） */
export function pickLabel(p: CalPick, today: string): string {
  if (p.unit === "month") {
    const m = monthIn(p, today);
    return `${m.year}年 ${m.month}月`;
  }
  const { from, to } = rangeOf(p, today);
  const [a, b] = [from.slice(0, 4), to.slice(0, 4)];
  return `${Number(a)}年 ${md(from)} 〜 ${a === b ? "" : `${Number(b)}年 `}${md(to)}`;
}
