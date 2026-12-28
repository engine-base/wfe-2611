// 運営：1 社の AI の使用量の上限を変える・プランの値に戻す（K-2025・updateOpsLlmLimit・PUT /ops/workspaces/:id/llm_limit）。
//   入口が ops の印・本人確認の取り直し・入力の形（422）・上限を先に見る。関数 app.ops_llm_limit_set が頭で ops_require('money')（2 層目）。
//   上限と記録（運営の記録・会社の記録）は関数の 1 つの取引。記録が書けなければ上限も変わらず 503。
//   changed → 409 E-OPS-027（detail は { by_name, at }・欄と details は付けない）／no_plan_limit → 409 E-OPS-028／知らない断りの言葉 → 503 E-PAGE-003。
//   理由は打ったままの字を渡す（入口の NFKC で字を変えない・前後の空白は関数が落とす）。ログは場所と SQLSTATE だけ（理由の字・会社の名前を出さない）
import { isUuid } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { rawBody } from "../../F5/delegate/bridge.js";
import { badId, callOne, dbReply, down, type Json, type OpsLlmDeps } from "./read.js";

interface SetAnswer {
  data?: Json;
  error?: string;
  by_name?: string | null;
  at?: string | null;
}

const intOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

export function createUpdateOpsLlmLimit(d: OpsLlmDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    if (!isUuid(a.id ?? "")) return badId();
    const raw = await rawBody(a);
    const reason = typeof raw["reason"] === "string" ? raw["reason"] : a.input["reason"];
    let r: SetAnswer | null;
    try {
      r = await callOne<SetAnswer>(d, a, "select app.ops_llm_limit_set($1, $2, $3, $4) as v", [
        a.id,
        intOrNull(a.input["limit_man"]),
        intOrNull(a.input["expected_limit_man"]),
        typeof reason === "string" ? reason : null,
      ]);
    } catch (e) {
      return dbReply(e);
    }
    if (!r) return down("empty");
    if (r.error === "changed") {
      const body: Json = {
        ...kanameError("E-OPS-027").toJSON(),
        detail: { by_name: r.by_name ?? null, at: r.at ?? null },
      };
      return { status: 409, body };
    }
    if (r.error === "no_plan_limit") return { status: 409, body: kanameError("E-OPS-028").toJSON() };
    if (r.error !== undefined || !r.data) return down(/^[a-z_]+$/.test(String(r.error)) ? String(r.error) : "unknown");
    return { status: 200, body: { data: r.data } };
  };
}
