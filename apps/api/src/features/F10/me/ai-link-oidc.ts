// 公式のログインの口（OpenID Connect ＋ PKCE）の相手をする部品（K-1951・Kaname の中のチケット DEV-6）。
//   口の URL は発行元の discovery（/.well-known/openid-configuration）から読む（道を決め打ちしない）。
//   外への口は関門 C1（@kaname/actions の executeAction）だけを通る。宛先は発行元と同じ名前か、その親の名前の下だけ。
//   token は返り値で呼んだ側に渡すだけ（ここではログにも理由の文にも入れない）。
import { createHash, createPublicKey, randomBytes, verify as verifySignature } from "node:crypto";
import type { ActionGateway } from "@kaname/actions";
import type { TenantContext } from "@kaname/db/context";
import type { SiwcConfig } from "@kaname/config";

export const SIWC_GET = "siwc.get";
export const SIWC_FORM = "siwc.form";
/** 答えを作る口（Responses API）へ JSON を送る行為（K-1952）。宛先は設定の apiBase の名前だけ */
export const SIWC_JSON = "siwc.json";
/** 外の答えの本文の上限（これより大きい答えは形が違う扱い） */
const BODY_MAX = 256 * 1024;

const b64url = (b: Buffer): string => b.toString("base64url");
const hostOf = (url: string): string | null => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
};
/** 発行元の名前の「親」（最後の 2 つの区切り。auth.example.com → example.com） */
const parentOf = (host: string): string => host.split(".").slice(-2).join(".");
/** その名前が、発行元と同じか、発行元の親の名前の下か */
export function siwcHostAllowed(cfg: SiwcConfig | null | undefined, host: string | undefined): boolean {
  if (!cfg || !host) return false;
  const issuer = hostOf(cfg.issuer);
  if (!issuer) return false;
  const h = host.toLowerCase();
  const parent = parentOf(issuer);
  return h === issuer || h === parent || h.endsWith(`.${parent}`);
}
/** 関門 C1 の宛先の判定（server.ts の destinationAllowed が呼ぶ） */
export const siwcDestinationAllowed = (
  cfg: SiwcConfig | null | undefined,
  r: { actionRef: string; destination?: string },
): boolean =>
  r.actionRef === SIWC_JSON
    ? !!cfg?.apiBase && !!r.destination && hostOf(cfg.apiBase) === r.destination.toLowerCase()
    : (r.actionRef === SIWC_GET || r.actionRef === SIWC_FORM) && siwcHostAllowed(cfg, r.destination);

interface HttpReply {
  status: number;
  json: unknown;
}
const readJson = async (res: Response): Promise<unknown> => {
  const text = await res.text();
  if (text.length > BODY_MAX) throw new Error("答えが大きすぎる");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};
/** 2 つの行為を関門 C1 に登録する（1 回だけ）。5xx・届かない は投げる（落ちている扱い）。4xx は答えをそのまま返す */
export function registerSiwc(gateway: ActionGateway): void {
  gateway.register<HttpReply>(SIWC_GET, async (input, tools) => {
    const url = String(input["url"] ?? "");
    if (!hostOf(url)) throw new Error("https の URL でない");
    const res = await tools.fetch(url, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "error",
      signal: tools.signal,
    });
    if (res.status >= 500) throw new Error(`発行元が ${res.status} を返した`);
    return { status: res.status, json: await readJson(res) };
  });
  gateway.register<HttpReply>(SIWC_FORM, async (input, tools) => {
    const url = String(input["url"] ?? "");
    if (!hostOf(url)) throw new Error("https の URL でない");
    const form = input["form"];
    if (!form || typeof form !== "object") throw new Error("送る中身が無い");
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(form as Record<string, unknown>)) if (typeof v === "string") body.set(k, v);
    const res = await tools.fetch(url, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      redirect: "error",
      signal: tools.signal,
    });
    if (res.status >= 500) throw new Error(`発行元が ${res.status} を返した`);
    return { status: res.status, json: await readJson(res) };
  });
  gateway.register<HttpReply>(SIWC_JSON, async (input, tools) => {
    const url = String(input["url"] ?? "");
    if (!hostOf(url)) throw new Error("https の URL でない");
    const bearer = input["bearer"];
    if (typeof bearer !== "string" || !bearer) throw new Error("token が無い");
    const res = await tools.fetch(url, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${bearer}` },
      body: JSON.stringify(input["json"] ?? {}),
      redirect: "error",
      signal: tools.signal,
    });
    if (res.status >= 500) throw new Error(`答えを作る口が ${res.status} を返した`);
    return { status: res.status, json: await readJson(res) };
  });
}

export interface Endpoints {
  authorization: string;
  token: string;
  jwks: string;
  /** 取り消す口（発行元が持つときだけ） */
  revocation: string | null;
}
export type Down = { kind: "down"; reason: string };
const down = (reason: string): Down => ({ kind: "down", reason });
const str = (o: unknown, k: string): string | null => {
  const v = o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined;
  return typeof v === "string" && v !== "" ? v : null;
};

async function call(
  gw: ActionGateway,
  ctx: TenantContext,
  actionRef: string,
  url: string,
  extra: Record<string, unknown> = {},
): Promise<HttpReply | Down> {
  const destination = hostOf(url);
  if (!destination) return down("口の URL が https でない");
  const out = await gw.executeAction<HttpReply>({ actionRef, input: { url, ...extra }, destination }, ctx);
  if (out.status !== "done" || !out.output) return down(out.reason ?? out.status);
  return out.output;
}

/** 発行元の口を読む。発行元の名前が設定と違う・口が https でない・口の名前が許した範囲の外・S256 が使えない は落ちている扱い */
export async function discover(
  gw: ActionGateway,
  ctx: TenantContext,
  cfg: SiwcConfig,
): Promise<{ kind: "ok"; endpoints: Endpoints } | Down> {
  const r = await call(gw, ctx, SIWC_GET, `${cfg.issuer}/.well-known/openid-configuration`);
  if ("kind" in r) return r;
  if (r.status !== 200) return down(`発行元の案内が ${r.status} を返した`);
  if (str(r.json, "issuer") !== cfg.issuer) return down("発行元の名前が設定と違う");
  const authorization = str(r.json, "authorization_endpoint");
  const token = str(r.json, "token_endpoint");
  const jwks = str(r.json, "jwks_uri");
  const revocation = str(r.json, "revocation_endpoint");
  if (!authorization || !token || !jwks) return down("発行元の案内に口が足りない");
  for (const u of [authorization, token, jwks, ...(revocation ? [revocation] : [])])
    if (!siwcHostAllowed(cfg, hostOf(u) ?? undefined)) return down("発行元の案内の口が、許した名前の外にある");
  const methods = (r.json as Record<string, unknown>)["code_challenge_methods_supported"];
  if (Array.isArray(methods) && !methods.includes("S256")) return down("発行元が PKCE（S256）を使えない");
  return { kind: "ok", endpoints: { authorization, token, jwks, revocation } };
}

export interface Attempt {
  state: string;
  verifier: string;
  nonce: string;
}
/** 連携の 1 回ぶんの値（state・verifier・nonce）。どれも推し量れない乱数 */
export const newAttempt = (): Attempt => ({
  state: b64url(randomBytes(32)),
  verifier: b64url(randomBytes(32)),
  nonce: b64url(randomBytes(24)),
});
export const challengeOf = (verifier: string): string =>
  b64url(createHash("sha256").update(verifier, "ascii").digest());

/** 許しを求める URL（ブラウザで開く先） */
export function authorizeUrl(cfg: SiwcConfig, ep: Endpoints, a: Attempt): string {
  const u = new URL(ep.authorization);
  const p = u.searchParams;
  p.set("response_type", "code");
  p.set("client_id", cfg.clientId);
  p.set("redirect_uri", cfg.redirectUri);
  p.set("scope", cfg.scopes);
  p.set("state", a.state);
  p.set("nonce", a.nonce);
  p.set("code_challenge", challengeOf(a.verifier));
  p.set("code_challenge_method", "S256");
  return u.toString();
}

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  idToken: string;
  tokenType: string;
  /** 寿命の秒（発行元が返したときだけ） */
  expiresIn: number | null;
  /** 付いた許しの範囲（発行元が返したときだけ。無ければ求めた範囲と同じ扱い） */
  scope: string | null;
}
/** code を token に替える。発行元が断った（4xx）は rejected、届かない・5xx・形が違う は down */
export async function exchange(
  gw: ActionGateway,
  ctx: TenantContext,
  cfg: SiwcConfig,
  ep: Endpoints,
  code: string,
  verifier: string,
): Promise<{ kind: "ok"; tokens: Tokens } | { kind: "rejected" } | Down> {
  const r = await call(gw, ctx, SIWC_FORM, ep.token, {
    form: {
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
      client_id: cfg.clientId,
      code_verifier: verifier,
    },
  });
  if ("kind" in r) return r;
  if (r.status >= 400) return { kind: "rejected" };
  const accessToken = str(r.json, "access_token");
  const idToken = str(r.json, "id_token");
  if (r.status !== 200 || !accessToken || !idToken) return down("発行元の答えに token が無い");
  const exp = (r.json as Record<string, unknown>)["expires_in"];
  return {
    kind: "ok",
    tokens: {
      accessToken,
      refreshToken: str(r.json, "refresh_token"),
      idToken,
      tokenType: str(r.json, "token_type") ?? "Bearer",
      expiresIn: typeof exp === "number" && Number.isFinite(exp) && exp > 0 ? exp : null,
      scope: str(r.json, "scope"),
    },
  };
}

/** 発行元の鍵（JWKS）を読む */
export async function fetchJwks(
  gw: ActionGateway,
  ctx: TenantContext,
  ep: Endpoints,
): Promise<{ kind: "ok"; keys: readonly Record<string, unknown>[] } | Down> {
  const r = await call(gw, ctx, SIWC_GET, ep.jwks);
  if ("kind" in r) return r;
  const keys = r.status === 200 && r.json && typeof r.json === "object" ? (r.json as { keys?: unknown }).keys : null;
  if (!Array.isArray(keys)) return down("発行元の鍵が読めない");
  return {
    kind: "ok",
    keys: keys.filter((k): k is Record<string, unknown> => Boolean(k) && typeof k === "object"),
  };
}

const ALGS: Readonly<Record<string, { kty: string; crv?: string }>> = {
  RS256: { kty: "RSA" },
  ES256: { kty: "EC", crv: "P-256" },
};
const part = (seg: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(Buffer.from(seg, "base64url").toString("utf8")) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
/** 時計のずれの許し（秒） */
const SKEW_SEC = 60;
export type IdTokenResult = { ok: true; sub: string } | { ok: false; why: string };
/** ID token を確かめる：署名（RS256・ES256）・発行元・宛先・期限・nonce・本人の id。1 つでも違えば通さない */
export function verifyIdToken(
  idToken: string,
  keys: readonly Record<string, unknown>[],
  want: { issuer: string; clientId: string; nonce: string; nowMs: number },
): IdTokenResult {
  const segs = idToken.split(".");
  const [h, p, s] = segs;
  if (segs.length !== 3 || !h || !p || !s) return { ok: false, why: "形が違う" };
  const header = part(h);
  const claims = part(p);
  if (!header || !claims) return { ok: false, why: "形が違う" };
  const alg = typeof header["alg"] === "string" ? header["alg"] : "";
  const rule = Object.prototype.hasOwnProperty.call(ALGS, alg) ? ALGS[alg] : undefined;
  if (!rule) return { ok: false, why: "署名の方式が違う" };
  const kid = typeof header["kid"] === "string" ? header["kid"] : null;
  const usable = keys.filter(
    (k) =>
      k["kty"] === rule.kty &&
      (rule.crv === undefined || k["crv"] === rule.crv) &&
      (k["use"] === undefined || k["use"] === "sig") &&
      (kid === null || k["kid"] === kid),
  );
  const jwk = usable.length === 1 ? usable[0] : undefined;
  if (!jwk) return { ok: false, why: "合う鍵が無い" };
  let good = false;
  try {
    const key = createPublicKey({ key: jwk as never, format: "jwk" });
    const data = Buffer.from(`${h}.${p}`, "ascii");
    const sig = Buffer.from(s, "base64url");
    good =
      alg === "RS256"
        ? verifySignature("RSA-SHA256", data, key, sig)
        : verifySignature("sha256", data, { key, dsaEncoding: "ieee-p1363" }, sig);
  } catch {
    good = false;
  }
  if (!good) return { ok: false, why: "署名が違う" };
  if (claims["iss"] !== want.issuer) return { ok: false, why: "発行元が違う" };
  const aud = claims["aud"];
  const audOk = typeof aud === "string" ? aud === want.clientId : Array.isArray(aud) && aud.includes(want.clientId);
  if (!audOk) return { ok: false, why: "宛先が違う" };
  const exp = claims["exp"];
  if (typeof exp !== "number" || exp * 1000 <= want.nowMs - SKEW_SEC * 1000)
    return { ok: false, why: "期限が切れている" };
  if (claims["nonce"] !== want.nonce) return { ok: false, why: "nonce が違う" };
  const sub = claims["sub"];
  if (typeof sub !== "string" || sub.trim() === "") return { ok: false, why: "本人の id が無い" };
  return { ok: true, sub };
}

/** 本人確認だけの範囲（プランを使う許しではない） */
const IDENTITY_SCOPES: ReadonlySet<string> = new Set(["openid", "profile", "email", "offline_access"]);
/** 求めた範囲のうち、本人確認より先の物（プランを使う許し）で、付かなかった物。発行元が範囲を返さなければ空（求めた範囲と同じ扱い） */
export function missingScopes(wanted: string, granted: string | null): string[] {
  if (granted === null) return [];
  const got = new Set(granted.split(/\s+/).filter(Boolean));
  return wanted
    .split(/\s+/)
    .filter(Boolean)
    .filter((s) => !IDENTITY_SCOPES.has(s) && !got.has(s));
}

/** 発行元の側の token を取り消す（口が在るときだけ）。revoked＝取り消した／none＝口が無い／failed＝届かない・断られた */
export async function revokeUpstream(
  gw: ActionGateway,
  ctx: TenantContext,
  cfg: SiwcConfig,
  ep: Endpoints,
  token: string,
): Promise<"revoked" | "none" | "failed"> {
  if (!ep.revocation) return "none";
  const r = await call(gw, ctx, SIWC_FORM, ep.revocation, { form: { token, client_id: cfg.clientId } });
  if ("kind" in r) return "failed";
  return r.status === 200 ? "revoked" : "failed";
}

/** 期限の切れた token を取り直す（K-1952）。発行元が断った（4xx・連携が切れている）は rejected、届かない・5xx・形が違う は down */
export async function refresh(
  gw: ActionGateway,
  ctx: TenantContext,
  cfg: SiwcConfig,
  ep: Endpoints,
  refreshToken: string,
): Promise<
  | { kind: "ok"; accessToken: string; refreshToken: string | null; tokenType: string; expiresIn: number | null }
  | { kind: "rejected" }
  | Down
> {
  const r = await call(gw, ctx, SIWC_FORM, ep.token, {
    form: { grant_type: "refresh_token", refresh_token: refreshToken, client_id: cfg.clientId },
  });
  if ("kind" in r) return r;
  if (r.status >= 400) return { kind: "rejected" };
  const accessToken = str(r.json, "access_token");
  if (r.status !== 200 || !accessToken) return down("発行元の答えに token が無い");
  const exp = (r.json as Record<string, unknown>)["expires_in"];
  return {
    kind: "ok",
    accessToken,
    refreshToken: str(r.json, "refresh_token"),
    tokenType: str(r.json, "token_type") ?? "Bearer",
    expiresIn: typeof exp === "number" && Number.isFinite(exp) && exp > 0 ? exp : null,
  };
}

/** 本人の枠を使い切ったとはっきり分かる誤りの名前だけ（K-2042）。短い間の呼びすぎ（rate_limit_exceeded など）は含めない */
const QUOTA_CODES: ReadonlySet<unknown> = new Set(["insufficient_quota", "usage_limit_reached"]);
const errorOf = (json: unknown): Record<string, unknown> => {
  const e = (json as { error?: unknown } | null)?.error;
  return typeof e === "object" && e !== null ? (e as Record<string, unknown>) : {};
};
const isQuotaUsedUp = (json: unknown): boolean => {
  const e = errorOf(json);
  return QUOTA_CODES.has(e["code"]) || QUOTA_CODES.has(e["type"]);
};
/** 戻る時刻（秒）。値が無ければ null（推測しない） */
const resetsAtOf = (json: unknown): number | null => {
  const at = errorOf(json)["resets_at"];
  return typeof at === "number" && Number.isFinite(at) && at > 0 ? at : null;
};

export interface TalkTurn {
  role: "user" | "assistant";
  text: string;
}
/** 答えの本文から字を取り出す（output_text か、output の中の message の output_text を順につなぐ） */
export function answerTextOf(json: unknown): string | null {
  const direct = str(json, "output_text");
  if (direct) return direct;
  const out = json && typeof json === "object" ? (json as Record<string, unknown>)["output"] : null;
  if (!Array.isArray(out)) return null;
  const parts: string[] = [];
  for (const item of out) {
    const content = item && typeof item === "object" ? (item as Record<string, unknown>)["content"] : null;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      const t = str(c, "text");
      if (t && str(c, "type") === "output_text") parts.push(t);
    }
  }
  return parts.length ? parts.join("") : null;
}
/** 答えを作る口を 1 回呼ぶ（K-1952）。401 は unauthorized（token を取り直す合図）、ほかの 4xx は rejected、届かない・5xx・字が無い は down */
export async function respond(
  gw: ActionGateway,
  ctx: TenantContext,
  cfg: SiwcConfig,
  accessToken: string,
  turns: readonly TalkTurn[],
): Promise<
  | { kind: "ok"; text: string }
  | { kind: "unauthorized" }
  | { kind: "quota"; resetsAt: number | null }
  | { kind: "rejected"; status: number }
  | Down
> {
  if (!cfg.apiBase || !cfg.model) return down("答えを作る口の設定が無い");
  const r = await call(gw, ctx, SIWC_JSON, `${cfg.apiBase}/responses`, {
    bearer: accessToken,
    json: { model: cfg.model, input: turns.map((t) => ({ role: t.role, content: t.text })) },
  });
  if ("kind" in r) return r;
  if (r.status === 401) return { kind: "unauthorized" };
  if (r.status === 429 && isQuotaUsedUp(r.json)) return { kind: "quota", resetsAt: resetsAtOf(r.json) };
  if (r.status >= 400) return { kind: "rejected", status: r.status };
  const text = answerTextOf(r.json);
  return text ? { kind: "ok", text } : down("答えに字が無い");
}
