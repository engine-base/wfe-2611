// くり返しの口（K-2022）の答えの型と、DB の関数の答え → 口の答えの確かめ。
//   形は DB の関数 app.ticket_repeat_view・app.ticket_repeat_list が組む（鍵は TicketRepeat＝25・TicketRepeatRow＝12）。
//   ここは「答えが物（配列でない object）か」だけを見て、そのまま渡す（鍵を足さない・落とさない）
export interface TicketRepeatRun {
  id: string;
  slot_at: string;
  state: "started" | "not_started";
  reason: string | null;
  run_ticket: { id: string; number: string; stage_key: string; stage_name: string } | null;
  result: string | null;
  created_at: string;
}
export interface TicketRepeatOrigin {
  ticket_id: string;
  number: string;
  title: string;
  slot_at: string;
  result: string | null;
  report: string | null;
}
export interface TicketRepeatRow {
  ticket_id: string;
  number: string;
  title: string;
  unit: string;
  weekdays: number[];
  month_day: string;
  interval_n: number;
  interval_unit: string;
  time: string;
  paused: boolean;
  next_kind: string;
  next_run_at: string | null;
}
export interface TicketRepeat extends Omit<TicketRepeatRow, "next_kind" | "next_run_at"> {
  on: boolean;
  from_on: string;
  until_on: string | null;
  holiday: string;
  next_kind: string;
  next_run_at: string | null;
  runner_name: string | null;
  version: number;
  can_edit: boolean;
  origin: TicketRepeatOrigin | null;
  runs: TicketRepeatRun[];
  rest_days: string[];
  now_ymd: string;
  now_time: string;
  skill: { id: string; name: string } | null;
}

export type Row = Record<string, unknown>;
export const isRow = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);

/** DB の関数の答えの data → TicketRepeat（物でなければ null＝口は 503 にする） */
export const toTicketRepeat = (v: unknown): TicketRepeat | null =>
  isRow(v) && typeof v["ticket_id"] === "string" ? (v as unknown as TicketRepeat) : null;
