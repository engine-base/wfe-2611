// 前の「タスク」の道（/tasks?date・view・open・add）を、今のチケットの画面の道に直す（K-2037）。
//   open は前の画面ではチケットか承認待ちの id。チケットの頁へ送る（承認待ちの id なら、その頁が「見つかりませんでした」を出す）
import { isUuid } from "@kaname/contracts";
import { isYmd } from "./today-text";

export type OldQuery = Readonly<Record<string, string | string[] | undefined>>;
const PARTS: readonly string[] = ["blocked", "pool", "orphan", "digest"];
const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

export function oldLink(q: OldQuery): string {
  const open = one(q["open"]);
  if (open && isUuid(open)) return `/tickets/${open}`;
  if (one(q["add"]) !== undefined) return "/tickets?new=1";
  const date = one(q["date"]);
  const view = one(q["view"]);
  const to = new URLSearchParams({ view: "today" });
  if (isYmd(date)) to.set("date", date);
  if (view !== undefined && PARTS.includes(view)) to.set("part", view);
  return `/tickets?${to.toString()}`;
}
