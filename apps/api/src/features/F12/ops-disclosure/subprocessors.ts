// 運営：サブプロセッサを足す（K-2026・addOpsSubprocessor・POST /ops/disclosure/subprocessors・関門 C2・D-085.2）。
//   入口が ops の印・入力の形（422）・上限を先に見る。関数が頭で ops_require('notice')（2 層目）。お知らせは出さない（次の版を出した時に知らせた事になる）。
//   無い日（22007・22008）と形の 2 層目（22023）→ 422／duplicate → 409 E-DISC-007／notice_too_short → 409 E-DISC-006（detail なし）／知らない言葉 → 503。
//   ログは場所と SQLSTATE だけ（サブプロセッサの名前を出さない）
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsErrorReply, opsTyped } from "../ops/db.js";
import {
  callFn,
  conflictReply,
  down,
  okReply,
  sqlState,
  WHERE,
  type FnAnswer,
  type OpsDisclosureDeps,
} from "./read.js";

const BAD_DAY = new Set(["22007", "22008"]);

const invalid = (field: string | null, message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: field ? [{ field, message }] : [] },
});

const text = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function createAddOpsSubprocessor(d: OpsDisclosureDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    // 顧客に出す字なので打ったまま渡す（入口の NFKC で「（）」などを変えない）
    const input = await opsTyped(a, ["name", "purpose", "region", "data_kinds"]);
    const kinds = input["data_kinds"];
    const body = {
      name: text(input["name"]),
      purpose: text(input["purpose"]),
      region: text(input["region"]),
      data_kinds: Array.isArray(kinds) ? kinds.filter((k): k is string => typeof k === "string") : null,
      effective_from: text(input["effective_from"]),
    };
    let r: FnAnswer | null;
    try {
      r = await callFn<FnAnswer>(d, a, "select app.ops_subprocessor_add($1::jsonb, $2::jsonb) as v", [
        JSON.stringify(body),
      ]);
    } catch (e) {
      const state = sqlState(e);
      if (state && BAD_DAY.has(state)) return invalid("effective_from", "在る日");
      if (state === "22023") {
        console.error(`[ops] ${WHERE} の形の 2 層目が断った（22023）`);
        return invalid(null, "");
      }
      return opsErrorReply(e, WHERE);
    }
    if (!r) return down("empty");
    if (typeof r.error === "string") return conflictReply(r.error);
    return okReply(r.data);
  };
}
