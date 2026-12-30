"use client";
// グレー表示の直しの下絵の描き手（K-1960・K-1961 と、案 K-1962・K-1963）：本番の部品に見本の値を渡すだけ（口は呼ばない）。
//   使った量の字は本番と同じ関数 meterOf（features/F3/connect-pc/usage-text.ts）で作る。時刻は 2026-12-06 12:00（日本時間）に固定
import type { ComponentType, ReactNode } from "react";
import { colorOf } from "@/components/k";
import { MemberUsageDialog } from "@/features/F10/member/usage-dialog";
import "@/features/F3/connect-pc/connect-pc.css";
import { UsageMeters } from "@/features/F3/connect-pc/pc-cards";
import { meterOf } from "@/features/F3/connect-pc/usage-text";
import {
  CalendarGrid,
  DayDialog,
  buildMonthCells,
  type CalCell,
  type CalItem,
  type DayItem,
} from "@/features/F7/calendar/views";
import type { Theme } from "@/lib/theme";
import { AiAsk } from "./render-ai-ask";
import { AI_LINK_VIEWS } from "./render-ai-link";
import { DueSoon } from "./render-due-soon";
import { Follow } from "./render-follow";
import { ListSideLinks } from "./render-list-side";
import { LogOps } from "./render-log-ops";
import { OverviewAmounts, OverviewAmountsNone } from "./render-overview-amounts";
import { PcSettings } from "./render-pc-settings";
import { DueTime } from "./render-due-time";
import { SignalDays } from "./render-signals";
import { StuckMarks } from "./render-stuck";
import { DOCK_VIEWS } from "./render-dock";
import { FILE_VIEWS } from "./render-files";
import { TALK_VIEWS } from "./render-talk";
import { RunLogFilter } from "./render-run-log";
import { ARTIFACT_DATA_VIEWS } from "./render-artifact-data";
import { DECIDE_VIEWS } from "./render-decide";
import { REST_LIST_VIEWS } from "./render-rest-list";
import { REST_ROOM_VIEWS } from "./render-rest-room";
import { REST_TIME_VIEWS } from "./render-rest-time";
import { memberViews } from "./render-rest-member";
import { WORDS_VIEWS } from "./render-words";

const NOW = "2026-12-06T03:00:00Z";
const TODO = { id: "s1", key: "todo", name: "未着手", color_key: "gray" };
const CHECKING = { id: "s3", key: "checking", name: "確認中", color_key: "violet" };
const TASK = { name: "タスク", color_key: "teal" };
const BILL = { name: "請求", color_key: "brown" };

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-gray-state">
      <header className="k-page-head">
        <h1 id="mock-v107-gray-state">{title}</h1>
      </header>
      {children}
    </main>
  );
}

const meter = (percent: number, resets_at: string | null) => meterOf({ percent, resets_at, observed_at: NOW }, NOW);

function UsageValues() {
  return (
    <Frame title="PC と使った量：使った量">
      <UsageMeters usage={{ five_hour: meter(32, "2026-12-06T05:10:00Z"), week: meter(41, "2026-12-10T00:00:00Z") }} />
    </Frame>
  );
}

function UsageOver() {
  return (
    <Frame title="PC と使った量：枠を超えた">
      <UsageMeters usage={{ five_hour: meter(120, "2026-12-06T05:10:00Z"), week: null }} />
    </Frame>
  );
}

const dayRow = (number: string, title: string, kind: typeof TASK, stage: typeof TODO): DayItem => ({
  number,
  title,
  kind: kind.name,
  kindColor: colorOf(kind),
  stage: stage.name,
  stageColor: colorOf(stage),
  owner: "鈴木",
});
const DAY_ROWS: readonly DayItem[] = [
  dayRow("EG-126", "更新の見積を作る", TASK, CHECKING),
  dayRow("EG-131", "請求の締め", BILL, TODO),
];

function DayCreate() {
  return (
    <Frame title="カレンダーの日の小窓：この日が期限のチケットを作る">
      <DayDialog open title="11/5（木）" items={DAY_ROWS} create={{ onCreate: () => undefined }} />
    </Frame>
  );
}

const cal = (number: string, title: string, kind: typeof TASK, late = false): CalItem => ({
  number,
  title,
  kindColor: colorOf(kind),
  ...(late ? { late } : {}),
});
/** 11/1（日）〜 11/7（土）の週。週はその日の全部を出す（月の格子は 2 件まで） */
const WEEK_ITEMS: Readonly<Record<number, readonly CalItem[]>> = {
  1: [cal("EG-128", "11月分の請求書を送る", BILL, true)],
  2: [
    cal("EG-101", "山田様に一次返信", TASK),
    cal("EG-102", "見積の条件を確かめる", TASK),
    cal("EG-103", "10月分の経費をまとめる", BILL),
    cal("EG-104", "週次の報告を書く", TASK),
  ],
  5: [cal("EG-126", "更新の見積を作る", TASK), cal("EG-131", "請求の締め", BILL)],
  6: [cal("EG-108", "契約書の更新版を送る", TASK)],
};
const WEEK: readonly CalCell[] = buildMonthCells({ year: 2026, month: 11, today: new Date(2026, 10, 2), byDay: {} })
  .slice(0, 7)
  .map((c, i) => ({ ...c, items: WEEK_ITEMS[i + 1] ?? [], more: 0 }));

function CalendarWeek() {
  return (
    <Frame title="案：カレンダーの「週」">
      <CalendarGrid monthLabel="2026年 11/1 〜 11/7" span="週" onSpan={() => undefined} basis="期限" cells={WEEK} />
    </Frame>
  );
}

/** 1 人の使った量の小窓（K-1963）。メンバーの 1 人の画面の「詳しく」からも同じ物を開く（K-2040） */
function UsageDialog({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <MemberUsageDialog
      short="鈴木"
      at="最後に届いた値 ・ 12/06 12:00"
      view={{ five_hour: meter(64, "2026-12-06T05:10:00Z"), week: null }}
      {...(onOpenChange ? { onOpenChange } : {})}
    />
  );
}

function MemberUsage() {
  return (
    <Frame title="案：メンバーの「詳しく」（使った量）">
      <UsageDialog />
    </Frame>
  );
}

const VIEWS: Readonly<Record<string, ComponentType<{ theme: Theme }>>> = {
  "v107-gray-usage": UsageValues,
  "v107-gray-usage-over": UsageOver,
  "v107-gray-day-create": DayCreate,
  "v107-gray-calendar-week": CalendarWeek,
  "v107-gray-member-usage": MemberUsage,
  "v107-run-log-filter": RunLogFilter,
  "v107-due-soon": DueSoon,
  "v107-pc-settings": PcSettings,
  "v107-list-side": ListSideLinks,
  "v107-signals": SignalDays,
  "v107-stuck": StuckMarks,
  "v107-due-time": DueTime,
  "v107-follow": Follow,
  "v107-log-ops": LogOps,
  "v107-overview-amounts": OverviewAmounts,
  "v107-overview-amounts-none": OverviewAmountsNone,
  "v107-ai-ask": AiAsk,
  ...AI_LINK_VIEWS,
  ...REST_LIST_VIEWS,
  ...REST_TIME_VIEWS,
  ...REST_ROOM_VIEWS,
  ...TALK_VIEWS,
  ...DOCK_VIEWS,
  ...DECIDE_VIEWS,
  ...ARTIFACT_DATA_VIEWS,
  ...WORDS_VIEWS,
  ...FILE_VIEWS,
  ...memberViews(UsageDialog),
};

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const View = VIEWS[id];
  return View ? <View theme={theme} /> : <p>この状態はまだありません：{id}</p>;
}
