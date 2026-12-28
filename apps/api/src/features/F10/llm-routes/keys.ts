// 会社の API キーの口（K-2024・関門 C1・C8）：putLlmKey・revokeLlmKey・ackLlmKeyAlert。提供者は道の値 :provider。
//   預ける順：入力 → app.llm_key_check（管理者・台帳）→ 消える保管先の確かめ → 手順 S1 提供者に 1 回確かめる（関門 C1）
//   → 手順 S2 金庫に置く（関門 C8）→ 手順 S3 行と証跡（app.llm_key_put・1 取引）→ 手順 S4 前のキーの金庫の失効。
//   S3 が落ちたら S2 で置いた物を失効させる。S4 が落ちても答えは 200（前の行はもう失効している。ログに参照と訳）。
//   キーの値は、行・答え・証跡・ログのどこにも出さない（ログに出してよいのは提供者の鍵・金庫の参照・例外の種類だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { notDurable, revokeStored, storeSecret } from "../../F3/credentials/vault.js";
import { dbFailed, forbidden, pgCode } from "../workspace/settings.js";
import type { LlmRoutesDeps } from "./index.js";
import type { VerifyResult, VerifySpec } from "./verify.js";

export type FnAnswer = Record<string, unknown> & { error?: string; data?: unknown };

const PROVIDER_RE = /^[a-z][a-z0-9_-]{0,63}$/;
const KEY_MIN = 8;
const KEY_MAX = 512;

const notFound = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
export const invalid = (fields: readonly string[]): HookReply => ({
  status: 422,
  body: {
    error: "validation_failed",
    code: "VALIDATION_ERROR",
    details: fields.map((field) => ({ field, message: "形が決まりに合いません" })),
  },
});
export const withCode = (status: number, code: string, extra: Record<string, unknown> = {}): HookReply => ({
  status,
  body: { ...kanameError(code).toJSON(), ...extra },
});

/** DB の関数を、その人の会社の文脈の 1 取引で 1 回呼ぶ。42501 → 403・ほかの例外と空の答え → 503（ログは SQLSTATE だけ） */
export async function callFn(
  pool: pg.Pool,
  a: HookArgs,
  where: string,
  sql: string,
  params: unknown[] = [],
): Promise<FnAnswer | HookReply> {
  try {
    const v = await withTenant(
      pool,
      a.ctx,
      async (cl) => (await cl.query<{ v: FnAnswer | null }>(sql, params)).rows[0]?.v,
    );
    if (v && typeof v === "object") return v;
    console.error(`[llm-routes] ${where}：答えが空`);
    return dbFailed();
  } catch (e) {
    if (pgCode(e) === "42501") return forbidden();
    console.error(`[llm-routes] ${where}：DB が落ちた（${pgCode(e) || "Error"}）`);
    return dbFailed();
  }
}
export const isReply = (v: FnAnswer | HookReply): v is HookReply =>
  typeof (v as HookReply).status === "number" && "body" in v;
/** data を持つ答え → 200。持たなければ 503 */
export const dataReply = (v: FnAnswer): HookReply =>
  v.data && typeof v.data === "object" ? { status: 200, body: { data: v.data } } : dbFailed();

/** 道の値 :provider（試験は id で渡す。入口は道の値の名前で渡す） */
const providerOf = (a: HookArgs): string | null => {
  const raw = a.id ?? (a.c as HookArgs["c"] | undefined)?.req.param("provider") ?? "";
  return PROVIDER_RE.test(raw) ? raw : null;
};
const verifyOf = (v: unknown): VerifySpec | null => {
  const x = v as Partial<VerifySpec> | null;
  if (!x || typeof x.url !== "string" || typeof x.header !== "string" || typeof x.prefix !== "string") return null;
  const extra = x.extra && typeof x.extra === "object" ? (x.extra as Record<string, string>) : {};
  return { url: x.url, header: x.header, prefix: x.prefix, extra };
};

export function keysFeature(d: LlmRoutesDeps) {
  const putKey = async (a: HookArgs): Promise<HookReply> => {
    const provider = providerOf(a);
    if (!provider) return notFound();
    // ① 入力：字・前後の空白を除いて 8〜512 字
    const raw = a.input["api_key"];
    const apiKey = typeof raw === "string" ? raw.trim() : "";
    if (apiKey.length < KEY_MIN || apiKey.length > KEY_MAX) return invalid(["api_key"]);
    // ② 管理者か・台帳に在る提供者か
    const check = await callFn(d.appPool, a, "預ける前の確かめ", "select app.llm_key_check($1) as v", [provider]);
    if (isReply(check)) return check;
    if (check.error === "unknown_provider") return notFound();
    const spec = verifyOf(check["verify"]);
    // ③ 金庫か確かめが差されていない的では預からない
    if (!spec || !d.secrets || !d.verifyKey) return dbFailed();
    // ④ 再起動で消える保管先には預からない
    const noPlace = notDurable(d.config?.env ?? "", d.secrets);
    if (noPlace) return noPlace;
    // ⑤ 手順 S1：提供者に 1 回確かめる
    let result: VerifyResult;
    try {
      result = await d.verifyKey(a.ctx, spec, apiKey);
    } catch {
      result = "unreachable";
    }
    if (result !== "ok") {
      const noted = await callFn(
        d.appPool,
        a,
        "確かめの記録",
        "select jsonb_build_object('ok', true) as v from (select app.llm_key_verify_failed($1, $2)) x",
        [provider, result],
      );
      if (isReply(noted)) return noted;
      return result === "rejected" ? withCode(422, "E-LLM-007") : withCode(502, "E-LLM-008");
    }
    // ⑥ 手順 S2：金庫に置く
    const stored = await storeSecret(d.secrets, a.ctx, "api_key", JSON.stringify({ value: apiKey }));
    if ("status" in stored) return stored;
    // ⑦ 手順 S3：行と証跡
    const put = await callFn(d.appPool, a, "預ける", "select app.llm_key_put($1, $2) as v", [provider, stored.ref]);
    if (isReply(put) || put.error) {
      await revokeStored(d.secrets, a.ctx, stored.ref, "行を書けなかった");
      if (isReply(put)) return put;
      return put.error === "unknown_provider" ? notFound() : dbFailed();
    }
    // ⑧ 手順 S4：前のキーの金庫の失効（落ちても答えは変えない）
    const oldRef = put["old_ref"];
    if (typeof oldRef === "string" && oldRef) await revokeStored(d.secrets, a.ctx, oldRef, "預け直し");
    return dataReply(put);
  };

  const revokeKey = async (a: HookArgs): Promise<HookReply> => {
    const provider = providerOf(a);
    if (!provider) return notFound();
    const v = await callFn(d.appPool, a, "失効させる", "select app.llm_key_revoke($1) as v", [provider]);
    if (isReply(v)) return v;
    if (v.error === "unknown_provider") return notFound();
    const ref = v["ref"];
    if (typeof ref === "string" && ref) {
      // 行はもう失効している。金庫の物が残った時はログに参照と訳だけ
      if (d.secrets) await revokeStored(d.secrets, a.ctx, ref, "失効");
      else console.error(`[llm-routes] 失効：金庫が差されていないので、金庫の物が残った（参照 ${ref}）`);
    }
    return dataReply(v);
  };

  const ackKeyAlert = async (a: HookArgs): Promise<HookReply> => {
    const provider = providerOf(a);
    if (!provider) return notFound();
    const v = await callFn(d.appPool, a, "キーの知らせを片づける", "select app.llm_key_alert_ack($1) as v", [provider]);
    if (isReply(v)) return v;
    if (v.error === "unknown_provider") return notFound();
    if (v.error === "not_invalid") return withCode(409, "E-LLM-009");
    return dataReply(v);
  };

  return { putKey, revokeKey, ackKeyAlert };
}
