// AI との連携の口（K-1951・Kaname の中のチケット DEV-6）：getMyAiLinks・startChatgptLink・finishChatgptLink・removeChatgptLink（D-199）。
//   提供元は chatgpt だけ（OpenAI の公式のログインの口 Sign in with ChatGPT・OpenID Connect と PKCE）。
//   入口（op.ts）が先に確かめる：ログイン・上限・strict の体（finish の code・state の形）。
//   設定（client ID など）が無い環境では、始める口・戻りの口は 409 CONFLICT（黙って落ちない）。状態を読む口が available で知らせる。
//   token は預け先（C8）にだけ置き、表には参照だけを持つ。外への口は関門 C1（ai-link-oidc.ts）。判定は DB の関数（security definer）の中
import type pg from "pg";
import type { ActionGateway } from "@kaname/actions";
import type { SiwcConfig } from "@kaname/config";
import { kanameError } from "@kaname/errors";
import type { SecretsGateway } from "@kaname/secrets";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import {
  authorizeUrl,
  discover,
  exchange,
  fetchJwks,
  missingScopes,
  newAttempt,
  revokeUpstream,
  verifyIdToken,
} from "./ai-link-oidc.js";

export interface AiLinkDeps {
  appPool: pg.Pool;
  secrets: SecretsGateway;
  actions: ActionGateway;
  /** 公式のログインの口の設定。無ければ連携は使えない */
  siwc: SiwcConfig | null;
}
export const AI_LINK_PROVIDER = "chatgpt";
/** 連携の途中の寿命（秒）。これを過ぎた戻りは通さない */
export const AI_LINK_TTL_SEC = 600;
/** 預け先に置くときの種類の名前 */
export const AI_LINK_SECRET_KIND = "ai_link.chatgpt";

const reply = (status: number, error: string, code: string): HookReply => ({ status, body: { error, code } });
/** この環境では使えない（client ID がまだ無い）・連携を確かめられなかった（発行元が断った・ID token が違う・許しが付かなかった） */
const CONFLICT = reply(409, "conflict", "CONFLICT");
/** 始めていない・ほかの人の途中・もう使った／連携していない */
const NOT_FOUND = reply(404, "not_found", "NOT_FOUND");
/** 途中の期限（10 分）が切れた */
const GONE = reply(410, "gone", "GONE");
/** 発行元に届かない・発行元の案内の形が違う */
const EXTERNAL_FAILED = reply(502, "external_failed", "EXTERNAL_FAILED");
const down = (): HookReply => ({ status: 503, body: kanameError("E-PAGE-003").toJSON() });
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.length > 0 && v.length <= max ? v : null;

/** 関数（security definer）を 1 つ呼んで、最初の行を返す */
const q1 = async <T>(d: AiLinkDeps, sql: string, args: unknown[]): Promise<T | null> =>
  ((await d.appPool.query(sql, args)).rows[0] as T | undefined) ?? null;
/** どの口も、例外は 503・E-PAGE-003（理由の文に token を入れない） */
const guard =
  (name: string, f: (a: HookArgs) => Promise<HookReply>) =>
  async (a: HookArgs): Promise<HookReply> => {
    try {
      return await f(a);
    } catch (e) {
      console.error(`[ai-link] ${name} で例外：止めた（${kindOf(e)}）`);
      return down();
    }
  };

/** 自分の連携の状態を読む（getMyAiLinks） */
export const createGetMyAiLinks = (d: AiLinkDeps) =>
  guard("getMyAiLinks", async (a) => {
    const r = await q1<{ v: unknown }>(d, "select app.ai_link_list($1) as v", [a.ctx.userId]);
    return { status: 200, body: { data: { available: { chatgpt: d.siwc !== null }, items: r?.v ?? [] } } };
  });

/** 連携を始める（startChatgptLink） */
export const createStartChatgptLink = (d: AiLinkDeps) =>
  guard("startChatgptLink", async (a) => {
    const siwc = d.siwc;
    if (!siwc) return CONFLICT;
    const found = await discover(d.actions, a.ctx, siwc);
    if (found.kind !== "ok") return EXTERNAL_FAILED;
    const attempt = newAttempt();
    const r = await q1<{ v: string }>(d, "select app.ai_link_begin($1, $2, $3, $4, $5, $6) as v", [
      a.ctx.userId,
      AI_LINK_PROVIDER,
      attempt.state,
      attempt.verifier,
      attempt.nonce,
      AI_LINK_TTL_SEC,
    ]);
    if (r?.v !== "ok") return down();
    return { status: 200, body: { data: { url: authorizeUrl(siwc, found.endpoints, attempt) } } };
  });

/** 許した後の戻りを受ける（finishChatgptLink） */
export const createFinishChatgptLink = (d: AiLinkDeps) =>
  guard("finishChatgptLink", async (a) => {
    const siwc = d.siwc;
    if (!siwc) return CONFLICT;
    const code = text(a.input["code"], 4000);
    const state = text(a.input["state"], 200);
    if (!code || !state) return NOT_FOUND;
    const taken = await q1<{ v: { error?: string; provider?: string; verifier?: string; nonce?: string } }>(
      d,
      "select app.ai_link_take($1, $2) as v",
      [a.ctx.userId, state],
    );
    const t = taken?.v;
    if (!t || t.error === "not_found") return NOT_FOUND;
    if (t.error === "expired") return GONE;
    if (t.provider !== AI_LINK_PROVIDER || !t.verifier || !t.nonce) return NOT_FOUND;

    const found = await discover(d.actions, a.ctx, siwc);
    if (found.kind !== "ok") return EXTERNAL_FAILED;
    const got = await exchange(d.actions, a.ctx, siwc, found.endpoints, code, t.verifier);
    if (got.kind === "down") return EXTERNAL_FAILED;
    if (got.kind === "rejected") return CONFLICT;
    const jwks = await fetchJwks(d.actions, a.ctx, found.endpoints);
    if (jwks.kind !== "ok") return EXTERNAL_FAILED;
    const nowMs = Date.now();
    const id = verifyIdToken(got.tokens.idToken, jwks.keys, {
      issuer: siwc.issuer,
      clientId: siwc.clientId,
      nonce: t.nonce,
      nowMs,
    });
    if (!id.ok) return CONFLICT;
    if (missingScopes(siwc.scopes, got.tokens.scope).length) return CONFLICT;

    const stored = await d.secrets.store(
      a.ctx,
      AI_LINK_SECRET_KIND,
      JSON.stringify({
        access_token: got.tokens.accessToken,
        refresh_token: got.tokens.refreshToken,
        token_type: got.tokens.tokenType,
        expires_at: got.tokens.expiresIn === null ? null : new Date(nowMs + got.tokens.expiresIn * 1000).toISOString(),
      }),
    );
    if (stored.status !== "done" || typeof stored.value === "string") return down();
    const ref = stored.value.ref;
    const saved = await q1<{ v: { error?: string; old_ref?: string | null } }>(
      d,
      "select app.ai_link_save($1, $2, $3, $4, $5) as v",
      [a.ctx.userId, AI_LINK_PROVIDER, id.sub, got.tokens.scope ?? siwc.scopes, ref],
    );
    if (!saved?.v || saved.v.error) {
      // 連携の行を書けなかった：預けた token を残さない
      await d.secrets.revoke(a.ctx, ref);
      return down();
    }
    // 前の連携の token は、新しい行が書けた後に失効させる
    if (saved.v.old_ref && saved.v.old_ref !== ref) await d.secrets.revoke(a.ctx, saved.v.old_ref);
    return { status: 200, body: { data: { provider: AI_LINK_PROVIDER, state: "linked" } } };
  });

/** 連携を外す（removeChatgptLink） */
export const createRemoveChatgptLink = (d: AiLinkDeps) =>
  guard("removeChatgptLink", async (a) => {
    const r = await q1<{ v: { error?: string; secret_ref?: string } }>(d, "select app.ai_link_remove($1, $2) as v", [
      a.ctx.userId,
      AI_LINK_PROVIDER,
    ]);
    const ref = r?.v.secret_ref;
    if (!r?.v || r.v.error || !ref) return NOT_FOUND;
    // 発行元の側も取り消す（口が在るときだけ）。届かなくても Kaname の側の連携は外れている（結果は upstream で返す）
    let upstream: "revoked" | "none" | "failed" = "none";
    const siwc = d.siwc;
    if (siwc) {
      const plain = await d.secrets.resolve(ref, { ...a.ctx, caller: "executor" });
      const found = plain.status === "done" ? await discover(d.actions, a.ctx, siwc) : null;
      if (plain.status !== "done" || !found || found.kind !== "ok") upstream = "failed";
      else {
        let token: string | null = null;
        try {
          const v = JSON.parse(plain.value) as { refresh_token?: unknown; access_token?: unknown };
          token = text(v.refresh_token, 8000) ?? text(v.access_token, 8000);
        } catch {
          token = null;
        }
        upstream = token ? await revokeUpstream(d.actions, a.ctx, siwc, found.endpoints, token) : "failed";
      }
    }
    await d.secrets.revoke(a.ctx, ref);
    return { status: 200, body: { data: { provider: AI_LINK_PROVIDER, state: "unlinked", upstream } } };
  });
