// くり返しを決める・止める（K-2022・関門 C2）。
//   setTicketRepeat（PUT /api/v1/tickets/:id/repeat）：on true＝入れる・直す（動かす人は保存した人）／on false＝切る（on と version だけを読む・決めは残す）。
//   pauseTicketRepeat（POST /api/v1/tickets/:id/repeat/pause）：一時的に止める・再開する。
//   入口が必須の欄（on・version／paused・version）と欄ごとの形を先に見る。ここは契約に書けない組み合わせだけを 422 にする：
//     on true の必須（unit・time・from_on・holiday）・weekly の曜日・monthly の日にち・interval の数と単位・暦に無い日・いつまでの前後。
//   見える・決まりを持てる・版・完了・動いた回のチケットかは DB の関数が確かめ、決まりと証跡を 1 つの取引で書く
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { isCalendarDate } from "../ticket-list/query.js";
import {
  PAUSE_CONFLICTS,
  SET_CONFLICTS,
  conflict,
  forbidden,
  invalid,
  kindOf,
  notFound,
  unavailable,
  type Conflicts,
} from "./reply.js";
import { isRow, toTicketRepeat, type Row } from "./shape.js";

type Fn = (a: HookArgs) => Promise<HookReply>;

const SET_SQL = "select app.ticket_repeat_set($1, $2::jsonb) as v";
const PAUSE_SQL = "select app.ticket_repeat_pause($1, $2, $3) as v";
/** N 週ごとの上限（N 日ごとの上限 365 は契約の値域） */
const WEEK_MAX = 52;
/** 暦に在る日か（2026-02-30 は無い）。決まりはチケットの一覧の日付の絞り込みと同じ */
const realDate = (text: unknown): text is string => typeof text === "string" && isCalendarDate(text);

const missing = (b: Row, key: string): boolean => b[key] === undefined || b[key] === null;

/** on true の体の、契約に書けない決まり。誤りが在れば 422 の答え、無ければ null */
export function ruleIssue(b: Row): HookReply | null {
  for (const key of ["unit", "time", "from_on", "holiday"]) if (missing(b, key)) return invalid(key, "必須");
  if (b["unit"] === "weekly") {
    const days = b["weekdays"];
    if (!Array.isArray(days) || days.length === 0) return invalid("weekdays", "曜日を 1 つ以上");
    if (new Set(days).size !== days.length) return invalid("weekdays", "同じ曜日は 1 回だけ");
  }
  if (b["unit"] === "monthly" && missing(b, "month_day")) return invalid("month_day", "必須");
  if (b["unit"] === "interval") {
    if (missing(b, "interval_n")) return invalid("interval_n", "必須");
    if (missing(b, "interval_unit")) return invalid("interval_unit", "必須");
    if (b["interval_unit"] === "week" && Number(b["interval_n"]) > WEEK_MAX)
      return invalid("interval_n", `週は 1〜${WEEK_MAX}`);
  }
  if (!realDate(b["from_on"])) return invalid("from_on", "暦に在る日");
  if (!missing(b, "until_on")) {
    if (!realDate(b["until_on"])) return invalid("until_on", "暦に在る日");
    if (b["until_on"] < b["from_on"]) return invalid("until_on", "from_on と同じ日か後");
  }
  return null;
}

/** DB の関数の答え → 口の答え。断りの言葉は口ごとの表で 409 にする */
function settle(v: unknown, conflicts: Conflicts): HookReply {
  if (!isRow(v)) return unavailable();
  if ("error" in v) {
    const word = v["error"];
    if (word === "not_found") return notFound();
    if (word === "forbidden") return forbidden();
    const code = typeof word === "string" ? conflicts[word] : undefined;
    return code ? conflict(code) : unavailable();
  }
  const data = toTicketRepeat(v["data"]);
  return data ? { status: 200, body: { data } } : unavailable();
}

/** 関数を 1 つの取引で 1 回呼ぶ（例外は 503・何も残らない） */
export async function callRepeat(
  appPool: pg.Pool,
  a: HookArgs,
  where: string,
  sql: string,
  args: unknown[],
  conflicts: Conflicts,
): Promise<HookReply> {
  try {
    const v = await withTenant(appPool, a.ctx, async (cl) => (await cl.query<{ v: unknown }>(sql, args)).rows[0]?.v);
    return settle(v, conflicts);
  } catch (e) {
    console.error(`[ticket-repeat] ${where}：書けなかった（${kindOf(e)}）`);
    return unavailable();
  }
}

export function createSetTicketRepeat(appPool: pg.Pool): Fn {
  return async (a) => {
    const b = a.input;
    if (typeof b["on"] !== "boolean") return invalid("on", "必須");
    if (!Number.isInteger(b["version"])) return invalid("version", "必須");
    if (b["on"]) {
      const bad = ruleIssue(b);
      if (bad) return bad;
    }
    // 切る時は on と version だけを渡す（ほかの欄は読まない＝決めは残す）
    const body = b["on"] ? b : { on: false, version: b["version"] };
    return callRepeat(appPool, a, "setTicketRepeat", SET_SQL, [a.id, JSON.stringify(body)], SET_CONFLICTS);
  };
}

export function createPauseTicketRepeat(appPool: pg.Pool): Fn {
  return async (a) => {
    const b = a.input;
    if (typeof b["paused"] !== "boolean") return invalid("paused", "必須");
    if (!Number.isInteger(b["version"])) return invalid("version", "必須");
    return callRepeat(appPool, a, "pauseTicketRepeat", PAUSE_SQL, [a.id, b["paused"], b["version"]], PAUSE_CONFLICTS);
  };
}
