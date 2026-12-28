// くり返しを読む（K-2022）。
//   getTicketRepeat（GET /api/v1/tickets/:id/repeat）：そのチケットの決まり・次に動く日時・これまで動いた回・使うスキル。
//   listTicketRepeats（GET /api/v1/ticket-repeats）：見えるチケットのくり返しの決まり（一覧の印に使う）。
//   読む前に、呼んだ人が動かす人の「時刻を過ぎた回」を作る（app.ticket_repeat_fire）。回を作ると読むは 1 本の文で流す（DB への往復 1 回）。
//   回を作る関数は中で例外を受けて { ok: false } を返すので、読む口は落ちない（場所だけ記録して読めた物を返す）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { kindOf, notFound, unavailable } from "./reply.js";
import { isRow, toTicketRepeat } from "./shape.js";

type Fn = (a: HookArgs) => Promise<HookReply>;
interface Fired {
  fired: unknown;
  v: unknown;
}

const GET_SQL = "select app.ticket_repeat_fire() as fired, app.ticket_repeat_get($1) as v";
const LIST_SQL = "select app.ticket_repeat_fire() as fired, app.ticket_repeat_list() as v";

/** 回を作る関数が失敗を返した時の記録（場所だけ・題名や id は出さない） */
function noteFire(where: string, fired: unknown): void {
  if (isRow(fired) && fired["ok"] === false) console.error(`[ticket-repeat] ${where}：回を作れなかったので飛ばした`);
}

async function readOnce(appPool: pg.Pool, a: HookArgs, sql: string, args: unknown[]): Promise<Fired | undefined> {
  return withTenant(appPool, a.ctx, async (cl) => (await cl.query<Fired>(sql, args)).rows[0]);
}

export function createGetTicketRepeat(appPool: pg.Pool): Fn {
  return async (a) => {
    let row: Fired | undefined;
    try {
      row = await readOnce(appPool, a, GET_SQL, [a.id]);
    } catch (e) {
      console.error(`[ticket-repeat] getTicketRepeat：読めなかった（${kindOf(e)}）`);
      return unavailable();
    }
    if (!row || !isRow(row.v)) return unavailable();
    noteFire("getTicketRepeat", row.fired);
    if ("error" in row.v) return notFound();
    const data = toTicketRepeat(row.v["data"]);
    return data ? { status: 200, body: { data } } : unavailable();
  };
}

export function createListTicketRepeats(appPool: pg.Pool): Fn {
  return async (a) => {
    let row: Fired | undefined;
    try {
      row = await readOnce(appPool, a, LIST_SQL, []);
    } catch (e) {
      console.error(`[ticket-repeat] listTicketRepeats：読めなかった（${kindOf(e)}）`);
      return unavailable();
    }
    if (!row || !isRow(row.v) || !Array.isArray(row.v["data"]) || !isRow(row.v["meta"])) return unavailable();
    noteFire("listTicketRepeats", row.fired);
    return { status: 200, body: { data: row.v["data"], meta: row.v["meta"] } };
  };
}
