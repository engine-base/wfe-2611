// 概要の「残りの量」と「分類ごと」（K-1958）：口の答え → 部品の値。形が違う・無い（null）ときは null（箱は 1 行の字になる。画面で落とさない）
import { colorOf } from "@/components/k";
import type { ClassCountsProps, RemainingLineProps } from "./amounts";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
const isDay = (v: unknown): v is string => typeof v === "string" && DAY_RE.test(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isCount = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 0;
const dayNo = (d: string): number => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
const md = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 分 → 「4h」「1.5h」 */
export const hoursText = (minutes: number): string => `${Math.round(minutes / 6) / 10}h`;

/** 予定との差の字（5 分の丸めで 0h になる差は「予定どおり」） */
export function behindText(minutes: number): string {
  const h = hoursText(Math.abs(minutes));
  if (h === "0h") return "予定どおり";
  return minutes > 0 ? `予定より ${h} 遅れ` : `予定より ${h} 早い`;
}

/** 折れ線の箱の値。x と y は 0〜1（左から右・上から下）。期日を過ぎていれば右の端は今日 */
export function remainingLineOf(v: unknown): RemainingLineProps | null {
  const r = rec(v);
  const m = rec(r["milestone"]);
  const { start_on: start, today, total_minutes: total, behind_minutes: behind } = r;
  const due = m["due_on"];
  if (typeof m["name"] !== "string" || !isDay(due) || !isDay(start) || !isDay(today)) return null;
  if (!isNum(total) || total <= 0 || !isNum(behind)) return null;
  const raw = Array.isArray(r["points"]) ? r["points"].map(rec) : [];
  const points = raw.flatMap((p) =>
    isDay(p["day"]) && isNum(p["minutes"]) ? [{ day: p["day"], minutes: p["minutes"] }] : [],
  );
  const last = points[points.length - 1];
  if (!last) return null;
  const from = dayNo(start);
  const end = [due, today].sort()[1] ?? due;
  const span = Math.max(1, dayNo(end) - from);
  const x = (d: string): number => Math.min(1, Math.max(0, (dayNo(d) - from) / span));
  const y = (n: number): number => 1 - Math.min(1, Math.max(0, n / total));
  return {
    milestone: m["name"],
    actual: points.map((p) => ({ x: x(p.day), y: y(p.minutes) })),
    planEnd: x(due),
    from: md(start),
    to: md(end),
    top: hoursText(total),
    left: hoursText(last.minutes),
    behind: behindText(behind),
    late: behind > 0 && behindText(behind) !== "予定どおり",
  };
}

/** 分類ごとの値。名前は一覧をその選択肢で絞った道（URL の cf・K-1596） */
export function classCountsOf(v: unknown, scopeId: string): ClassCountsProps | null {
  const r = rec(v);
  const field = rec(r["field"]);
  const { id: fieldId, name } = field;
  if (typeof fieldId !== "string" || typeof name !== "string") return null;
  const items = (Array.isArray(r["options"]) ? r["options"].map(rec) : []).flatMap((o) => {
    const { id, name: label, total, done } = o;
    if (typeof id !== "string" || typeof label !== "string" || !isCount(total) || !isCount(done) || done > total)
      return [];
    const q = new URLSearchParams({ view: "all", scope: scopeId, cf: `${fieldId}:${id}` });
    return [{ id, name: label, color: colorOf(o), total, done, href: `/tickets?${q.toString()}` }];
  });
  return items.length > 0 ? { field: name, items } : null;
}
