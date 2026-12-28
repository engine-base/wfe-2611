// メンバーの 1 人の使った量（K-2057・D-213）：口 getMember の clone.usage を、行の 1 行と小窓の値にする。React を読まない純粋な関数。
//   箱の値の読み方は自分の設定の「PC と使った量」と同じ関数（usage-text.ts の usageViewOf）。
//   値は PC が最後に届けた物なので、小窓には最後に届いた時を必ず添える。まだ 1 つも届いていない人は 0 件の形
import { usageViewOf, type UsageView } from "../../F3/connect-pc/usage-text";

export interface MemberUsageView {
  view: UsageView;
  /** 行の下の 1 行 */
  line: string;
  /** 小窓の題の下の 1 行（最後に届いた時） */
  at: string;
}

const NONE = "まだ届いていません";
const JST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** 窓の observed_at → MM/DD HH:mm（日本時間）。無い・読めないなら null */
function seenOf(raw: unknown, key: "five_hour" | "week"): string | null {
  const w = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>)[key] : null;
  const at = w !== null && typeof w === "object" ? (w as Record<string, unknown>)["observed_at"] : null;
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  const p = Object.fromEntries(JST.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return `${p["month"]}/${p["day"]} ${p["hour"]}:${p["minute"]}`;
}

export function memberUsageOf(raw: unknown, now: string | Date = new Date()): MemberUsageView {
  const view = usageViewOf(raw, now);
  const five = view.five_hour ? seenOf(raw, "five_hour") : null;
  const week = view.week ? seenOf(raw, "week") : null;
  const line = view.five_hour
    ? `5 時間の枠は いま ${view.five_hour.percent}%`
    : view.week
      ? `週の枠は いま ${view.week.percent}%`
      : NONE;
  // 2 つの枠の届いた時が違えば、どちらの時かを分けて書く（古い方を新しく見せない）
  const at =
    five && week && five !== week
      ? `最後に届いた値 ・ 5 時間の枠 ${five} ・ 週の枠 ${week}`
      : five || week
        ? `最後に届いた値 ・ ${five ?? week}`
        : "この人の PC から、使った量はまだ届いていません";
  return { view, line, at };
}
