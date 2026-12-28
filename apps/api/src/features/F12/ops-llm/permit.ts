// 運営：1 社の運営のキーを許可する・止める（K-2025・updateOpsLlmPermit・PUT /ops/workspaces/:id/llm_permit）。
//   入口が ops の印・入力の形（422）・上限を先に見る。関数 app.ops_llm_permit_set が頭で ops_require('money')（2 層目）。
//   許可の列と記録（運営の記録・会社の記録）は関数の 1 つの取引。同じ向きをもう 1 度送っても何も書かずに 200。動かし方の列は変えない
import { isUuid } from "@kaname/contracts";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { badId, callOne, dbReply, down, type Json, type OpsLlmDeps } from "./read.js";

export function createUpdateOpsLlmPermit(d: OpsLlmDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    if (!isUuid(a.id ?? "")) return badId();
    const allowed = a.input["allowed"];
    let r: { data?: Json } | null;
    try {
      r = await callOne<{ data?: Json }>(d, a, "select app.ops_llm_permit_set($1, $2) as v", [
        a.id,
        typeof allowed === "boolean" ? allowed : null,
      ]);
    } catch (e) {
      return dbReply(e);
    }
    if (!r?.data) return down("empty");
    return { status: 200, body: { data: r.data } };
  };
}
