// 運営：開示資料を読む（K-2026・getOpsDisclosure・GET /ops/disclosure・関門 C2・D-085・D-200.5）。
//   opsTx で app.ops_disclosure(設計から作った中身) を 1 回呼び、6 欄を返す。入口が ops の印・上限を先に見る。関数は頭で ops_require（2 層目）。
//   DB の断りは opsErrorReply（42501 → 403・P0002 → 404・ほか 503）。ログは場所と SQLSTATE だけ（サブプロセッサの名前を出さない）
import type pg from "pg";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsDown, opsErrorReply, opsTx, sqlStateOf } from "../ops/db.js";
import { errorOf, toOpsDisclosure } from "./shape.js";
import { DISCLOSURE_STATIC } from "./static.js";

export const WHERE = "disclosure";

export interface OpsDisclosureDeps {
  appPool: pg.Pool;
}

export type Json = Record<string, unknown>;

export interface FnAnswer {
  data?: unknown;
  error?: string;
  names?: unknown;
}

export const down = (why: string): HookReply => opsDown(WHERE, why);
export const sqlState = sqlStateOf;

/** 関数を 1 回呼び、答えの 1 つ目の欄 v を返す（無ければ null）。1 つ目の引数はいつも設計から作った中身 */
export async function callFn<T>(d: OpsDisclosureDeps, a: HookArgs, sql: string, params: unknown[]): Promise<T | null> {
  const all = [JSON.stringify(DISCLOSURE_STATIC), ...params];
  return opsTx(d.appPool, a.ctx, async (cl) => (await cl.query<{ v: T | null }>(sql, all)).rows[0]?.v ?? null);
}

/** 関数の答え → 200 の体。鍵が欠けた答えは 503 */
export function okReply(j: unknown): HookReply {
  try {
    return { status: 200, body: { data: toOpsDisclosure(j) } };
  } catch {
    return down("shape");
  }
}

/** 断りの言葉 → 409。知らない言葉は 503。detail は渡された時だけ付ける */
export function conflictReply(error: string, detail?: Json): HookReply {
  let code: string;
  try {
    code = errorOf(error);
  } catch {
    return down("unknown");
  }
  const body: Json = { ...kanameError(code).toJSON(), ...(detail ? { detail } : {}) };
  return { status: 409, body };
}

export function createGetOpsDisclosure(d: OpsDisclosureDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    let v: unknown;
    try {
      v = await callFn<unknown>(d, a, "select app.ops_disclosure($1::jsonb) as v", []);
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
    return okReply(v);
  };
}
