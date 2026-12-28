// 運営：AI の動かし方と使用量の読む口 2 本（K-2025・D-083.5・D-083.6・関門 C2）。
//   getOpsLlm      … GET /ops/llm：opsTx で app.ops_llm() → 5 欄（今月・直せるか・プランの上限・会社の並び・提供者ごとの使用量）
//   getOpsLlmLimit … GET /ops/workspaces/:id/llm_limit：app.ops_llm_limit(会社) → 9 欄（1 社の上限と、変えた履歴）
//   入口が ops の印・上限を先に見る。関数は頭で ops_require（2 層目）。:id の形はここでも見る（入口に頼らない）。
//   DB の断りは opsErrorReply（42501 → 403・P0002 → 404・ほか 503）。ログは場所と SQLSTATE だけ
import type pg from "pg";
import { isUuid } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsErrorReply, opsTx } from "../ops/db.js";

export const WHERE = "ops-llm";

export interface OpsLlmDeps {
  appPool: pg.Pool;
}

export type Json = Record<string, unknown>;

/** :id が uuid の形でない */
export const badId = (): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field: "id", message: "uuid の形" }] },
});

export const down = (why: string): HookReply => {
  console.error(`[ops] ${WHERE} の DB が失敗した（${why}）`);
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
};

const sqlState = (e: unknown): string | null => {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
};

/** DB の断り → 答え。形の 2 層目（22023）だけ 422 に読み替え、ほかは運営の口の共通の読み替え */
export function dbReply(e: unknown): HookReply {
  if (sqlState(e) === "22023") {
    console.error(`[ops] ${WHERE} の形の 2 層目が断った（22023）`);
    return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [] } };
  }
  return opsErrorReply(e, WHERE);
}

/** 関数を 1 回呼び、答えの 1 つ目の欄 v を返す（無ければ null） */
export async function callOne<T>(d: OpsLlmDeps, a: HookArgs, sql: string, params: unknown[]): Promise<T | null> {
  return opsTx(d.appPool, a.ctx, async (cl) => (await cl.query<{ v: T | null }>(sql, params)).rows[0]?.v ?? null);
}

export function createGetOpsLlm(d: OpsLlmDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    let v: Json | null;
    try {
      v = await callOne<Json>(d, a, "select app.ops_llm() as v", []);
    } catch (e) {
      return dbReply(e);
    }
    if (!v) return down("empty");
    return { status: 200, body: { data: v } };
  };
}

export function createGetOpsLlmLimit(d: OpsLlmDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    if (!isUuid(a.id ?? "")) return badId();
    let v: Json | null;
    try {
      v = await callOne<Json>(d, a, "select app.ops_llm_limit($1) as v", [a.id]);
    } catch (e) {
      return dbReply(e);
    }
    if (!v) return down("empty");
    return { status: 200, body: { data: v } };
  };
}
