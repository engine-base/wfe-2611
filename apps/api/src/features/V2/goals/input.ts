// 目標の口（K-2053）の入力の確かめ。形（必須・字数・候補・範囲）は契約の入口が先に見る（contractAtEntry）ので、
//   ここは契約に書けない決まり（在る日か・期の前後・並びの 1 行の形・重なり）だけを見る
import type { HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { dateOf, isObj } from "../../F7/task-day/input.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import type { Row } from "./reply.js";

/** 契約 05_flow/screen_api.d/K-2053.py の VALUE_RANGES と同じ大きさ */
export const ROWS_MAX = 500;
export const VALUE_MAX = 1e15;
const HOLDERS: readonly unknown[] = ["scope", "member", "ai"];
const TO: readonly unknown[] = ["retarget", "self", "stop"];

/** 配る相手の印「種類:id」（id は正式な uuid） */
function isKey(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const [kind, id, ...more] = v.split(":");
  return HOLDERS.includes(kind) && isUuid(id) && more.length === 0;
}

/** 渡した時だけ見る日。在る日か null（消す）でなければ断る */
const badDate = (v: unknown): boolean => v !== undefined && v !== null && dateOf(v) === null;

/** 題・期の決まり。外れは 422 の答え・合えば null */
export function checkGoal(p: Row): HookReply | null {
  if (typeof p["title"] === "string" && p["title"].trim() === "") return invalidField("title");
  for (const k of ["period_start", "period_end"]) if (badDate(p[k])) return invalidField(k);
  const from = p["period_start"];
  const to = p["period_end"];
  if (typeof from === "string" && typeof to === "string" && to < from) return invalidField("period_end");
  if (p["factor"] === 0 || (p["rollup_kind"] === "convert" && typeof p["factor"] !== "number"))
    return invalidField("factor");
  return null;
}

/** 配る並び：{ key, value }（value が null は配るのをやめる） */
export function allocRowsOf(v: unknown): Row[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const rows = v.map((r) => {
    if (!isObj(r) || Object.keys(r).some((k) => k !== "key" && k !== "value")) return null;
    const { key, value } = r;
    if (!isKey(key)) return null;
    if (value !== null && !(typeof value === "number" && value >= 0 && value <= VALUE_MAX)) return null;
    return { key, value };
  });
  if (rows.some((r) => r === null)) return null;
  return new Set(rows.map((r) => r?.key)).size === rows.length ? (rows as Row[]) : null;
}

/** 行き先の並び：{ ticket_id, to, goal_id? }（goal_id は付け替える時だけ） */
export function linkItemsOf(v: unknown): Row[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const rows = v.map((r) => {
    if (!isObj(r) || Object.keys(r).some((k) => !["ticket_id", "to", "goal_id"].includes(k))) return null;
    if (!isUuid(r["ticket_id"]) || !TO.includes(r["to"])) return null;
    if ((r["to"] === "retarget") !== isUuid(r["goal_id"])) return null;
    return { ...r, ticket_id: String(r["ticket_id"]).toLowerCase() };
  });
  if (rows.some((r) => r === null)) return null;
  return new Set(rows.map((r) => r?.ticket_id)).size === rows.length ? (rows as Row[]) : null;
}
