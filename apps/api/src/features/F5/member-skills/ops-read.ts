// 運営：スキルの一覧を読む（K-2021・listOpsSkills・GET /api/v1/ops/skills・行為 A59）。
//   opsTx で app.ops_skills を 1 回呼ぶ。入口が ops の印と権限（ops:distribute）を先に見る。関数は頭で ops_require（2 層目）。
//   ログは場所と SQLSTATE だけ（スキルの名前を出さない）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsDown, opsErrorReply, opsTx } from "../../F12/ops/db.js";

export const WHERE = "skills";

/** 運営の文脈で関数を 1 回呼び、答えの欄 v を返す（無ければ null） */
export function callOps(appPool: pg.Pool, a: HookArgs, sql: string, params: unknown[]): Promise<unknown> {
  return opsTx(appPool, a.ctx, async (cl) => (await cl.query<{ v: unknown }>(sql, params)).rows[0]?.v ?? null);
}

export function createListOpsSkills(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    try {
      const v = await callOps(appPool, a, "select app.ops_skills() as v", []);
      return Array.isArray(v) ? { status: 200, body: { data: v } } : opsDown(WHERE, "shape");
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
  };
}
