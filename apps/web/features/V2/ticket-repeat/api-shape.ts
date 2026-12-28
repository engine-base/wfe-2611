// チケットのくり返しの口の答え ⇄ 画面の決まり（rule.ts の RepeatRule）の形の変換（K-2022）。純粋な関数だけ（口は呼ばない・時計は読まない）。
//   口の形は 05_flow/screen_api.d/K-2022.py（TicketRepeat＝鍵 25・TicketRepeatRow＝鍵 12・TicketRepeatInput）。
//   画面は入れた字のまま持ち（「６：００」）、送る時に半角の決まった形（06:00）にそろえる
import type { KOption } from "@/components/k";
import {
  hasErrors,
  normalize,
  parseCount,
  parseTime,
  ruleErrors,
  ruleText,
  type HolidayRule,
  type IntervalUnit,
  type RepeatRule,
  type RepeatUnit,
} from "./rule";

/** これまで動いた 1 回（鍵 7） */
export interface TicketRepeatRunApi {
  id: string;
  slot_at: string;
  state: "started" | "not_started";
  reason: string | null;
  run_ticket: { id: string; number: string; stage_key: string; stage_name: string } | null;
  result: string | null;
  created_at: string;
}
/** 動いた回のチケットが指す元（鍵 6） */
export interface TicketRepeatOriginApi {
  ticket_id: string;
  number: string;
  title: string;
  slot_at: string;
  result: string | null;
  report: string | null;
}
/** 一覧の印の 1 行（鍵 12） */
export interface TicketRepeatRow {
  ticket_id: string;
  number: string;
  title: string;
  paused: boolean;
  unit: string;
  weekdays: readonly number[];
  month_day: string;
  interval_n: number;
  interval_unit: string;
  time: string;
  next_kind: string;
  next_run_at: string | null;
}
/** 読む口・書く口の答え（鍵 25） */
export interface TicketRepeatApi extends TicketRepeatRow {
  on: boolean;
  from_on: string;
  until_on: string | null;
  holiday: string;
  runner_name: string | null;
  version: number;
  can_edit: boolean;
  origin: TicketRepeatOriginApi | null;
  runs: readonly TicketRepeatRunApi[];
  rest_days: readonly string[];
  now_ymd: string;
  now_time: string;
  skill: { id: string; name: string } | null;
}
/** 決める口に送る体（on false は on と version だけ） */
export type TicketRepeatBody =
  | { on: false; version: number }
  | {
      on: true;
      version: number;
      unit: RepeatUnit;
      weekdays: number[];
      month_day: string;
      interval_n: number;
      interval_unit: IntervalUnit;
      time: string;
      from_on: string;
      until_on: string | null;
      holiday: HolidayRule;
    };
/** スキルの一覧の口（listMySkills）の行のうち、ここで使う鍵 */
export interface SkillChoice {
  id: string;
  name: string;
  workspace_off: boolean;
}

const UNITS: readonly RepeatUnit[] = ["daily", "weekly", "monthly", "interval"];
const INTERVAL_UNITS: readonly IntervalUnit[] = ["day", "week"];
const HOLIDAYS: readonly HolidayRule[] = ["run", "prev", "next", "skip"];
/** 間隔の上限（口の決まりと同じ：日は 365・週は 52） */
const INTERVAL_MAX: Readonly<Record<IntervalUnit, number>> = { day: 365, week: 52 };
/** 日本時間は UTC より 9 時間進む */
const JST_MS = 9 * 60 * 60 * 1000;
/** 使うスキルの「使わない」の値 */
export const SKILL_NONE = "none";

const oneOf = <T extends string>(keys: readonly T[], v: unknown, fallback: T): T =>
  keys.find((k) => k === v) ?? fallback;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 口の答えが、画面が読む形か（鍵の型だけを見る。値域は口が守る） */
export function isRepeatApi(v: unknown): v is TicketRepeatApi {
  if (!isObject(v)) return false;
  return (
    typeof v["ticket_id"] === "string" &&
    typeof v["number"] === "string" &&
    typeof v["title"] === "string" &&
    typeof v["on"] === "boolean" &&
    typeof v["paused"] === "boolean" &&
    Array.isArray(v["weekdays"]) &&
    typeof v["time"] === "string" &&
    typeof v["from_on"] === "string" &&
    typeof v["version"] === "number" &&
    typeof v["can_edit"] === "boolean" &&
    Array.isArray(v["runs"]) &&
    Array.isArray(v["rest_days"]) &&
    typeof v["now_ymd"] === "string" &&
    typeof v["now_time"] === "string"
  );
}
export const isRepeatRow = (v: unknown): v is TicketRepeatRow =>
  isObject(v) && typeof v["ticket_id"] === "string" && typeof v["time"] === "string" && Array.isArray(v["weekdays"]);
export const isSkillChoice = (v: unknown): v is SkillChoice =>
  isObject(v) && typeof v["id"] === "string" && typeof v["name"] === "string";

/** 口の答え → 画面の決まり。time は頭の 0 を落とし（06:00 → 6:00）、interval_n は字。一覧の行は on が真 */
export function toRule(api: TicketRepeatApi | TicketRepeatRow): RepeatRule {
  const full = "on" in api ? api : null;
  return {
    on: full ? full.on : true,
    paused: api.paused,
    unit: oneOf(UNITS, api.unit, "daily"),
    weekdays: [...api.weekdays],
    monthDay: api.month_day,
    intervalN: String(api.interval_n),
    intervalUnit: oneOf(INTERVAL_UNITS, api.interval_unit, "day"),
    time: api.time.replace(/^0/, ""),
    from: full ? full.from_on : "",
    until: full ? full.until_on : null,
    holiday: oneOf(HOLIDAYS, full?.holiday, "run"),
  };
}

/** 画面の決まり → 送る体。誤りの在る決まりは null（送らない）。on false は on と version だけ */
export function toBody(rule: RepeatRule, version: number): TicketRepeatBody | null {
  if (!rule.on) return { on: false, version };
  if (hasErrors(ruleErrors(rule))) return null;
  const time = parseTime(rule.time);
  if (time === null) return null;
  return {
    on: true,
    version,
    unit: rule.unit,
    weekdays: [...rule.weekdays].sort((a, b) => a - b),
    month_day: rule.monthDay,
    // 決まった間隔でない時は使わない欄。読めない字は 1 で送る
    interval_n: parseCount(rule.intervalN, INTERVAL_MAX[rule.intervalUnit]) ?? 1,
    interval_unit: rule.intervalUnit,
    time,
    from_on: rule.from,
    until_on: rule.until,
    holiday: rule.holiday,
  };
}

/** 動かせなかった訳の字 */
function reasonText(reason: string | null): string {
  if (reason === "NO_PC") return "PC がつながっていません";
  if (reason === "FORBIDDEN") return "動かす人がこのチケットを書けません";
  return "AI に任せられませんでした";
}
/** これまで動いた 1 回の字：任せられた回は回のチケットの段の名前（結果が在れば足す）、任せられなかった回は訳つき */
export function runText(run: Pick<TicketRepeatRunApi, "state" | "reason" | "run_ticket" | "result">): string {
  if (run.state === "not_started") return `動かせませんでした（${reasonText(run.reason)}）`;
  if (!run.run_ticket) return "動きました";
  return run.result ? `${run.run_ticket.stage_name} ・ ${run.result}` : run.run_ticket.stage_name;
}

/** UTC の時刻 → 日本時間の日と時刻（読めない字は空） */
export function slotParts(iso: string): { ymd: string; time: string } {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return { ymd: "", time: "" };
  const [ymd = "", rest = ""] = new Date(at + JST_MS).toISOString().split("T");
  const [h = "00", m = "00"] = rest.split(":");
  return { ymd, time: `${h}:${m}` };
}

/** 一覧の印の字（「毎日 6:00」。止めている行は「（止めています）」を足す） */
export const markText = (row: TicketRepeatRow): string =>
  `${ruleText(toRule(row))}${row.paused ? "（止めています）" : ""}`;

const option = (value: string, name: string): KOption => ({ value, label: name, look: { kind: "plain", name } });
/** 使うスキルの選ぶ中身：先頭は「使わない（人がやる）」、続けて全員に使わせない設定でないスキル。今の値が一覧に無ければ末に足す */
export function skillOptions(items: readonly SkillChoice[], current: { id: string; name: string } | null): KOption[] {
  const shown = items.filter((s) => !s.workspace_off);
  const extra = current && !shown.some((s) => s.id === current.id) ? [current] : [];
  return [
    option(SKILL_NONE, "使わない（人がやる）"),
    ...[...shown, ...extra].map((s) => option(s.id, normalize(s.name))),
  ];
}
