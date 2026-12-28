"use client";
// 一覧の差し込み口：表の期限セルの印（K-600 が入れた・K-1956 が本物にした）。list-table.tsx の期限セルの炎を包む。
//   期限切れの炎（children）はそのまま返し、期限切れでない行には「期限間近」の印を足す：
//   会社の決めた日数（設定の「期限間近」・K-1957）以内かは一覧の口が決める（行の due_soon・K-1965）。鍵の無い前の形の答えだけ、2 日以内をここで数える。
//   詰まっている行（行の stuck）には「詰まっています」と理由の 1 行も足す（K-1965）。口は呼ばない（一覧の行の値だけで決める）
import type { ReactNode } from "react";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import "./due.css";
import { DueMark, StuckMark } from "./due-mark";
import { stuckOf, stuckText } from "./stuck";

/** この区画が本物になったか（K-1956 が true にした） */
export const READY: boolean = true;

const JST_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 答えに due_soon が無いときの、期限間近の印を出す日数（今日を 0 として、この日数まで） */
export const SOON_DAYS = 2;

const labelOf = (days: number): string => (days === 0 ? "今日まで" : `あと ${days} 日`);
/** 期限間近の印の字（出さない行は null）：今日＝「今日まで」・その先＝「あと N 日」 */
export function soonLabel(
  row: Pick<ListItem, "due_on" | "overdue" | "stage" | "due_soon">,
  now: number,
): string | null {
  if (row.due_soon !== undefined) return row.due_soon === null ? null : labelOf(row.due_soon);
  if (row.overdue || !row.due_on || row.stage?.key === "done") return null;
  const today = new Date(now + JST_MS).toISOString().slice(0, 10);
  const due = Date.parse(`${row.due_on.slice(0, 10)}T00:00:00Z`);
  const days = Math.round((due - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
  if (!Number.isFinite(days) || days < 0 || days > SOON_DAYS) return null;
  return labelOf(days);
}

export interface DueMarkSlotProps {
  row: ListItem;
  /** 今の時刻（下絵が止めた時刻を渡す。無ければ今） */
  now?: number;
  children?: ReactNode;
}

export function DueMarkSlot({ row, now, children }: DueMarkSlotProps) {
  const label = soonLabel(row, now ?? Date.now());
  const stuck = stuckOf(row.stuck);
  return (
    <>
      {children}
      {label ? <DueMark kind="soon" label={label} /> : null}
      {stuck ? <StuckMark reason={stuckText(stuck)} /> : null}
    </>
  );
}
