"use client";
// 一覧の期限のセルの印の下絵の描き手（K-1956・Kaname の中のチケット DEV-85）：本番の表（ListTable の行のセル cellOf）に見本の行を渡すだけ（口は呼ばない）。
//   今の時刻は 2026-12-06 12:00（日本時間）に固定して差し込み口 DueMarkSlot に渡す
import type { ReactNode } from "react";
import { LateMark } from "@/features/F7/due/due-mark";
import { DueMarkSlot } from "@/features/F7/due/due-mark-slot";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";

const NOW = Date.parse("2026-12-06T03:00:00Z");
const TODO = { id: "s1", key: "todo", name: "未着手", color_key: "gray" };
const DONE = { id: "s9", key: "done", name: "完了", color_key: "green" };

const row = (n: number, title: string, due_on: string, o: Partial<ListItem> = {}): ListItem => ({
  id: `0193c5a0-0000-7000-8000-00000000010${n}`,
  number: `EG-10${n}`,
  title,
  kind: null,
  stage: TODO,
  assignee: null,
  delegated_to_clone: false,
  due_on,
  overdue: false,
  updated_at: "2026-12-05T00:00:00Z",
  ...o,
});

const ROWS: readonly ListItem[] = [
  row(1, "期限切れ", "2026-12-01", { overdue: true }),
  row(2, "今日が期限", "2026-12-06"),
  row(3, "明日が期限", "2026-12-07"),
  row(4, "あさってが期限", "2026-12-08"),
  row(5, "3 日先が期限", "2026-12-09"),
  row(6, "明日が期限・終わっている", "2026-12-07", { stage: DONE }),
];

const mmdd = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;

export function DueSoon(): ReactNode {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-due-soon-state">
      <header className="k-page-head">
        <h1 id="mock-v107-due-soon-state">チケットの一覧：期限のセルの印</h1>
      </header>
      <table className="k-table" aria-label="期限のセルの印">
        <thead>
          <tr>
            <th scope="col">番号</th>
            <th scope="col">題名</th>
            <th scope="col">期限</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.id} data-ticket={r.number}>
              <td>{r.number}</td>
              <td>{r.title}</td>
              <td data-late={r.overdue || undefined}>
                {mmdd(r.due_on ?? "")}
                <DueMarkSlot row={r} now={NOW}>
                  {r.overdue ? <LateMark /> : null}
                </DueMarkSlot>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
