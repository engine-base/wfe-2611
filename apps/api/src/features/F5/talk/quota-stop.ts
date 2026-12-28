// 運営が用意する AI の枠を使い切っている時の断り（K-2042・D-205）。
//   AI を呼ばずに 409 E-LIM-004 と、使う AI を選ぶ画面の道（href）を返す。画面はそこへ 1 回だけ移る。
//   見るのは、本人の PC が無くて動かせないと分かった後だけ。本人のサブスクで動く人は、会社の枠に関わらず止めない。
//   枠を確かめられなかった時（DB の例外）は null＝いつもの断り（PC をつなぐ）を返す
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

/** 使う AI を選ぶ画面。管理者は会社の動かし方、それ以外の人は自分の AI との連携 */
export const CHOOSE_AI: Readonly<Record<string, string>> = {
  admin: "/settings/llm?from=quota",
  member: "/account/ai-link?from=quota",
};

/** 運営の枠で止まっていれば、その断り。止まっていなければ null */
export async function managedStop(pool: pg.Pool, a: HookArgs): Promise<HookReply | null> {
  try {
    const who = await withTenant(
      pool,
      a.ctx,
      async (cl) => (await cl.query<{ v: string | null }>("select app.llm_managed_stop() as v")).rows[0]?.v ?? null,
    );
    const href = who === null ? undefined : CHOOSE_AI[who];
    return href ? { status: 409, body: { ...kanameError("E-LIM-004").toJSON(), href } } : null;
  } catch (e) {
    const x = e as { code?: unknown; name?: unknown } | null;
    const kind = typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
    console.error(`[talk] 運営の AI の枠を確かめられなかった（${kind}）`);
    return null;
  }
}
