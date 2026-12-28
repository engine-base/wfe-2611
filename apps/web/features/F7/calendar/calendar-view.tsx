"use client";
// カレンダーの画面（K-481・D-125.13）：月の格子・日の小窓・期限が決まっていない右の列・日を動かす（理由が必須・D-151.11）。
//   部品（CalendarGrid・DayDialog・NoDateTray・buildMonthCells）に、一覧の口の答えと動きを渡すだけ。見た目の規則は部品の CSS のまま。
//   日を動かすのは 2 つの道：日の小窓の「日を動かす」（キーボード・スマホも同じ道）と、項目をつかんで日のセルへ落とす。どちらも同じ editor が開く。
//   落とした時点では口に何も送らない（理由を入れて「動かす」を押すと送る）
//   月は日ごとの先の 2 件と件数だけを読み（K-1679）、日の小窓の一覧は開いた時に day-panel.tsx が読む
//   上に一覧と同じ検索条件の帯（FilterBand・K-1446）を置き、帯の欄（URL）と言葉（この見え方の状態・URL に載せない）を月と期限なしの両方の読みに付ける（K-1447・D-128.195）
//   並べる日付（期限／開始日〜期限）・月か週か・見ている日は URL に残す（calendar-pick.ts・K-2056・D-212）。読み直しても同じ所が出る。
//     開始日〜期限：1 枚を開始日から期限までの 1 本の帯にする（calendar-span.ts）。開始日の無い物は期限の日だけ。
//     週：その週の 7 日に、ある物を省かずに全部出す（「ほか N 件」は無い）。とても多い週は続きを「もっと見る」で足す。
//     スマホの週は日が縦に並ぶので、帯は伸ばさず、掛かる日のそれぞれに出す
//   見えるグループかを確かめている間（waiting・K-1672）：月と期限なしの口は始めるが、答えも失敗も出さず渡された形だけを描く（帯のマスタは今までどおり帯を出してから読む）
import { useMemo, useState, type ReactNode } from "react";
import { ErrorState, LoadingBody, colorOf, errorText, PAGE_ERROR } from "@/components/k";
import { BAND_KEYS } from "@/features/F4/ticket-list/band-params";
import { FilterBand, useUrlExtra } from "@/features/F4/ticket-list/filter-band";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import { usePhone } from "@/lib/use-phone";
import { jstToday, type MonthView } from "../due/due-dates";
import { useUrlPick } from "../overview/use-url-pick";
import { ViewEmpty } from "../overview/view-empty";
import { CalendarGrid, type CalendarBasis } from "./calendar-grid";
import {
  CAL_KEYS,
  formatPick,
  monthIn,
  parsePick,
  pickLabel,
  rangeOf,
  stepPick,
  unitPick,
  type CalBasis,
} from "./calendar-pick";
import { coversDay, spanCells, type SpanItem } from "./calendar-span";
import type { DayItem } from "./day-dialog";
import { DayPanel } from "./day-panel";
import { buildMonthCells, buildWeekCells, CAL_SHOWN, ymdOfKey, type CalCell, type CalItem } from "./month";
import { MoreRow } from "./more-row";
import { NoDateTray } from "./no-date-tray";
import { useCalendarData } from "./use-calendar-data";
import { useMoveDue } from "./use-move-due";

export interface CalendarViewProps {
  scopeId: string | null;
  /** チケットを窓で開く（一覧と同じ ① 右の窓・K-1412）。無ければ項目は href で移る */
  onOpen?: (t: PeekTarget) => void;
  /** 見えるグループかを確かめている間だけ、本体の代わりに描く物（K-1672） */
  waiting?: ReactNode;
}

const hrefOf = (r: ListItem) => `/tickets/${encodeURIComponent(r.id)}`;
/** 行 → 格子の項目。色は口の color_key だけで決まる（colorOf・K-1624） */
export const calItem = (r: ListItem): CalItem => ({
  number: r.number,
  title: r.title,
  kindColor: colorOf(r.kind),
  late: r.overdue,
  ...(r.due_time ? { time: r.due_time } : {}),
  href: hrefOf(r),
});
/** 行 → 帯の項目。何日にも掛かる帯の時刻は終わりの時刻と分かる形（「〜18:00」）にする */
export const spanItem = (r: ListItem & { start_on?: string | null }): SpanItem[] => {
  if (!r.due_on) return [];
  const item = calItem(r);
  const long = !!r.start_on && r.start_on < r.due_on;
  return [
    { ...item, ...(long && item.time ? { time: `〜${item.time}` } : {}), start: r.start_on ?? null, due: r.due_on },
  ];
};
/** 行 → 日の小窓の 1 行（種別と状態のタグ） */
export const dayItem = (r: ListItem): DayItem => ({
  number: r.number,
  title: r.title,
  kind: r.kind?.name ?? "",
  kindColor: colorOf(r.kind),
  stage: r.stage?.name ?? "",
  stageColor: colorOf(r.stage),
  owner: r.assignee?.display_name ?? "",
  href: hrefOf(r),
});
const BASIS: Record<CalBasis, CalendarBasis> = { due: "期限", span: "開始日〜期限" };
const dateOf = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));

/** 月の行と件数を、その月の日（1〜）ごとに分ける。行のある日には必ず件数がある */
function byDayOf(
  rows: readonly ListItem[],
  counts: Readonly<Record<string, number>>,
  m: MonthView,
): { byDay: Record<number, CalItem[]>; countByDay: Record<number, number> } {
  const byDay: Record<number, CalItem[]> = {};
  const countByDay: Record<number, number> = {};
  const head = `${m.year}-${String(m.month).padStart(2, "0")}-`;
  for (const r of rows) {
    if (!r.due_on?.startsWith(head)) continue;
    const d = Number(r.due_on.slice(8, 10));
    byDay[d] = [...(byDay[d] ?? []), calItem(r)];
    const n = counts[r.due_on];
    if (n !== undefined) countByDay[d] = n;
  }
  return { byDay, countByDay };
}

export function CalendarView({ scopeId, onOpen, waiting }: CalendarViewProps) {
  const today = jstToday(new Date());
  /** 並べる日付・月か週か・見ている日（URL に残す） */
  const [pick, setPick] = useUrlPick(CAL_KEYS, parsePick, formatPick);
  const month = monthIn(pick, today);
  const week = pick.unit === "week" ? rangeOf(pick, today).from : null;
  const phone = usePhone() === true;
  // 一度格子を出したら、空になっても格子を出したまま（空の画面は最初に開いたときだけ。
  //   月・帯を替えた後も、日を動かしてその月が 0 件になった後も、格子と月の移動を残す）
  const [gridShown, setGridShown] = useState(false);
  /** 帯の欄（URL の問い合わせ・BAND_KEYS だけ） */
  const [band, setBand] = useUrlExtra(BAND_KEYS);
  /** 帯の言葉（この見え方の状態・URL に載せない） */
  const [q, setQ] = useState("");
  /** 開いている日の小窓（YYYY-MM-DD） */
  const [day, setDay] = useState<string | null>(null);
  /** つかんで落とした行（日の小窓の一覧を読み終える前から editor を出す） */
  const [dropped, setDropped] = useState<ListItem | null>(null);
  const query = { scopeId, year: month.year, month: month.month, band, q, basis: pick.by };
  const data = useCalendarData(query, week);
  /** 帯か言葉で絞っている（絞って 0 件なら空の画面にせず格子を出す＝帯をほどけば戻れる） */
  const narrowed = Object.keys(band).length > 0 || q.trim() !== "";

  const monthRows = useMemo(() => (data.month.state === "ok" ? data.month.rows : []), [data.month]);
  const noneRows = useMemo(() => (data.none.state === "ok" ? data.none.rows : []), [data.none]);
  const find = (number: string) =>
    monthRows.find((r) => r.number === number) ?? noneRows.find((r) => r.number === number) ?? null;

  const move = useMoveDue({
    onMoved: (m) => {
      // 期限の無かった行は、読み直しの答えが届くまで新しい期限で出しておく。日のあった行は前の日の小窓から外す
      setDropped((r) => (r && r.id === m.id && m.from === null ? { ...r, due_on: m.to } : null));
      void data.moved(m);
    },
    onStale: ({ from, gone }) => {
      if (gone) setDropped(null);
      data.stale(from);
    },
  });

  const openDay = (ymd: string) => {
    setDropped(null);
    move.cancel();
    setDay(ymd);
  };
  const closeDay = () => {
    move.cancel();
    setDropped(null);
    setDay(null);
  };
  const onMoveOpen = (r: ListItem) => move.open({ id: r.id, number: r.number, due: r.due_on });
  // つかんだ番号は運ぶ物（dataTransfer）に入る。画面で覚える物は無い
  const onDragItem = () => undefined;
  const onDropOn = (cell: CalCell, number: string) => {
    const r = find(number);
    if (!r) return;
    const to = ymdOfKey(cell.key);
    if (r.due_on === to) return;
    move.cancel();
    setDropped(r);
    setDay(r.due_on ?? to);
    move.open({ id: r.id, number: r.number, due: r.due_on }, to);
  };

  // 項目を押したら、番号から読んだ行を引いて窓で開く。日の小窓から開くときは先に日の小窓を閉じる（小窓を 2 つ重ねない・K-1412）
  const openRow = onOpen
    ? (r: ListItem) => {
        closeDay();
        onOpen({ id: r.id, number: r.number, title: r.title });
      }
    : undefined;
  const openItem = openRow
    ? (number: string) => {
        const r = find(number);
        if (r) openRow(r);
      }
    : undefined;

  // 道具の帯の props（読み込み中も読み終わった後も同じ物を渡す・K-1406）
  const tools = {
    monthLabel: pickLabel(pick, today),
    span: week === null ? "月" : "週",
    basis: BASIS[pick.by],
    onPrev: () => setPick(stepPick(pick, -1, today)),
    onNext: () => setPick(stepPick(pick, 1, today)),
    onToday: () => setPick({ ...pick, at: null }),
    onSpan: (s: "月" | "週") => setPick(unitPick(pick, s === "週" ? "week" : "month", today)),
    onBasis: (b: CalendarBasis) => setPick({ ...pick, by: b === BASIS.span ? "span" : "due" }),
    ...(openItem ? { onOpenItem: openItem } : {}),
  } as const;

  // 全部の形（読み込み中・失敗・空・格子）を同じ包みに入れ、帯を上に出したままにする（下絵 calendar-filter の入れ子）。
  //   どの形も同じ木の形（包み＋小窓の置き場）で返す＝形が替わっても帯を作り直さない（打っている言葉の欄の焦点を失わない）
  const framed = (body: ReactNode, dialog: ReactNode = null) => (
    <>
      <div className="k-list-body k-fixed-scroll" data-panes="wide">
        <section className="k-list-main" aria-label="カレンダー">
          <FilterBand where="カレンダー" extra={band} onExtra={setBand} query={q} onQuery={setQ} />
          {body}
        </section>
      </div>
      {dialog}
    </>
  );

  // 待つ間は答えも失敗も出さない（hook を全部呼んだ後に返す＝答えの後も同じ部品のまま・口を読み直さない）
  if (waiting) return waiting;
  if (data.month.state === "error") {
    return framed(<ErrorState code={data.month.code} acts={[data.reloadMonth]} />);
  }
  // 初めて開いた時だけ棒の箱。一度格子を出した後に月を替えた時は、道具の帯・右の列を残して替えた月の空の格子を薄く出す（K-2046）
  const loading = data.month.state === "loading";
  if (!gridShown && (loading || (monthRows.length === 0 && data.none.state === "loading"))) {
    return framed(<CalendarGrid {...tools} cells={[]} content={<LoadingBody shape="table" place="box" />} />);
  }
  // 週・帯・ほかの月を選んで開いたときは、0 件でも格子を出す（選びを替えられるように残す）
  const plain = pick.by === "due" && pick.unit === "month" && pick.at === null;
  if (!gridShown && plain && !narrowed && monthRows.length === 0 && data.none.state === "ok" && noneRows.length === 0) {
    return framed(<ViewEmpty view="calendar" />);
  }
  // 格子を出した印（前の描画の情報を持つ形・次の描画から空の画面に戻さない）
  if (!gridShown) setGridShown(true);

  // 格子は、手元の答えを読んだ並べる日付で描く（替えて待つ間は前の形のまま薄く残す・K-2046）
  const counts = data.month.state === "ok" ? data.month.counts : {};
  const drawn = data.month.state === "ok" ? data.month.basis : pick.by;
  const spans = drawn === "span" ? monthRows.flatMap(spanItem) : [];
  /** スマホの週：日が縦に並ぶので帯にしない */
  const stacked = week !== null && phone;
  const gridCells = (): CalCell[] => {
    if (week !== null) {
      if (drawn === "due")
        return buildWeekCells(week, today, (d) => monthRows.filter((r) => r.due_on === d).map(calItem));
      if (stacked)
        return buildWeekCells(week, today, (d) =>
          spans.filter((i) => coversDay(i, d)).map(({ start: _s, due: _d, ...i }) => i),
        );
      return spanCells(
        buildWeekCells(week, today, () => []),
        spans,
        spans.length,
      );
    }
    const base = {
      year: month.year,
      month: month.month,
      today: dateOf(today),
    };
    if (drawn === "span") return spanCells(buildMonthCells({ ...base, byDay: {} }), spans, CAL_SHOWN, counts);
    return buildMonthCells({ ...base, ...byDayOf(monthRows, counts, month) });
  };
  const cells = gridCells().map((c) => (day && ymdOfKey(c.key) === day ? { ...c, selected: true } : c));

  return framed(
    <CalendarGrid
      {...tools}
      cells={cells}
      drawn={stacked ? "期限" : BASIS[drawn]}
      foot={data.weekMore ? <MoreRow {...data.weekMore} /> : undefined}
      stale={loading || data.monthStale}
      onOpenDay={(c) => openDay(ymdOfKey(c.key))}
      onDragItem={onDragItem}
      onDropOn={onDropOn}
      tray={
        <NoDateTray
          variant="calendar"
          items={noneRows.map((r) => ({ number: r.number, title: r.title }))}
          loading={data.none.state === "loading"}
          stale={data.noneStale}
          more={data.none.state === "ok" && data.none.more}
          onMore={
            data.none.state === "ok" && (data.none.more || data.none.moreError)
              ? { loading: data.none.loadingMore, error: data.none.moreError, onMore: data.moreNone }
              : undefined
          }
          failed={
            data.none.state === "error"
              ? { text: errorText(PAGE_ERROR.loadFailed).title, onRetry: data.reloadNone }
              : undefined
          }
          onDragItem={onDragItem}
        />
      }
    />,
    day ? (
      <DayPanel
        key={day}
        query={query}
        day={day}
        extra={dropped}
        toItem={dayItem}
        move={move}
        onClose={closeDay}
        onMoveOpen={onMoveOpen}
        onOpen={openRow}
      />
    ) : null,
  );
}
