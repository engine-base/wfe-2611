// くり返しの決めと、次に動く日時の計算（K-2007・下絵）。状態を持たない関数だけ：時計は読まず、「今」と休みの日は呼び手が渡す。
//   入れた字（時刻・間隔の数）は打ったまま持ち、ここ（境界）で確かめる：全角の数字と「：」は半角に直してから見る。
//   くり返すチケットが動く時にする事は、チケットの詳細（本文・確認項目・使うスキル）そのまま。ここが持つのは「いつ動くか」だけ

/** くり返し方：毎日／毎週（曜日）／毎月（日にち）／決まった間隔 */
export type RepeatUnit = "daily" | "weekly" | "monthly" | "interval";
/** 決まった間隔の単位：N 日ごと／N 週ごと */
export type IntervalUnit = "day" | "week";
/** 休みの日に当たった回：そのまま動く／前の営業日に動く／次の営業日に動く／その回は飛ばす */
export type HolidayRule = "run" | "prev" | "next" | "skip";
/** 毎月の日にちの「月末」 */
export const MONTH_END = "last";

export interface RepeatRule {
  /** くり返す／くり返さない */
  on: boolean;
  /** 一時的に止めている（決めは残す） */
  paused: boolean;
  unit: RepeatUnit;
  /** 毎週：曜日（0＝日 … 6＝土）。複数選べる */
  weekdays: readonly number[];
  /** 毎月：日にち（"1"〜"31"・月末は MONTH_END）。その月に無い日は月末に動く */
  monthDay: string;
  /** 決まった間隔：入れた字のまま */
  intervalN: string;
  intervalUnit: IntervalUnit;
  /** 何時に：入れた字のまま（「6:00」） */
  time: string;
  /** いつから（YYYY-MM-DD） */
  from: string;
  /** いつまで（YYYY-MM-DD）。null＝終わりなし */
  until: string | null;
  holiday: HolidayRule;
}

/** 下絵の「今」（時計は読まない）。time は HH:MM */
export interface RepeatNow {
  ymd: string;
  time: string;
}

/** 欄ごとの誤りの文（無い欄は正しい） */
export type RuleErrors = Partial<Record<"weekdays" | "interval" | "time" | "from" | "until", string>>;

/** 次に動く日時：切っている／止めている／欄に誤りがある／もう動かない／日時 */
export type NextRun =
  | { kind: "off" }
  | { kind: "paused" }
  | { kind: "invalid" }
  | { kind: "ended" }
  | { kind: "at"; ymd: string; time: string };

const DAY_MS = 86_400_000;
/** 休みの日からずらす日数の上限・次の回を探す日数の上限 */
const SHIFT_MAX = 14;
const SEARCH_DAYS = 800;
const INTERVAL_MAX: Record<IntervalUnit, number> = { day: 365, week: 52 };
const WEEK = ["日", "月", "火", "水", "木", "金", "土"] as const;
/** 曜日を並べる順（月曜から） */
export const WEEK_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
export const weekName = (w: number): string => WEEK[w] ?? "";

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{1,2}):(\d{2})$/;
const COUNT = /^\d{1,3}$/;
const pad = (n: number): string => String(n).padStart(2, "0");

/** 入れた字を比べられる形に：全角の数字・「：」を半角にし、前後の空白を落とす */
export const normalize = (text: string): string => text.normalize("NFKC").trim();

interface DayParts {
  y: number;
  m: number;
  d: number;
  /** 曜日（0＝日） */
  w: number;
}
/** YYYY-MM-DD → 日の通し番号（無い日・形の違う字は null） */
function dayNo(ymd: string): number | null {
  const hit = YMD.exec(ymd);
  if (!hit) return null;
  const y = Number(hit[1]);
  const m = Number(hit[2]);
  const d = Number(hit[3]);
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  return Math.round(at.getTime() / DAY_MS);
}
function partsOf(no: number): DayParts {
  const at = new Date(no * DAY_MS);
  return { y: at.getUTCFullYear(), m: at.getUTCMonth() + 1, d: at.getUTCDate(), w: at.getUTCDay() };
}
function ymdOf(no: number): string {
  const p = partsOf(no);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
const lastDayOf = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 日付に日数を足す（形の違う字はそのまま返す） */
export function addDays(ymd: string, days: number): string {
  const no = dayNo(ymd);
  return no === null ? ymd : ymdOf(no + days);
}

/** 入れた時刻 → HH:MM（読めなければ null）。「６：００」「6:00」「06:00」は同じ */
export function parseTime(text: string): string | null {
  const hit = TIME.exec(normalize(text));
  if (!hit) return null;
  const h = Number(hit[1]);
  const m = Number(hit[2]);
  return h > 23 || m > 59 ? null : `${pad(h)}:${pad(m)}`;
}
/** 入れた数 → 1〜max の整数（読めなければ null）。全角の数字も読む */
export function parseCount(text: string, max: number): number | null {
  const t = normalize(text);
  if (!COUNT.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= max ? n : null;
}
/** 画面に出す時刻（頭の 0 を落とす：06:00 → 6:00） */
const shortTime = (hhmm: string): string => hhmm.replace(/^0/, "");

/** 欄から外れた時に、読めた字を決まった形に直す（読めない字は打ったまま残す） */
export function tidyRule(rule: RepeatRule): Partial<RepeatRule> {
  const time = parseTime(rule.time);
  const count = parseCount(rule.intervalN, INTERVAL_MAX[rule.intervalUnit]);
  return {
    ...(time ? { time: shortTime(time) } : {}),
    ...(count !== null ? { intervalN: String(count) } : {}),
  };
}

/** 境界の確かめ：くり返す時だけ見る（切っている時は欄を畳むので見ない） */
export function ruleErrors(rule: RepeatRule): RuleErrors {
  if (!rule.on) return {};
  const from = dayNo(rule.from);
  const until = rule.until === null ? null : dayNo(rule.until);
  const max = INTERVAL_MAX[rule.intervalUnit];
  return {
    ...(rule.unit === "weekly" && rule.weekdays.length === 0 ? { weekdays: "曜日を 1 つ以上選んでください" } : {}),
    ...(rule.unit === "interval" && parseCount(rule.intervalN, max) === null
      ? { interval: `1〜${max} の数字で入れてください` }
      : {}),
    ...(parseTime(rule.time) === null ? { time: "時刻は 6:00 の形で入れてください（0:00〜23:59）" } : {}),
    ...(from === null ? { from: "いつから の日付を選んでください" } : {}),
    ...(rule.until !== null && (until === null || (from !== null && until < from))
      ? { until: "いつまで は、いつから と同じ日か後の日にしてください" }
      : {}),
  };
}
export const hasErrors = (errors: RuleErrors): boolean => Object.keys(errors).length > 0;

/** 休みの日か：土日と、渡された休みの日（祝日など） */
function isRest(no: number, restDays: readonly string[]): boolean {
  const w = partsOf(no).w;
  return w === 0 || w === 6 || restDays.includes(ymdOf(no));
}
/** 元の日（休みの日の扱いをかける前）に当たるか */
function onBase(rule: RepeatRule, no: number, from: number): boolean {
  const p = partsOf(no);
  switch (rule.unit) {
    case "daily":
      return true;
    case "weekly":
      return rule.weekdays.includes(p.w);
    case "monthly": {
      const last = lastDayOf(p.y, p.m);
      const want = rule.monthDay === MONTH_END ? last : Math.min(Number(rule.monthDay), last);
      return p.d === want;
    }
    case "interval": {
      const count = parseCount(rule.intervalN, INTERVAL_MAX[rule.intervalUnit]);
      if (count === null) return false;
      const span = count * (rule.intervalUnit === "week" ? 7 : 1);
      return no >= from && (no - from) % span === 0;
    }
  }
}
/** 休みの日の扱いをかけた、実際に動く日（飛ばす回は null） */
function shiftRest(holiday: HolidayRule, base: number, rest: (no: number) => boolean): number | null {
  if (holiday === "run" || !rest(base)) return base;
  if (holiday === "skip") return null;
  const step = holiday === "prev" ? -1 : 1;
  let day = base;
  for (let i = 0; i < SHIFT_MAX && rest(day); i += 1) day += step;
  return rest(day) ? null : day;
}

/** 次に動く日時。決めを変えるたびに呼ぶ（同じ入力なら同じ答え） */
export function nextRun(rule: RepeatRule, now: RepeatNow, restDays: readonly string[]): NextRun {
  if (!rule.on) return { kind: "off" };
  if (rule.paused) return { kind: "paused" };
  if (hasErrors(ruleErrors(rule))) return { kind: "invalid" };
  const time = parseTime(rule.time);
  const from = dayNo(rule.from);
  const today = dayNo(now.ymd);
  if (time === null || from === null || today === null) return { kind: "invalid" };
  const until = rule.until === null ? null : dayNo(rule.until);
  const rest = (no: number): boolean => isRest(no, restDays);
  // 「次の営業日に動く」で今日に来る回が在るので、少し前の日から探す
  const start = Math.max(from, today - SHIFT_MAX);
  for (let base = start; base <= start + SEARCH_DAYS; base += 1) {
    if (until !== null && base > until) break;
    if (!onBase(rule, base, from)) continue;
    const day = shiftRest(rule.holiday, base, rest);
    // 前の営業日にずらして「いつから」より前になる回は動かない
    if (day === null || day < from) continue;
    if (day > today || (day === today && time > now.time)) return { kind: "at", ymd: ymdOf(day), time };
  }
  return { kind: "ended" };
}

/** 一覧と行に出す、くり返しの字（「毎日 6:00」「毎週 月・水・金 9:00」「毎月 月末 17:00」「3 日ごと 6:00」） */
export function ruleText(rule: RepeatRule): string {
  const parsed = parseTime(rule.time);
  const time = parsed ? shortTime(parsed) : normalize(rule.time);
  switch (rule.unit) {
    case "daily":
      return `毎日 ${time}`;
    case "weekly": {
      const days = WEEK_ORDER.filter((w) => rule.weekdays.includes(w)).map(weekName);
      return `毎週 ${days.join("・")} ${time}`;
    }
    case "monthly":
      return `毎月 ${rule.monthDay === MONTH_END ? "月末" : `${rule.monthDay}日`} ${time}`;
    case "interval":
      return `${normalize(rule.intervalN)} ${rule.intervalUnit === "week" ? "週" : "日"}ごと ${time}`;
  }
}

/** 日時の字（「明日 12/28（月）6:00」。年が変わる時は年も出す） */
export function whenText(ymd: string, time: string, today: string): string {
  const no = dayNo(ymd);
  if (no === null) return `${ymd} ${shortTime(time)}`;
  const t = dayNo(today);
  const p = partsOf(no);
  const lead = t === null ? "" : no === t ? "今日 " : no === t + 1 ? "明日 " : "";
  const year = t !== null && partsOf(t).y !== p.y ? `${p.y}/` : "";
  return `${lead}${year}${p.m}/${p.d}（${weekName(p.w)}）${shortTime(time)}`;
}

/** 行「次に動く日時」に出す字 */
export function nextText(next: NextRun, today: string): string {
  switch (next.kind) {
    case "off":
      return "くり返しません";
    case "paused":
      return "止めています";
    case "invalid":
      return "上の欄を直すと出ます";
    case "ended":
      return "もう動きません（「いつまで」を過ぎています）";
    case "at":
      return whenText(next.ymd, next.time, today);
  }
}
