// 「今日やること」の字の決まり（分・期限・時刻）。口を呼ばない・React を描かない。
//   今日は口の答えの today で決まる（自分の時計を読まない）。時刻の字は日本時間
const JST_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"] as const;
const pad2 = (n: number): string => String(n).padStart(2, "0");
/** 時刻（ISO）を日本時間の暦に直す（getUTC… で読む） */
const jst = (iso: string): Date => new Date(new Date(iso).getTime() + JST_MS);
const ymdDate = (ymd: string): Date => new Date(`${ymd}T00:00:00Z`);

/** 分の字：60 分より短ければ「20分」・60 分からは「1h35」 */
export const minutesText = (n: number): string => (n < 60 ? `${n}分` : `${Math.floor(n / 60)}h${pad2(n % 60)}`);
/** 次の日（YYYY-MM-DD） */
export const nextDay = (ymd: string): string => new Date(ymdDate(ymd).getTime() + DAY_MS).toISOString().slice(0, 10);
/** ［明日へ］で書く開始日（from の次の日）。期限がその日より前のチケットには書けない（開始日は期限より後に出来ない）ので null。
 *   その時は今日の分から外すだけにする（次の日に「今日が期限」「期限切れ」の候補として出る） */
export function startTomorrow(t: { due_on: string | null } | undefined, from: string): string | null {
  const next = nextDay(from);
  return t?.due_on && t.due_on < next ? null : next;
}
/** 「12/31」（頭の 0 は付けない） */
export const mdText = (ymd: string): string => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
/** 期限の字：今日・明日・ほかは「12/31」。無ければ出さない */
export function dueText(due: string | null, today: string): string | undefined {
  if (!due) return undefined;
  if (due === today) return "今日";
  return due === nextDay(today) ? "明日" : mdText(due);
}
/** 「12月30日（水）」 */
export const dayTitle = (ymd: string): string =>
  `${Number(ymd.slice(5, 7))}月${Number(ymd.slice(8, 10))}日（${WEEK[ymdDate(ymd).getUTCDay()]}）`;
/** 時刻の字「7:42」（日本時間） */
export function hmText(iso: string): string {
  const d = jst(iso);
  return `${d.getUTCHours()}:${pad2(d.getUTCMinutes())}`;
}
/** 日付と時刻の字「12/28（月）7:30」（日本時間） */
export function atText(iso: string): string {
  const d = jst(iso);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WEEK[d.getUTCDay()]}）${hmText(iso)}`;
}
/** いつから止まっているか：「12日」・1 日より短ければ「14時間」 */
export function sinceText(since: string, now: string): string {
  const ms = Math.max(0, new Date(now).getTime() - new Date(since).getTime());
  const days = Math.floor(ms / DAY_MS);
  return days >= 1 ? `${days}日` : `${Math.max(1, Math.floor(ms / (60 * 60 * 1000)))}時間`;
}
/** 在る日の YYYY-MM-DD か */
export function isYmd(v: string | null | undefined): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const at = ymdDate(v);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(v);
}
