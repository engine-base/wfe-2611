"use client";
// 実行の記録の小窓の下絵の描き手（K-1955・Kaname の中のチケット DEV-84）：本番の部品 RunLogDialog に見本の値を渡すだけ（口は呼ばない）
import type { ReactNode } from "react";
import "@/features/F5/delegate/delegate.css";
import { RunLogDialog } from "@/features/F5/delegate/run-log";
import type { RunView } from "@/features/F5/delegate/use-run";

const TICKET = "0193c5a0-0000-7000-8000-0000000d0001";
const run = (n: number, status: string, name: string, started_at: string): RunView => ({
  id: `0193c5a0-0000-7000-8000-0000000e010${n}`,
  ticket_id: TICKET,
  phase: "make",
  status,
  by: { member_id: `0193c5a0-0000-7000-8000-0000000a000${n}`, display_name: name },
  pc: "live",
  silent: false,
  last_event_at: null,
  progress: null,
  stopped_reason: null,
  return_reason: null,
  started_at,
  finished_at: null,
  checks: null,
});

/** 新しい順：動いている 1・通った 1・止まった 1・やめた 1 */
const RUNS: RunView[] = [
  run(4, "running", "高本", "2026-12-06T02:00:00Z"),
  run(3, "done", "高本", "2026-12-05T02:00:00Z"),
  run(2, "stopped", "鈴木", "2026-12-04T02:00:00Z"),
  run(1, "cancelled", "高本", "2026-12-03T02:00:00Z"),
];

const noop = () => undefined;

export function RunLogFilter(): ReactNode {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-run-log-state">
      <header className="k-page-head">
        <h1 id="mock-v107-run-log-state">チケットの詳細：実行の記録</h1>
      </header>
      <RunLogDialog runs={RUNS} open onOpenChange={noop} />
    </main>
  );
}
