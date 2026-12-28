// チケットの「カンバン」の下絵の仮の値（K-2050）。状態の一覧は、会社が名前・色・並びを決める物の見本
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import type { BoardStage } from "./board-data";

export const TODAY = "2026-09-09";

const stage = (id: string, name: string, key: string | null, color_key: string, position: number): BoardStage => ({
  id,
  name,
  key,
  color_key,
  position,
});
const TODO = stage("todo", "未着手", "todo", "gray", 1);
const DOING = stage("doing", "作業中", "doing", "indigo", 2);
const HOLD = stage("hold", "保留", "hold", "plum", 3);
const CHECKING = stage("checking", "確認中", "checking", "violet", 4);
const REVIEW = stage("review", "社内レビュー", null, "coral", 5);
const APPROVAL = stage("approval", "承認待ち", "awaiting_approval", "amber", 6);
const RUNNING = stage("running", "実行中", "running", "teal", 7);
const DONE = stage("done", "完了", "done", "sage", 8);
export const STAGES: readonly BoardStage[] = [TODO, DOING, HOLD, CHECKING, REVIEW, APPROVAL, RUNNING, DONE];

const TAKA = { id: "taka", display_name: "高本 聖斗" };
const SATO = { id: "sato", display_name: "佐藤 花子" };
const SUZUKI = { id: "suzuki", display_name: "鈴木 一郎" };

const row = (n: number, title: string, at: BoardStage, o: Partial<ListItem> = {}): ListItem => ({
  id: `t-${n}`,
  number: `EG-${n}`,
  title,
  kind: null,
  stage: { id: at.id, name: at.name, key: at.key, color_key: at.color_key },
  assignee: TAKA,
  delegated_to_clone: false,
  due_on: null,
  overdue: false,
  updated_at: "2026-09-09T00:00:00Z",
  ...o,
});

export const ROWS: readonly ListItem[] = [
  row(201, "ENGINE BASE の見積もりを送る", TODO, { due_on: "2026-09-08", overdue: true }),
  row(202, "9 月の請求書をまとめる", TODO, { due_on: TODAY, due_time: "17:00", assignee: SATO }),
  row(203, "契約書のひな形を直す", TODO, {
    handed: { id: "h-1", from: { id: "tanaka", display_name: "田中" } },
  }),
  row(204, "導入の手順をナレッジに書く", DOING, { due_on: "2026-09-10", delegated_to_clone: true }),
  row(205, "定例の議事録を整える", DOING, { due_on: "2026-09-12", assignee: SUZUKI }),
  row(206, "先方の回答を待って納期を決める", HOLD, {
    stuck: { by: "hold", reason: null, days: 7 },
    assignee: SATO,
  }),
  row(207, "提案書の数字を確かめる", CHECKING, { due_on: "2026-09-11" }),
  row(208, "値引きの条件を決める", APPROVAL, { due_on: TODAY }),
  row(209, "問い合わせの返信を下書きする", RUNNING, { delegated_to_clone: true }),
  row(210, "8 月の入金を照らし合わせる", DONE, { due_on: "2026-09-05", assignee: SUZUKI }),
];
