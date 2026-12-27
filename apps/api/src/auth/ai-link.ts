// AI との連携の口（K-1951・Kaname の中のチケット DEV-6）。/api/auth-ext の下に付く（ext.ts から route する）。
//   GET    /ai-links                    自分の連携の状態（提供元ごとに 連携済み／途中）。token は返さない
//   POST   /ai-links/:provider/start    連携を始める → ブラウザで開く URL を返す（PKCE S256・state・nonce）
//   POST   /ai-links/:provider/finish   許した後の戻り（code・state）を受ける → token を預け先（C8）に置いて「連携済み」にする
//   DELETE /ai-links/:provider          連携を外す（預けた token を失効させ、発行元に取り消す口が在れば取り消す）
// 提供元は chatgpt だけ（OpenAI の公式のログインの口 Sign in with ChatGPT）。設定（client ID など）が無い環境では
//   始める口・戻りの口は「まだ使えません」を返す（黙って落ちない）。判定は DB の関数（security definer）の中
import { Hono } from "hono";
import type pg from "pg";
import type { ActionGateway } from "@kaname/actions";
import type { SiwcConfig } from "@kaname/config";
import type { TenantContext } from "@kaname/db/context";
import type { SecretsGateway } from "@kaname/secrets";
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

type Resolve = (h: Headers) => Promise<{ ctx: TenantContext } | null>;
export interface AiLinkDeps {
  appPool: pg.Pool;
  resolve: Resolve;
  secrets: SecretsGateway;
  /** 外への口（関門 C1）。無ければ連携は使えない */
  actions?: ActionGateway;
  /** 公式のログインの口の設定。無ければ連携は使えない */
  siwc?: SiwcConfig | null;
  /** 今の時刻（ミリ秒）。試験が差し替える */
  now?: () => number;
}
export const AI_LINK_PROVIDERS = ["chatgpt"] as const;
export type AiLinkProvider = (typeof AI_LINK_PROVIDERS)[number];
/** 連携の途中の寿命（秒）。これを過ぎた戻りは通さない */
export const AI_LINK_TTL_SEC = 600;
/** 預け先に置くときの種類の名前 */
export const AI_LINK_SECRET_KIND = "ai_link.chatgpt";

type Json = { json: (b: unknown, s: number) => Response };
const bad = (c: Json, status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  c.json({ error: code.toLowerCase(), code, message, ...extra }, status);
const isProvider = (v: string): v is AiLinkProvider => (AI_LINK_PROVIDERS as readonly string[]).includes(v);
const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.length > 0 && v.length <= max ? v : null;

export function aiLinkRoutes(d: AiLinkDeps): Hono {
  const app = new Hono();
  const now = d.now ?? (() => Date.now());
  const me = async (c: { req: { raw: Request } }) => {
    const s = await d.resolve(c.req.raw.headers);
    return s?.ctx.tenantId && s.ctx.userId ? s.ctx : null;
  };
  const NO = (c: Json) => bad(c, 401, "UNAUTHENTICATED", "ログインしてください");
  const badProvider = (c: Json) =>
    bad(c, 422, "VALIDATION_FAILED", "この AI とは連携できません", { field: "provider" });
  const unavailable = (c: Json) => bad(c, 409, "AI_LINK_UNAVAILABLE", "この環境では、ChatGPT との連携はまだ使えません");
  const providerDown = (c: Json) =>
    bad(c, 502, "AI_LINK_PROVIDER_DOWN", "ChatGPT の側に届きませんでした。少し待ってから、もう一度連携してください");
  const rejected = (c: Json) =>
    bad(c, 409, "AI_LINK_REJECTED", "連携を確かめられませんでした。もう一度「ChatGPT と連携する」から始めてください");
  const q1 = async <T>(sql: string, args: unknown[]): Promise<T | null> =>
    ((await d.appPool.query(sql, args)).rows[0] as T | undefined) ?? null;
  const ready = (): { siwc: SiwcConfig; actions: ActionGateway } | null =>
    d.siwc && d.actions ? { siwc: d.siwc, actions: d.actions } : null;

  app.get("/ai-links", async (c) => {
    const ctx = await me(c);
    if (!ctx) return NO(c);
    const r = await q1<{ v: unknown }>("select app.ai_link_list($1) as v", [ctx.userId]);
    return c.json({ data: { available: { chatgpt: ready() !== null }, items: r?.v ?? [] } });
  });

  app.post("/ai-links/:provider/start", async (c) => {
    const ctx = await me(c);
    if (!ctx) return NO(c);
    const provider = c.req.param("provider");
    if (!isProvider(provider)) return badProvider(c);
    const use = ready();
    if (!use) return unavailable(c);
    const found = await discover(use.actions, ctx, use.siwc);
    if (found.kind !== "ok") return providerDown(c);
    const attempt = newAttempt();
    const r = await q1<{ v: string }>("select app.ai_link_begin($1, $2, $3, $4, $5, $6) as v", [
      ctx.userId,
      provider,
      attempt.state,
      attempt.verifier,
      attempt.nonce,
      AI_LINK_TTL_SEC,
    ]);
    if (r?.v !== "ok") return NO(c);
    return c.json({ data: { url: authorizeUrl(use.siwc, found.endpoints, attempt) } });
  });

  app.post("/ai-links/:provider/finish", async (c) => {
    const ctx = await me(c);
    if (!ctx) return NO(c);
    const provider = c.req.param("provider");
    if (!isProvider(provider)) return badProvider(c);
    const b = (await c.req.json().catch(() => ({}))) as { code?: unknown; state?: unknown };
    const code = text(b.code, 4000);
    const state = text(b.state, 200);
    if (!code) return bad(c, 422, "VALIDATION_FAILED", "戻りの値が足りません", { field: "code" });
    if (!state) return bad(c, 422, "VALIDATION_FAILED", "戻りの値が足りません", { field: "state" });
    const use = ready();
    if (!use) return unavailable(c);
    const taken = await q1<{ v: { error?: string; provider?: string; verifier?: string; nonce?: string } }>(
      "select app.ai_link_take($1, $2) as v",
      [ctx.userId, state],
    );
    const a = taken?.v;
    const notStarted = () =>
      bad(
        c,
        404,
        "AI_LINK_ATTEMPT_NOT_FOUND",
        "この連携は始まっていません。もう一度「ChatGPT と連携する」から始めてください",
      );
    if (!a || a.error === "not_found") return notStarted();
    if (a.error === "expired")
      return bad(
        c,
        410,
        "AI_LINK_ATTEMPT_EXPIRED",
        "時間が経ちすぎました。もう一度「ChatGPT と連携する」から始めてください",
      );
    if (a.provider !== provider || !a.verifier || !a.nonce) return notStarted();

    const found = await discover(use.actions, ctx, use.siwc);
    if (found.kind !== "ok") return providerDown(c);
    const got = await exchange(use.actions, ctx, use.siwc, found.endpoints, code, a.verifier);
    if (got.kind === "down") return providerDown(c);
    if (got.kind === "rejected") return rejected(c);
    const jwks = await fetchJwks(use.actions, ctx, found.endpoints);
    if (jwks.kind !== "ok") return providerDown(c);
    const nowMs = now();
    const id = verifyIdToken(got.tokens.idToken, jwks.keys, {
      issuer: use.siwc.issuer,
      clientId: use.siwc.clientId,
      nonce: a.nonce,
      nowMs,
    });
    if (!id.ok) return rejected(c);
    const missing = missingScopes(use.siwc.scopes, got.tokens.scope);
    if (missing.length)
      return bad(
        c,
        409,
        "AI_LINK_SCOPE_MISSING",
        "ChatGPT の画面で、プランを使う許しが付きませんでした。もう一度連携して、許してください",
      );

    const stored = await d.secrets.store(
      ctx,
      AI_LINK_SECRET_KIND,
      JSON.stringify({
        access_token: got.tokens.accessToken,
        refresh_token: got.tokens.refreshToken,
        token_type: got.tokens.tokenType,
        expires_at: got.tokens.expiresIn === null ? null : new Date(nowMs + got.tokens.expiresIn * 1000).toISOString(),
      }),
    );
    if (stored.status !== "done" || typeof stored.value === "string")
      return bad(
        c,
        503,
        "AI_LINK_STORE_FAILED",
        "連携を保管できませんでした。少し待ってから、もう一度連携してください",
      );
    const ref = stored.value.ref;
    const saved = await q1<{ v: { error?: string; old_ref?: string | null } }>(
      "select app.ai_link_save($1, $2, $3, $4, $5) as v",
      [ctx.userId, provider, id.sub, got.tokens.scope ?? use.siwc.scopes, ref],
    );
    if (!saved?.v || saved.v.error) {
      // 連携の行を書けなかった：預けた token を残さない
      await d.secrets.revoke(ctx, ref);
      return rejected(c);
    }
    // 前の連携の token は、新しい行が書けた後に失効させる
    if (saved.v.old_ref && saved.v.old_ref !== ref) await d.secrets.revoke(ctx, saved.v.old_ref);
    return c.json({ data: { provider, state: "linked" } });
  });

  app.delete("/ai-links/:provider", async (c) => {
    const ctx = await me(c);
    if (!ctx) return NO(c);
    const provider = c.req.param("provider");
    if (!isProvider(provider)) return badProvider(c);
    const r = await q1<{ v: { error?: string; secret_ref?: string } }>("select app.ai_link_remove($1, $2) as v", [
      ctx.userId,
      provider,
    ]);
    const ref = r?.v.secret_ref;
    if (!r?.v || r.v.error || !ref) return bad(c, 404, "AI_LINK_NOT_FOUND", "この AI とは連携していません");
    // 発行元の側も取り消す（口が在るときだけ）。届かなくても Kaname の側の連携は外れている（結果は upstream で返す）
    let upstream: "revoked" | "none" | "failed" = "none";
    const use = ready();
    if (use) {
      const plain = await d.secrets.resolve(ref, { ...ctx, caller: "executor" });
      const found = plain.status === "done" ? await discover(use.actions, ctx, use.siwc) : null;
      if (plain.status !== "done" || !found || found.kind !== "ok") upstream = "failed";
      else {
        let token: string | null = null;
        try {
          const v = JSON.parse(plain.value) as { refresh_token?: unknown; access_token?: unknown };
          token = text(v.refresh_token, 8000) ?? text(v.access_token, 8000);
        } catch {
          token = null;
        }
        upstream = token ? await revokeUpstream(use.actions, ctx, use.siwc, found.endpoints, token) : "failed";
      }
    }
    await d.secrets.revoke(ctx, ref);
    return c.json({ data: { provider, state: "unlinked", upstream } });
  });

  return app;
}
