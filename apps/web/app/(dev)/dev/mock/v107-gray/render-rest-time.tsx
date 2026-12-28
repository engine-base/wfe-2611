"use client";
// まだ押せない所の下見（K-2040）：カレンダーの「開始日〜期限」と、ガントのまとめ方「担当者」「マイルストーン」。
//   本番の部品（CalendarGrid・GanttChart・外枠）に見本の値を渡すだけ（口は呼ばない）。今と後で同じチケットを並べる
import { useState } from "react";
import {
  CalendarGrid,
  NoDateTray,
  buildMonthCells,
  buildWeekCells,
  coversDay,
  spanCells,
  type CalendarBasis,
  type CalItem,
  type SpanItem,
} from "@/features/F7/calendar/views";
import { GanttChart, groupRows, type GanttGroupBy, type GanttRow, type GroupKey } from "@/features/F7/gantt/views";
import type { Theme } from "@/lib/theme";
import { usePhone } from "@/lib/use-phone";
import { GANTT_RANGE, GANTT_ROWS } from "../f7/states/gantt-data";
import { STAGES } from "../f7/states/masters";
import { CAL_NO_DATE, Frame, GroupHead, TODAY, cal, groupCrumbs } from "../f7/states/overview";

const NOOP = () => undefined;
const span = (item: CalItem, due: string, start?: string): SpanItem => ({ ...item, due, ...(start ? { start } : {}) });
const ITEMS: readonly SpanItem[] = [
  span(cal("EG-128", "11月分の請求書", "タスク", true), "2026-11-01"),
  span(cal("EG-127", "応募文を出す", "タスク"), "2026-11-02"),
  span(cal("EG-126", "更新の見積を作る", "タスク"), "2026-11-05", "2026-11-03"),
  span(cal("EG-119", "山田様に一次返信", "QA"), "2026-11-05", "2026-11-04"),
  span(cal("EG-129", "契約書の更新版を送る", "課題"), "2026-11-12", "2026-11-06"),
  span(cal("EG-131", "月次レポート", "タスク"), "2026-11-10", "2026-11-09"),
  span(cal("EG-141", "営業定例", "会議"), "2026-11-20"),
  span(cal("EG-143", "12月分の請求準備", "タスク"), "2026-11-25", "2026-11-23"),
  span(cal("EG-145", "11月の締め", "タスク"), "2026-11-30", "2026-11-26"),
];
const MONTH = { year: 2026, month: 11, today: TODAY } as const;
const dayOf = (i: SpanItem): number => Number(i.due.slice(8, 10));
const DUE_CELLS = buildMonthCells({
  ...MONTH,
  byDay: ITEMS.reduce<Record<number, CalItem[]>>((acc, { start: _start, due: _due, ...item }, at) => {
    const day = dayOf(ITEMS[at] as SpanItem);
    return { ...acc, [day]: [...(acc[day] ?? []), item] };
  }, {}),
});
const RANGE_CELLS = spanCells(buildMonthCells({ ...MONTH, byDay: {} }), ITEMS);

/** 「週」の帯（K-2056）：本番の週と同じく、全部の段を出す。スマホは日が縦に並ぶので、掛かる日のそれぞれに出す */
const WEEK_ITEMS: readonly SpanItem[] = ITEMS.map((i) => (i.number === "EG-126" ? { ...i, time: "〜18:00" } : i));
const WEEK_CELLS = spanCells(
  buildWeekCells("2026-11-01", "2026-11-02", () => []),
  WEEK_ITEMS,
  WEEK_ITEMS.length,
);
const WEEK_STACKED = buildWeekCells("2026-11-01", "2026-11-02", (d) =>
  WEEK_ITEMS.filter((i) => coversDay(i, d)).map(({ start: _start, due: _due, ...item }) => item),
);

function WeekScreen({ theme }: { theme: Theme }) {
  const phone = usePhone();
  return (
    <Frame theme={theme} crumbs={groupCrumbs("カレンダー")}>
      <div className="k-root k-list-page">
        <GroupHead view="calendar" />
        <CalendarGrid
          monthLabel="2026年 11/1 〜 11/7"
          span="週"
          basis="開始日〜期限"
          drawn={phone ? "期限" : "開始日〜期限"}
          cells={phone ? WEEK_STACKED : WEEK_CELLS}
          tray={<NoDateTray variant="calendar" items={CAL_NO_DATE} />}
          onSpan={NOOP}
          onBasis={NOOP}
        />
      </div>
    </Frame>
  );
}

function CalendarScreen({ theme, first, live }: { theme: Theme; first: CalendarBasis; live: boolean }) {
  const [basis, setBasis] = useState<CalendarBasis>(first);
  return (
    <Frame theme={theme} crumbs={groupCrumbs("カレンダー")}>
      <div className="k-root k-list-page">
        <GroupHead view="calendar" />
        <CalendarGrid
          monthLabel="2026年 11月"
          span="月"
          basis={basis}
          cells={basis === "期限" ? DUE_CELLS : RANGE_CELLS}
          tray={<NoDateTray variant="calendar" items={CAL_NO_DATE} />}
          {...(live ? { onBasis: setBasis } : {})}
        />
      </div>
    </Frame>
  );
}

const MILESTONE: Readonly<Record<string, GroupKey>> = {
  p1: { id: "m1", name: "保守更新" },
  p2: { id: "m2", name: "11月 締め" },
};
const milestoneOf = (r: GanttRow): GroupKey | null => MILESTONE[r.id] ?? MILESTONE[r.parentId ?? ""] ?? null;
const ownerOf = (r: GanttRow): GroupKey | null => (r.owner ? { id: r.owner, name: r.owner } : null);
/** 見本：1 枚だけ担当者を外して「担当者なし」も見せる */
const ROWS: readonly GanttRow[] = GANTT_ROWS.map((r) => (r.id === "t3" ? { ...r, owner: "" } : r));
const ROWS_OF: Readonly<Record<GanttGroupBy, readonly GanttRow[]>> = {
  親子: ROWS,
  担当者: groupRows(ROWS, ownerOf, "担当者なし"),
  マイルストーン: groupRows(ROWS, milestoneOf, "マイルストーンなし"),
};

function GanttScreen({ theme, first, live }: { theme: Theme; first: GanttGroupBy; live: boolean }) {
  const [by, setBy] = useState<GanttGroupBy>(first);
  return (
    <Frame theme={theme} crumbs={groupCrumbs("ガント")}>
      <div className="k-root k-list-page">
        <GroupHead view="gantt" />
        <GanttChart
          key={by}
          rows={ROWS_OF[by]}
          stages={STAGES}
          scale="day"
          range={GANTT_RANGE}
          today={TODAY}
          groupBy={by}
          noDateCount={0}
          onScale={NOOP}
          {...(live ? { onGroupBy: setBy } : {})}
        />
      </div>
    </Frame>
  );
}

export const REST_TIME_VIEWS = {
  "v107-rest-calendar-now": ({ theme }: { theme: Theme }) => <CalendarScreen theme={theme} first="期限" live={false} />,
  "v107-rest-calendar-span": ({ theme }: { theme: Theme }) => (
    <CalendarScreen theme={theme} first="開始日〜期限" live />
  ),
  "v107-week-span": ({ theme }: { theme: Theme }) => <WeekScreen theme={theme} />,
  "v107-rest-gantt-now": ({ theme }: { theme: Theme }) => <GanttScreen theme={theme} first="親子" live={false} />,
  "v107-rest-gantt-owner": ({ theme }: { theme: Theme }) => <GanttScreen theme={theme} first="担当者" live />,
  "v107-rest-gantt-milestone": ({ theme }: { theme: Theme }) => (
    <GanttScreen theme={theme} first="マイルストーン" live />
  ),
};
