// タスク /tasks の下絵（K-2001）。見た目だけの部品（views.tsx・others.tsx）に仮の値（sample*.ts）を渡すだけ。
//   押したら次が出る所（小窓を開く・閉じる・終わりにする・日を替える・押した後の知らせ）は入れ物 flow.tsx が持つ
//   前の「今日」の画面はここにまとめた（朝・夕方・承認待ち・昨日の会話）。スマホ幅（1023 以下）は 一覧 → 行を押すと中身 →「一覧へ」
import type { V2Screen } from "@/features/V2/types";
import { TasksDigestView, TasksEmptyView, TasksNoAccessView } from "./others";
import { TasksQueueView, TasksSetupView } from "./others";
import { TASKS, TASKS_ADD, TASKS_APPROVAL, TASKS_APPROVAL_DETAIL } from "./sample-day";
import { TASKS_BOARD, TASKS_DATE, TASKS_DATE_OPEN, TASKS_DETAIL } from "./sample-day";
import { TASKS_DIGEST, TASKS_EVENING, TASKS_EVENING_DETAIL } from "./sample-day";
import { TASKS_FINISHED, TASKS_GANTT, TASKS_HANDOVER, TASKS_HOOKED } from "./sample-day";
import { TASKS_MORNING, TASKS_MORNING_DETAIL, TASKS_STOPPED, TASKS_STOPPED_DETAIL } from "./sample-day";
import { TASKS_BLOCKED, TASKS_EMPTY_BODY, TASKS_MEMBER } from "./sample-more";
import { TASKS_ORPHAN, TASKS_POOL, TASKS_SETUP_BODY } from "./sample-more";
import { TaskActs, TasksFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "tasks",
  frame: "work",
  crumbs: [{ label: "タスク" }],
  states: [
    {
      key: "default",
      label: "リスト（日中・今日のタスクの 1 件を開いている）",
      render: () => <TasksFlow key="TASKS" init={TASKS} />,
    },
    {
      key: "approval",
      label: "リスト：承認待ちの行を開いた所",
      render: () => <TasksFlow key="TASKS_APPROVAL" init={TASKS_APPROVAL} />,
    },
    {
      key: "date",
      label: "リスト：別の日を選んだ所（9/11）",
      render: () => <TasksFlow key="TASKS_DATE" init={TASKS_DATE} />,
    },
    {
      key: "date-open",
      label: "リスト：日を選ぶカレンダーを開いた所",
      render: () => <TasksFlow key="TASKS_DATE_OPEN" init={TASKS_DATE_OPEN} />,
    },
    {
      key: "morning",
      label: "朝：候補から今日のタスクを決める",
      render: () => <TasksFlow key="TASKS_MORNING" init={TASKS_MORNING} />,
    },
    {
      key: "evening",
      label: "夕方：残りを整理する",
      render: () => <TasksFlow key="TASKS_EVENING" init={TASKS_EVENING} />,
    },
    {
      key: "digest",
      label: "昨日の会話をまとめた",
      render: () => (
        <TaskActs>
          <TasksDigestView {...TASKS_DIGEST} />
        </TaskActs>
      ),
    },
    {
      key: "board",
      label: "カンバン（列は状態の一覧から）",
      render: () => <TasksFlow key="TASKS_BOARD" init={TASKS_BOARD} />,
    },
    {
      key: "gantt",
      label: "ガント（チケットのガントと同じ部品）",
      render: () => <TasksFlow key="TASKS_GANTT" init={TASKS_GANTT} />,
    },
    {
      key: "blocked",
      label: "詰まっている",
      render: () => (
        <TaskActs>
          <TasksQueueView {...TASKS_BLOCKED} />
        </TaskActs>
      ),
    },
    { key: "add", label: "足す（小窓を開いた形）", render: () => <TasksFlow key="TASKS_ADD" init={TASKS_ADD} /> },
    {
      key: "handover",
      label: "引き継いでもらう（小窓を開いた形）",
      render: () => <TasksFlow key="TASKS_HANDOVER" init={TASKS_HANDOVER} />,
    },
    {
      key: "finished",
      label: "終わりにした直後",
      render: () => <TasksFlow key="TASKS_FINISHED" init={TASKS_FINISHED} />,
    },
    {
      key: "pool",
      label: "引き継げる仕事",
      render: () => (
        <TaskActs>
          <TasksQueueView {...TASKS_POOL} />
        </TaskActs>
      ),
    },
    {
      key: "orphan",
      label: "行き先のないタスク",
      render: () => (
        <TaskActs>
          <TasksQueueView {...TASKS_ORPHAN} />
        </TaskActs>
      ),
    },
    {
      key: "member",
      label: "担当者の見え方（配られた分だけ）",
      render: () => (
        <TaskActs>
          <TasksQueueView {...TASKS_MEMBER} />
        </TaskActs>
      ),
    },
    {
      key: "empty",
      label: "まだ 1 件も無い（本番のデータが入る前）",
      render: () => <TasksEmptyView body={TASKS_EMPTY_BODY} />,
    },
    {
      key: "setup",
      label: "はじめの設定の前（AI もデータもまだ無い）",
      render: () => <TasksSetupView body={TASKS_SETUP_BODY} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている（右の詳細に「このスキルは止まっています。運営が直しています」）",
      render: () => <TasksFlow key="TASKS_STOPPED" init={TASKS_STOPPED} />,
    },
    {
      key: "hooked",
      label:
        "運営のフックで止まっている（右の詳細に「運営の決まりで止まっています（22:00〜7:00 は外に出しません）。7:00 に続きを実行します」）",
      render: () => <TasksFlow key="TASKS_HOOKED" init={TASKS_HOOKED} />,
    },
    { key: "noaccess", label: "閲覧のみの人が開いた（見られない）", render: () => <TasksNoAccessView /> },
    {
      key: "detail",
      label: "スマホ幅：行を押して中身を開いた所",
      render: () => <TasksFlow key="TASKS_DETAIL" init={TASKS_DETAIL} />,
    },
    {
      key: "stopped-detail",
      label: "スマホ幅：止まっている行を押して中身を開いた所",
      render: () => <TasksFlow key="TASKS_STOPPED_DETAIL" init={TASKS_STOPPED_DETAIL} />,
    },
    {
      key: "approval-detail",
      label: "スマホ幅：承認待ちの行を押して中身を開いた所",
      render: () => <TasksFlow key="TASKS_APPROVAL_DETAIL" init={TASKS_APPROVAL_DETAIL} />,
    },
    {
      key: "morning-detail",
      label: "スマホ幅：行を押して中身を開いた所（朝）",
      render: () => <TasksFlow key="TASKS_MORNING_DETAIL" init={TASKS_MORNING_DETAIL} />,
    },
    {
      key: "evening-detail",
      label: "スマホ幅：行を押して中身を開いた所（夕方）",
      render: () => <TasksFlow key="TASKS_EVENING_DETAIL" init={TASKS_EVENING_DETAIL} />,
    },
  ],
};
