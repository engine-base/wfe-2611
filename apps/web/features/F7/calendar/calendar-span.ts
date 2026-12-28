// カレンダーの「開始日〜期限」の並べ方（K-2040 の下見・K-2056 で本番）：1 枚を、開始日から期限までの 1 本の帯にする。口を呼ばない・日付の計算だけ。
//   帯は週の終わりで切り、次の週の頭から続ける。同じ帯は通る日のどれでも同じ段に置く（前の日からの帯が通る段は blank で場所だけ取る）。
//   1 日に出す段は CAL_SHOWN まで（月の格子と同じ）。段に入らない物は、その日ごとに「ほか N 件」に数える。
//   月の口（span_days_from・apps/api/src/features/F4/ticket-list/spans.ts）は、同じ決まりで段に入る行と日ごとの件数だけを返す：
//     件数（counts）を渡したら「ほか N 件」は、その日の全部の件数から段に出ている数を引く。並びの決まりを替えるときは両方を替える。
//   週は全部の段を出す（shown に行の数を渡す）。スマホの週は日が縦に並び帯を伸ばせないので、掛かる日のそれぞれに出す（coversDay）。
//   開始日が無い物・期限より後の物は、期限の日だけに置く（今と同じ）
import { CAL_SHOWN, ymdOfKey, type CalCell, type CalItem } from "./month";

export interface SpanItem extends CalItem {
  /** YYYY-MM-DD。無ければ期限の日だけ */
  start?: string | null;
  /** YYYY-MM-DD */
  due: string;
}

interface Bar {
  item: SpanItem;
  /** 週の中の最初と最後の日（0〜6） */
  from: number;
  to: number;
  before: boolean;
  after: boolean;
}

const startOf = (i: SpanItem): string => (i.start && i.start <= i.due ? i.start : i.due);
/** 字の並び（口の段の置き方と同じ・言葉ごとの並びは使わない） */
const byText = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1);
/** その日に掛かるか */
export const coversDay = (i: SpanItem, ymd: string): boolean => startOf(i) <= ymd && ymd <= i.due;

/** その週に掛かる帯（早く始まる物・長い物が先） */
function barsOf(days: readonly string[], items: readonly SpanItem[]): Bar[] {
  const first = days[0] ?? "";
  const last = days[days.length - 1] ?? "";
  return items
    .filter((i) => startOf(i) <= last && i.due >= first)
    .map((item) => {
      const start = startOf(item);
      return {
        item,
        from: start < first ? 0 : days.indexOf(start),
        to: item.due > last ? days.length - 1 : days.indexOf(item.due),
        before: start < first,
        after: item.due > last,
      };
    })
    .sort((a, b) => a.from - b.from || b.to - a.to || byText(a.item.number, b.item.number));
}

/** 段に置く：前の帯と重ならない一番上の段。置けない帯は rest */
function lanesOf(bars: readonly Bar[], shown: number): { lanes: Bar[][]; rest: Bar[] } {
  return bars.reduce<{ lanes: Bar[][]; rest: Bar[] }>(
    (acc, bar) => {
      const at = acc.lanes.findIndex((lane) => lane.every((b) => b.to < bar.from));
      if (at === -1) return { ...acc, rest: [...acc.rest, bar] };
      return { ...acc, lanes: acc.lanes.map((lane, i) => (i === at ? [...lane, bar] : lane)) };
    },
    { lanes: Array.from({ length: shown }, () => []), rest: [] },
  );
}

function itemAt(bar: Bar | undefined, day: number, lane: number): CalItem {
  if (!bar || bar.from !== day)
    return { number: `lane-${lane}`, title: "", kindColor: bar?.item.kindColor ?? "gray", blank: true };
  const { start: _start, due: _due, ...item } = bar.item;
  return {
    ...item,
    days: bar.to - bar.from + 1,
    ...(bar.before ? { fromBefore: true } : {}),
    ...(bar.after ? { toAfter: true } : {}),
  };
}

/** 月の格子（buildMonthCells の答え）の中身を、開始日〜期限の帯に置き換える */
export function spanCells(
  cells: readonly CalCell[],
  items: readonly SpanItem[],
  shown = CAL_SHOWN,
  /** 日（YYYY-MM-DD）ごとの全部の件数。渡さなければ items がその全部 */
  counts?: Readonly<Record<string, number>>,
): CalCell[] {
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  return weeks.flatMap((week) => {
    const { lanes, rest } = lanesOf(
      barsOf(
        week.map((c) => ymdOfKey(c.key)),
        items,
      ),
      shown,
    );
    return week.map((cell, day) => {
      const on = lanes.map((lane) => lane.find((b) => b.from <= day && day <= b.to));
      // 下の段が空なら場所取りも要らない（上から最後に使う段まで）
      const used = on.reduce((n, b, i) => (b ? i + 1 : n), 0);
      return {
        ...cell,
        items: on.slice(0, used).map((b, lane) => itemAt(b, day, lane)),
        more: counts
          ? Math.max(0, (counts[ymdOfKey(cell.key)] ?? 0) - on.filter(Boolean).length)
          : rest.filter((b) => b.from <= day && day <= b.to).length,
      };
    });
  });
}
