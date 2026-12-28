// 一覧の口（listTickets）の「開始日〜期限」の読み（K-2056）。カレンダーが 1 枚を 1 本の帯で描くための形。DB に触らない純粋な関数だけ。
//   範囲：開始日〜期限。開始日が無い物・開始日が期限より後の物は期限の日だけ。期限の無い物は入らない（右の「期限が決まっていない」に出る）。
//   span_from・span_to：この期間に範囲が掛かる行だけにする絞り込み（ほかの欄と同じ AND・平らな一覧の続きの鍵もそのまま使える）。週と、日の小窓が使う。
//   span_days_from=<日>：その日から 42 日に掛かる行を 7 日ずつの週に切り、週ごとに 2 段（DAY_ROWS）へ置いて、段に入った行だけを返す。
//     日ごとの件数（その日に掛かる見える行の全部）は meta.days。続きの鍵は無い・limit は見ない（多くて 2 段 × 7 日 × 6 週 = 84 行）。
//   段の置き方は画面（apps/web/features/F7/calendar/calendar-span.ts）と同じ決まり：週の中で早く始まる物 → 長い物 → 番号の順に、空いている一番上の段へ。
//     入らなかった行は後の行の場所を変えないので、画面が届いた行だけで置き直しても同じ形になる
import { DAY_ROWS, DAYS_SPAN, type DayCount } from "./days.js";

const WEEK = 7;
const DAY_MS = 86_400_000;

/** 範囲が from 以降に掛かる（式は期限の索引と同じ coalesce・from は値の番号 $n） */
export const spanFromCond = (from: string): string =>
  `t.due_on is not null and coalesce(t.due_on, 'infinity'::date) >= ${from}::date`;
/** 範囲が to 以前に掛かる。least は null を飛ばすので、開始日が無ければ期限・期限より後の開始日は期限になる（to は値の番号か式） */
export const spanToCond = (to: string): string => `t.due_on is not null and least(t.start_on, t.due_on) <= ${to}`;
/** days_from と同じ 42 日に掛かる */
export const spanDaysCond = (from: string): string =>
  `${spanFromCond(from)} and ${spanToCond(`${from}::date + ${DAYS_SPAN - 1}`)}`;

/** 段に置く前の 1 行 */
export interface SpanBone {
  id: string;
  number: string;
  /** 開始日と期限（YYYY-MM-DD・開始日は無ければ null） */
  start: string | null;
  due: string;
}
export interface SpanDays {
  /** どこかの週で段に入った行の id */
  ids: string[];
  /** その日に掛かる件数（近い日から・0 件の日は無い）。due_on はその日 */
  days: DayCount[];
}

const dayNo = (ymd: string): number => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY_MS);
const ymdOf = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

interface Bar {
  id: string;
  number: string;
  from: number;
  to: number;
}
const order = (a: Bar, b: Bar): number =>
  a.from - b.from || b.to - a.to || (a.number === b.number ? 0 : a.number < b.number ? -1 : 1);

/** 1 週ぶんを段に置き、入った行の id を返す */
function placed(bars: readonly Bar[]): string[] {
  const ends: number[] = Array.from({ length: DAY_ROWS }, () => -1);
  const ids: string[] = [];
  for (const b of [...bars].sort(order)) {
    const lane = ends.findIndex((end) => end < b.from);
    if (lane === -1) continue;
    ends[lane] = b.to;
    ids.push(b.id);
  }
  return ids;
}

export function spanDays(bones: readonly SpanBone[], from: string): SpanDays {
  const first = dayNo(from);
  const bars = bones.flatMap((b): Bar[] => {
    const due = dayNo(b.due) - first;
    const start = b.start !== null && b.start <= b.due ? dayNo(b.start) - first : due;
    if (due < 0 || start >= DAYS_SPAN) return [];
    return [{ id: b.id, number: b.number, from: Math.max(0, start), to: Math.min(DAYS_SPAN - 1, due) }];
  });
  const counts: number[] = Array.from({ length: DAYS_SPAN }, () => 0);
  for (const b of bars) for (let d = b.from; d <= b.to; d += 1) counts[d]! += 1;
  const ids = new Set<string>();
  for (let w = 0; w < DAYS_SPAN; w += WEEK) {
    const week = bars
      .filter((b) => b.from < w + WEEK && b.to >= w)
      .map((b) => ({ ...b, from: Math.max(b.from, w) - w, to: Math.min(b.to, w + WEEK - 1) - w }));
    for (const id of placed(week)) ids.add(id);
  }
  return {
    ids: [...ids],
    days: counts.flatMap((count, d) => (count > 0 ? [{ due_on: ymdOf(first + d), count }] : [])),
  };
}
