// 運営：開示資料の新しい版を出す・前の版に戻す（K-2026・publishOpsDisclosure・revertOpsDisclosure・関門 C2）。
//   入口が ops の印・入力の形（422）・上限を先に見る。関数が頭で ops_require('notice')（2 層目）。
//   版・全社向けのお知らせ・運営の記録は関数の 1 つの取引。どれかが書けなければ何も残らず 503。
//   same_as_live → 409 E-DISC-003／changed → E-DISC-004／is_live → E-DISC-005／notice_too_short → E-DISC-006（detail は { names }）／知らない言葉 → 503。
//   :id の形はここでも見る（入口に頼らない）
import { isUuid } from "@kaname/contracts";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsErrorReply } from "../ops/db.js";
import { callFn, conflictReply, down, okReply, WHERE, type FnAnswer, type OpsDisclosureDeps } from "./read.js";

const namesOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function reply(r: FnAnswer | null, withNames: boolean): HookReply {
  if (!r) return down("empty");
  if (typeof r.error === "string")
    return conflictReply(
      r.error,
      withNames && r.error === "notice_too_short" ? { names: namesOf(r.names) } : undefined,
    );
  return okReply(r.data);
}

export function createPublishOpsDisclosure(d: OpsDisclosureDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const hash = a.input["content_hash"];
    let r: FnAnswer | null;
    try {
      r = await callFn<FnAnswer>(d, a, "select app.ops_disclosure_publish($1::jsonb, $2) as v", [
        typeof hash === "string" ? hash : null,
      ]);
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
    return reply(r, true);
  };
}

export function createRevertOpsDisclosure(d: OpsDisclosureDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    if (!isUuid(a.id ?? ""))
      return {
        status: 422,
        body: {
          error: "validation_failed",
          code: "VALIDATION_ERROR",
          details: [{ field: "id", message: "uuid の形" }],
        },
      };
    let r: FnAnswer | null;
    try {
      r = await callFn<FnAnswer>(d, a, "select app.ops_disclosure_revert($1::jsonb, $2::uuid) as v", [a.id]);
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
    return reply(r, false);
  };
}
