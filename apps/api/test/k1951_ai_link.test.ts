// AI との連携の契約の口（K-1951・Kaname の中のチケット DEV-6・/api/v1/me/ai-links）と連携の表（K-1950・DEV-9）を、本物の Postgres と作り物の発行元で通す。
//   行 ID（K1951-API-…）は 11_tickets/K-1951.md の表に 1 対 1 で結ぶ。外への口は関門 C1 に差した作り物の fetch が受ける
//   （本物の発行元へは出ない）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { createHash, generateKeyPairSync, sign as signBytes, type KeyObject } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createAuth } from "@kaname/auth";
import { createSessionResolver } from "@kaname/auth/resolver";
import { ActionGateway, RateLimiter } from "@kaname/actions";
import { siwcFrom, type SiwcConfig } from "@kaname/config";
import { createPool } from "@kaname/db/pool";
import { createRepository } from "@kaname/db/repository";
import { MemoryVault, SecretsGateway } from "@kaname/secrets";
import { createApp } from "../src/app.js";
import {
  missingScopes,
  registerSiwc,
  siwcDestinationAllowed,
  verifyIdToken,
} from "../src/features/F10/me/ai-link-oidc.js";
import { meAiLinksHooks } from "../src/hooks/me-ai-links.js";
import type { HookDeps } from "../src/hooks/registry.js";
import { keepAuth, verifiedUser } from "./_pending.js";

const DB_PKG = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "packages", "db");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const PW = "Str0ng-Passw0rd!";
const X = "/api/v1/me";
const ISSUER = "https://auth.example.test";
const SIWC: SiwcConfig = {
  issuer: ISSUER,
  clientId: "oaiapp_test_client",
  redirectUri: "https://kaname.example.test/settings/ai-link/callback",
  scopes: "openid profile offline_access plan.use",
};
/** 試験の中の「今」（1 回だけ読む） */
const NOW_MS = Date.now();
const NOW_SEC = Math.floor(NOW_MS / 1000);

const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherRsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwkOf = (k: KeyObject, kid: string, alg: string) => ({ ...k.export({ format: "jwk" }), kid, use: "sig", alg });
const JWKS = [jwkOf(rsa.publicKey, "k-rsa", "RS256"), jwkOf(ec.publicKey, "k-ec", "ES256")];
const seg = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
/** ID token を作る（既定は RS256・発行元の鍵） */
function idToken(
  claims: Record<string, unknown>,
  o: { alg?: "RS256" | "ES256"; key?: KeyObject; kid?: string } = {},
): string {
  const alg = o.alg ?? "RS256";
  const head = `${seg({ alg, kid: o.kid ?? (alg === "RS256" ? "k-rsa" : "k-ec"), typ: "JWT" })}.${seg(claims)}`;
  const key = o.key ?? (alg === "RS256" ? rsa.privateKey : ec.privateKey);
  const sig =
    alg === "RS256"
      ? signBytes("RSA-SHA256", Buffer.from(head, "ascii"), key)
      : signBytes("sha256", Buffer.from(head, "ascii"), { key, dsaEncoding: "ieee-p1363" });
  return `${head}.${sig.toString("base64url")}`;
}

/** 作り物の発行元：答え方を試験ごとに差し替える。受けた要求は calls に残す */
interface Issuer {
  discovery: Record<string, unknown>;
  discoveryStatus: number;
  tokenStatus: number;
  /** token の口の答え（id_token は claims から作る） */
  claims: Record<string, unknown>;
  sign: { alg?: "RS256" | "ES256"; key?: KeyObject; kid?: string };
  scope: string | null;
  refresh: string | null;
  revokeStatus: number;
  calls: { method: string; url: string; body: string }[];
}
const baseDiscovery = () => ({
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/authorize`,
  token_endpoint: `${ISSUER}/token`,
  jwks_uri: `${ISSUER}/jwks`,
  revocation_endpoint: `${ISSUER}/revoke`,
  code_challenge_methods_supported: ["S256"],
});
const issuer: Issuer = {
  discovery: baseDiscovery(),
  discoveryStatus: 200,
  tokenStatus: 200,
  claims: {},
  sign: {},
  scope: SIWC.scopes,
  refresh: "rt-secret-1",
  revokeStatus: 200,
  calls: [],
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fakeFetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const method = init?.method ?? "GET";
  issuer.calls.push({ method, url, body: typeof init?.body === "string" ? init.body : "" });
  const path = new URL(url).pathname;
  if (path === "/.well-known/openid-configuration") return reply(issuer.discoveryStatus, issuer.discovery);
  if (path === "/jwks") return reply(200, { keys: JWKS });
  if (path === "/token") {
    if (issuer.tokenStatus !== 200) return reply(issuer.tokenStatus, { error: "invalid_grant" });
    return reply(200, {
      access_token: "at-secret-1",
      ...(issuer.refresh ? { refresh_token: issuer.refresh } : {}),
      id_token: idToken(issuer.claims, issuer.sign),
      token_type: "Bearer",
      expires_in: 3600,
      ...(issuer.scope === null ? {} : { scope: issuer.scope }),
    });
  }
  if (path === "/revoke") return reply(issuer.revokeStatus, {});
  return reply(404, {});
}) as typeof fetch;

let admin: pg.Pool;
let secrets: SecretsGateway;
let app: ReturnType<typeof createApp>;
let appOff: ReturnType<typeof createApp>;
const uniq = () => `qa-${Math.random().toString(36).slice(2, 10)}`;
const call = (
  a: ReturnType<typeof createApp>,
  method: string,
  path: string,
  body?: unknown,
  h: Record<string, string> = {},
) =>
  a.request(`http://localhost${X}${path}`, {
    method,
    headers: { "content-type": "application/json", ...h },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T;
type Err = { code: string; details?: { field: string }[] };
type List = { data: { available: { chatgpt: boolean }; items: { provider: string; state: string }[] } };

beforeAll(async () => {
  await migrate(ADMIN, DB_PKG);
  await migrateAuth(ADMIN);
  admin = new pg.Pool({ connectionString: ADMIN, max: 2 });
  const appPool = createPool({ databaseUrl: APP_URL, max: 3 });
  const repo = await createRepository(appPool);
  const { auth } = keepAuth(
    createAuth({
      authDatabaseUrl: AUTH_URL,
      appPool,
      secret: "test-secret-0123456789-abcdefghijklmnop",
      baseURL: "http://localhost:3001",
      webBaseURL: "http://localhost:3123",
      mailer: async () => undefined,
    }),
  );
  secrets = new SecretsGateway(repo, new MemoryVault(), Buffer.alloc(32, 9));
  const actions = new ActionGateway(
    repo,
    { policy: async () => "auto" as const, destinationAllowed: async (r) => siwcDestinationAllowed(SIWC, r) },
    new RateLimiter(10_000),
    5_000,
    fakeFetch,
  );
  registerSiwc(actions);
  const config = {
    secretsMasterKey: "test-master",
    baseUrl: "http://localhost:3001",
    webBaseUrl: "http://localhost:3123",
    opsEmail: "ops@example.com",
    env: "test" as const,
  };
  const resolve = createSessionResolver(auth, appPool) as never;
  const hooksOf = (siwc: SiwcConfig | null) =>
    meAiLinksHooks({ appPool, secrets, actions, config: { ...config, siwc } } as unknown as HookDeps);
  // 1 人で何度も呼ぶ行が在るので、上限は上げておく（上限の振る舞いは入口の試験が持つ）
  const limits = Object.fromEntries(
    ["getMyAiLinks", "startChatgptLink", "finishChatgptLink", "removeChatgptLink"].map((op) => [op, 10_000]),
  );
  app = createApp({ repo, auth, resolve, contract: { hooks: hooksOf(SIWC), limits } });
  // 設定の無い環境（client ID がまだ出ていない）
  appOff = createApp({ repo, auth, resolve, contract: { hooks: hooksOf(null), limits } });
}, 60_000);

beforeEach(() => {
  Object.assign(issuer, {
    discovery: baseDiscovery(),
    discoveryStatus: 200,
    tokenStatus: 200,
    claims: {},
    sign: {},
    scope: SIWC.scopes,
    refresh: "rt-secret-1",
    revokeStatus: 200,
    calls: [],
  });
});

/** 登録済みの人を 1 人作る */
async function user() {
  const ver = await verifiedUser(AUTH_URL, { email: `${uniq()}@example.com`, password: PW, companyName: "K" });
  return { H: { authorization: `Bearer ${ver.token}` }, sub: `sub-${uniq()}` };
}
/** 連携を始めて、ブラウザで開く URL の中身を読む */
async function start(H: Record<string, string>) {
  const r = await call(app, "POST", "/ai-links/chatgpt/start", {}, H);
  expect(r.status).toBe(200);
  const url = new URL((await json<{ data: { url: string } }>(r)).data.url);
  return { url, p: url.searchParams };
}
/** 発行元が返す ID token の中身を、正しい形に整える */
const goodClaims = (sub: string, nonce: string) => ({
  iss: ISSUER,
  aud: SIWC.clientId,
  sub,
  nonce,
  iat: NOW_SEC,
  exp: NOW_SEC + 600,
});
const finish = (H: Record<string, string>, state: string, code = "code-1") =>
  call(app, "POST", "/ai-links/chatgpt/finish", { code, state }, H);
const rowsOf = async (sub: string) =>
  (await admin.query("select tenant_id, member_id, secret_ref, scopes from app.ai_links where subject = $1", [sub]))
    .rows as { tenant_id: string; member_id: string; secret_ref: string; scopes: string }[];
const plainOf = (row: { tenant_id: string; member_id: string; secret_ref: string }) =>
  secrets.resolve(row.secret_ref, {
    tenantId: row.tenant_id,
    userId: row.member_id,
    role: "member",
    caller: "executor",
  });
/** 始める → 許す → 戻りを受ける、を通して連携済みにする */
async function link(u: { H: Record<string, string>; sub: string }) {
  const s = await start(u.H);
  issuer.claims = goodClaims(u.sub, s.p.get("nonce") ?? "");
  const r = await finish(u.H, s.p.get("state") ?? "");
  expect(r.status).toBe(200);
  return s;
}

describe("AI との連携の口（K-1951）", () => {
  it("K1951-API-001 設定の無い環境：状態を読む口は available.chatgpt が false・並びは空。始める口・戻りの口は 409 CONFLICT で、外へ 1 回も出ない", async () => {
    const u = await user();
    const list = await json<List>(call(appOff, "GET", "/ai-links", undefined, u.H));
    expect(list.data).toEqual({ available: { chatgpt: false }, items: [] });
    const a = await call(appOff, "POST", "/ai-links/chatgpt/start", {}, u.H);
    expect(a.status).toBe(409);
    expect((await json<Err>(a)).code).toBe("CONFLICT");
    const b = await call(appOff, "POST", "/ai-links/chatgpt/finish", { code: "c", state: "s".repeat(43) }, u.H);
    expect(b.status).toBe(409);
    expect((await json<Err>(b)).code).toBe("CONFLICT");
    expect(issuer.calls).toEqual([]);
  });

  it("K1951-API-002 ログインしていない：4 つの口はどれも 401 UNAUTHENTICATED で、外へ出ない", async () => {
    for (const [m, p, b] of [
      ["GET", "/ai-links", undefined],
      ["POST", "/ai-links/chatgpt/start", {}],
      ["POST", "/ai-links/chatgpt/finish", { code: "c", state: "s".repeat(43) }],
      ["DELETE", "/ai-links/chatgpt", undefined],
    ] as const) {
      const r = await call(app, m, p, b);
      expect(r.status, `${m} ${p}`).toBe(401);
      expect((await json<Err>(r)).code).toBe("UNAUTHENTICATED");
    }
    expect(issuer.calls).toEqual([]);
  });

  it("K1951-API-003 知らない提供元（gemini・claude）：始める・戻り・外す の道は無く、どれも 404 で、外へ出ず、途中の行も作らない", async () => {
    const u = await user();
    for (const provider of ["gemini", "claude"]) {
      for (const [m, p, b] of [
        ["POST", `/ai-links/${provider}/start`, {}],
        ["POST", `/ai-links/${provider}/finish`, { code: "c", state: "s".repeat(43) }],
        ["DELETE", `/ai-links/${provider}`, undefined],
      ] as const) {
        const r = await call(app, m, p, b, u.H);
        expect(r.status, `${m} ${p}`).toBe(404);
      }
    }
    expect(issuer.calls).toEqual([]);
    const list = await json<List>(call(app, "GET", "/ai-links", undefined, u.H));
    expect(list.data.items).toEqual([]);
  });

  it("K1951-API-004 始める：URL は発行元の案内に書かれた口・client ID・戻り先・求める範囲・S256。challenge は DB に置いた verifier の SHA-256。状態は「途中」", async () => {
    const u = await user();
    const s = await start(u.H);
    expect(`${s.url.origin}${s.url.pathname}`).toBe(`${ISSUER}/authorize`);
    expect(s.p.get("response_type")).toBe("code");
    expect(s.p.get("client_id")).toBe(SIWC.clientId);
    expect(s.p.get("redirect_uri")).toBe(SIWC.redirectUri);
    expect(s.p.get("scope")).toBe(SIWC.scopes);
    expect(s.p.get("code_challenge_method")).toBe("S256");
    const state = s.p.get("state") ?? "";
    expect(state.length).toBeGreaterThanOrEqual(43);
    const row = (await admin.query("select verifier, nonce from app.ai_link_attempts where state = $1", [state]))
      .rows[0] as { verifier: string; nonce: string };
    expect(s.p.get("nonce")).toBe(row.nonce);
    expect(s.p.get("code_challenge")).toBe(createHash("sha256").update(row.verifier, "ascii").digest("base64url"));
    expect(s.url.toString()).not.toContain(row.verifier);
    const list = await json<List>(call(app, "GET", "/ai-links", undefined, u.H));
    expect(list.data).toEqual({
      available: { chatgpt: true },
      items: [{ provider: "chatgpt", state: "waiting", linked_at: null }],
    });
    // もう一度始めると、前の途中は消えて 1 行だけ残る
    const again = await start(u.H);
    const n = await admin.query("select state from app.ai_link_attempts where state = any($1)", [
      [state, again.p.get("state")],
    ]);
    expect(n.rows.map((r: { state: string }) => r.state)).toEqual([again.p.get("state")]);
  });

  it("K1951-API-005 戻りを受ける（正常）：200 で linked。token の口には code・verifier・戻り先・client ID が渡る。token は応答に出ず、預け先にだけ在る。状態は「連携済み」", async () => {
    const u = await user();
    const s = await start(u.H);
    issuer.claims = goodClaims(u.sub, s.p.get("nonce") ?? "");
    const r = await finish(u.H, s.p.get("state") ?? "", "code-xyz");
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(JSON.parse(body)).toEqual({ data: { provider: "chatgpt", state: "linked" } });
    for (const secret of ["at-secret-1", "rt-secret-1"]) expect(body).not.toContain(secret);
    const tokenCall = issuer.calls.find((c) => c.url === `${ISSUER}/token`);
    const form = new URLSearchParams(tokenCall?.body ?? "");
    expect(tokenCall?.method).toBe("POST");
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("code")).toBe("code-xyz");
    expect(form.get("redirect_uri")).toBe(SIWC.redirectUri);
    expect(form.get("client_id")).toBe(SIWC.clientId);
    expect(
      createHash("sha256")
        .update(form.get("code_verifier") ?? "", "ascii")
        .digest("base64url"),
    ).toBe(s.p.get("code_challenge"));
    const rows = await rowsOf(u.sub);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.secret_ref).toMatch(/^sec_/);
    expect(rows[0]!.scopes).toBe(SIWC.scopes);
    const plain = await plainOf(rows[0]!);
    expect(plain.status).toBe("done");
    const kept = JSON.parse(plain.status === "done" ? plain.value : "{}") as Record<string, unknown>;
    expect(kept["access_token"]).toBe("at-secret-1");
    expect(kept["refresh_token"]).toBe("rt-secret-1");
    expect(typeof kept["expires_at"]).toBe("string");
    const list = await json<List>(call(app, "GET", "/ai-links", undefined, u.H));
    expect(list.data.items.map((i) => [i.provider, i.state])).toEqual([["chatgpt", "linked"]]);
    expect(JSON.stringify(list)).not.toContain("sec_");
  });

  it("K1951-API-006 state：知らない state・ほかの人の state は 404 NOT_FOUND。同じ state の 2 回目も 404（1 回しか使えない）。どれも連携の行は増えない", async () => {
    const u = await user();
    const other = await user();
    const s = await start(u.H);
    const state = s.p.get("state") ?? "";
    issuer.claims = goodClaims(u.sub, s.p.get("nonce") ?? "");
    const unknown = await finish(u.H, "x".repeat(43));
    expect(unknown.status).toBe(404);
    expect((await json<Err>(unknown)).code).toBe("NOT_FOUND");
    const stolen = await finish(other.H, state);
    expect(stolen.status).toBe(404);
    expect(await rowsOf(u.sub)).toHaveLength(0);
    // ほかの人が出しても、本人の途中は消えていない
    expect((await finish(u.H, state)).status).toBe(200);
    const twice = await finish(u.H, state);
    expect(twice.status).toBe(404);
    expect(await rowsOf(u.sub)).toHaveLength(1);
  });

  it("K1951-API-007 期限：寿命を過ぎた途中の戻りは 410 GONE で、発行元の token の口へ出ない。連携の行は増えない", async () => {
    const u = await user();
    const s = await start(u.H);
    const state = s.p.get("state") ?? "";
    await admin.query("update app.ai_link_attempts set expires_at = now() - interval '1 second' where state = $1", [
      state,
    ]);
    issuer.calls = [];
    const r = await finish(u.H, state);
    expect(r.status).toBe(410);
    expect((await json<Err>(r)).code).toBe("GONE");
    expect(issuer.calls).toEqual([]);
    expect(await rowsOf(u.sub)).toHaveLength(0);
  });

  it("K1951-API-008 ID token：別の鍵の署名・nonce 違い・宛先違い・発行元違い・期限切れ・本人の id なし は、どれも 409 CONFLICT で連携の行も預けた物も増えない", async () => {
    const cases: [string, (c: Record<string, unknown>) => Record<string, unknown>, Issuer["sign"]][] = [
      ["別の鍵の署名", (c) => c, { key: otherRsa.privateKey }],
      ["nonce 違い", (c) => ({ ...c, nonce: "ほかの nonce" }), {}],
      ["宛先違い", (c) => ({ ...c, aud: "oaiapp_someone_else" }), {}],
      ["発行元違い", (c) => ({ ...c, iss: "https://evil.example.test" }), {}],
      ["期限切れ", (c) => ({ ...c, exp: NOW_SEC - 3600 }), {}],
      ["本人の id なし", (c) => ({ ...c, sub: "" }), {}],
    ];
    for (const [name, change, sign] of cases) {
      const u = await user();
      const s = await start(u.H);
      issuer.claims = change(goodClaims(u.sub, s.p.get("nonce") ?? ""));
      issuer.sign = sign;
      const r = await finish(u.H, s.p.get("state") ?? "");
      expect(r.status, name).toBe(409);
      expect((await json<Err>(r)).code, name).toBe("CONFLICT");
      expect(await rowsOf(u.sub), name).toHaveLength(0);
    }
  });

  it("K1951-API-009 範囲：発行元が返した範囲に、プランを使う範囲（plan.use）が無い → 409 CONFLICT で連携済みにしない。範囲を返さない発行元は求めた範囲と同じ扱いで通る", async () => {
    const u = await user();
    const s = await start(u.H);
    issuer.claims = goodClaims(u.sub, s.p.get("nonce") ?? "");
    issuer.scope = "openid profile";
    const r = await finish(u.H, s.p.get("state") ?? "");
    expect(r.status).toBe(409);
    expect((await json<Err>(r)).code).toBe("CONFLICT");
    expect(await rowsOf(u.sub)).toHaveLength(0);
    const s2 = await start(u.H);
    issuer.claims = goodClaims(u.sub, s2.p.get("nonce") ?? "");
    issuer.scope = null;
    expect((await finish(u.H, s2.p.get("state") ?? "")).status).toBe(200);
    expect((await rowsOf(u.sub))[0]!.scopes).toBe(SIWC.scopes);
  });

  it("K1951-API-010 発行元の失敗：token の口が断る（400）→ 409 CONFLICT。案内が 500・案内の発行元の名前が違う・案内の口が許した名前の外・S256 が無い → 始める口は 502 EXTERNAL_FAILED。戻りの口も、案内が落ちていれば 502。どれも連携の行は増えない", async () => {
    const u = await user();
    const s = await start(u.H);
    issuer.claims = goodClaims(u.sub, s.p.get("nonce") ?? "");
    issuer.tokenStatus = 400;
    const refused = await finish(u.H, s.p.get("state") ?? "");
    expect(refused.status).toBe(409);
    expect((await json<Err>(refused)).code).toBe("CONFLICT");
    const broken: [string, () => void][] = [
      ["案内が 500", () => void (issuer.discoveryStatus = 500)],
      [
        "発行元の名前が違う",
        () => void (issuer.discovery = { ...baseDiscovery(), issuer: "https://evil.example.test" }),
      ],
      [
        "口が許した名前の外",
        () => void (issuer.discovery = { ...baseDiscovery(), token_endpoint: "https://token.evil.test/token" }),
      ],
      [
        "口が https でない",
        () => void (issuer.discovery = { ...baseDiscovery(), jwks_uri: "http://auth.example.test/jwks" }),
      ],
      [
        "S256 が無い",
        () => void (issuer.discovery = { ...baseDiscovery(), code_challenge_methods_supported: ["plain"] }),
      ],
    ];
    for (const [name, breakIt] of broken) {
      breakIt();
      const r = await call(app, "POST", "/ai-links/chatgpt/start", {}, u.H);
      expect(r.status, name).toBe(502);
      expect((await json<Err>(r)).code, name).toBe("EXTERNAL_FAILED");
      issuer.discovery = baseDiscovery();
      issuer.discoveryStatus = 200;
    }
    // 戻りの口：始めた後に発行元の案内が落ちた → 502（途中の行は使い切るので、もう一度始める）
    const s3 = await start(u.H);
    issuer.claims = goodClaims(u.sub, s3.p.get("nonce") ?? "");
    issuer.discoveryStatus = 500;
    const lost = await finish(u.H, s3.p.get("state") ?? "");
    expect(lost.status).toBe(502);
    expect((await json<Err>(lost)).code).toBe("EXTERNAL_FAILED");
    issuer.discoveryStatus = 200;
    expect(await rowsOf(u.sub)).toHaveLength(0);
    expect(issuer.calls.some((c) => c.url.includes("evil"))).toBe(false);
  });

  it("K1951-API-011 連携し直す：2 回目の連携で行は 1 行のまま・参照は新しい物に替わり、前に預けた token は失効している", async () => {
    const u = await user();
    await link(u);
    const first = (await rowsOf(u.sub))[0]!;
    await link(u);
    const rows = await rowsOf(u.sub);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.secret_ref).not.toBe(first.secret_ref);
    expect((await plainOf(first)).status).not.toBe("done");
    expect((await plainOf(rows[0]!)).status).toBe("done");
  });

  it("K1951-API-012 外す：200 で unlinked・発行元の取り消す口に refresh token が渡る（upstream は revoked）。状態は空・預けた token は失効。もう一度外すと 404 NOT_FOUND。取り消す口が落ちていても外れる（upstream は failed）", async () => {
    const u = await user();
    await link(u);
    const row = (await rowsOf(u.sub))[0]!;
    issuer.calls = [];
    const r = await call(app, "DELETE", "/ai-links/chatgpt", undefined, u.H);
    expect(r.status).toBe(200);
    expect(await json(r)).toEqual({ data: { provider: "chatgpt", state: "unlinked", upstream: "revoked" } });
    const revoke = issuer.calls.find((c) => c.url === `${ISSUER}/revoke`);
    expect(new URLSearchParams(revoke?.body ?? "").get("token")).toBe("rt-secret-1");
    expect(await rowsOf(u.sub)).toHaveLength(0);
    expect((await plainOf(row)).status).not.toBe("done");
    const list = await json<List>(call(app, "GET", "/ai-links", undefined, u.H));
    expect(list.data.items).toEqual([]);
    const again = await call(app, "DELETE", "/ai-links/chatgpt", undefined, u.H);
    expect(again.status).toBe(404);
    expect((await json<Err>(again)).code).toBe("NOT_FOUND");
    // 取り消す口が落ちている
    await link(u);
    const row2 = (await rowsOf(u.sub))[0]!;
    issuer.revokeStatus = 503;
    const down = await call(app, "DELETE", "/ai-links/chatgpt", undefined, u.H);
    expect(down.status).toBe(200);
    expect(await json(down)).toEqual({ data: { provider: "chatgpt", state: "unlinked", upstream: "failed" } });
    expect(await rowsOf(u.sub)).toHaveLength(0);
    expect((await plainOf(row2)).status).not.toBe("done");
  });

  it("K1951-API-013 入力：code が無い・空・字でない は 422 VALIDATION_ERROR（details の field は code）、state が無い・200 字より長い は 422（field は state）。知らない欄も 422。途中の行は消えない", async () => {
    const u = await user();
    const s = await start(u.H);
    const state = s.p.get("state") ?? "";
    for (const [body, field] of [
      [{ state }, "code"],
      [{ code: "", state }, "code"],
      [{ code: 5, state }, "code"],
      [{ code: "c" }, "state"],
      [{ code: "c", state: "s".repeat(201) }, "state"],
    ] as const) {
      const r = await call(app, "POST", "/ai-links/chatgpt/finish", body, u.H);
      expect(r.status, JSON.stringify(body)).toBe(422);
      const e = await json<Err>(r);
      expect(e.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(e.details), JSON.stringify(body)).toContain(field);
    }
    const extra = await call(app, "POST", "/ai-links/chatgpt/finish", { code: "c", state, more: 1 }, u.H);
    expect(extra.status).toBe(422);
    const extraStart = await call(app, "POST", "/ai-links/chatgpt/start", { more: 1 }, u.H);
    expect(extraStart.status).toBe(422);
    issuer.claims = goodClaims(u.sub, s.p.get("nonce") ?? "");
    expect((await finish(u.H, state)).status).toBe(200);
  });
});

describe("公式のログインの口の部品（K-1951）", () => {
  it("K1951-API-014 設定の読み方：4 つとも無ければ null。一部だけ・発行元が https でない・範囲に openid が無い は投げる。4 つ在れば末尾の / と余分な空白を落として返す", () => {
    expect(siwcFrom({})).toBeNull();
    const all = {
      OPENAI_SIWC_ISSUER: "https://auth.example.test/",
      OPENAI_SIWC_CLIENT_ID: " oaiapp_x ",
      OPENAI_SIWC_REDIRECT_URI: "https://kaname.example.test/cb",
      OPENAI_SIWC_SCOPES: " openid   plan.use ",
    };
    expect(siwcFrom(all)).toEqual({
      issuer: "https://auth.example.test",
      clientId: "oaiapp_x",
      redirectUri: "https://kaname.example.test/cb",
      scopes: "openid plan.use",
    });
    expect(() => siwcFrom({ ...all, OPENAI_SIWC_CLIENT_ID: "" })).toThrow(/OPENAI_SIWC_CLIENT_ID/);
    expect(() => siwcFrom({ ...all, OPENAI_SIWC_ISSUER: "http://auth.example.test" })).toThrow(/https/);
    expect(() => siwcFrom({ ...all, OPENAI_SIWC_REDIRECT_URI: "http://kaname.example.test/cb" })).toThrow(/https/);
    expect(() => siwcFrom({ ...all, OPENAI_SIWC_SCOPES: "profile plan.use" })).toThrow(/openid/);
    expect(siwcFrom({ ...all, OPENAI_SIWC_REDIRECT_URI: "http://localhost:3123/cb" })?.redirectUri).toBe(
      "http://localhost:3123/cb",
    );
  });

  it("K1951-API-015 ID token の確かめ：ES256 の正しい署名は通り本人の id が返る。署名の方式が none・HS256 は通さない。宛先が並びでも中に client ID が在れば通る", () => {
    const want = { issuer: ISSUER, clientId: SIWC.clientId, nonce: "n-1", nowMs: NOW_MS };
    const claims = { ...goodClaims("sub-ec", "n-1"), aud: ["other", SIWC.clientId] };
    expect(verifyIdToken(idToken(claims, { alg: "ES256" }), JWKS, want)).toEqual({ ok: true, sub: "sub-ec" });
    const none = `${seg({ alg: "none" })}.${seg(claims)}.`;
    expect(verifyIdToken(none, JWKS, want).ok).toBe(false);
    const hs = `${seg({ alg: "HS256", kid: "k-rsa" })}.${seg(claims)}.${Buffer.from("x").toString("base64url")}`;
    expect(verifyIdToken(hs, JWKS, want).ok).toBe(false);
    expect(verifyIdToken("a.b", JWKS, want).ok).toBe(false);
    // RS256 の印に ES256 の鍵の kid を付けても通らない
    expect(verifyIdToken(idToken(claims, { alg: "RS256", kid: "k-ec" }), JWKS, want).ok).toBe(false);
  });

  it("K1951-API-016 宛先と範囲：発行元と同じ名前・親の名前の下だけを許す。本人確認だけの範囲（openid・profile・email・offline_access）は足りない物に数えない", () => {
    const get = { actionRef: "siwc.get" };
    expect(siwcDestinationAllowed(SIWC, { ...get, destination: "auth.example.test" })).toBe(true);
    expect(siwcDestinationAllowed(SIWC, { ...get, destination: "api.example.test" })).toBe(true);
    expect(siwcDestinationAllowed(SIWC, { ...get, destination: "example.test.evil.com" })).toBe(false);
    expect(siwcDestinationAllowed(SIWC, { ...get, destination: "evilexample.test" })).toBe(false);
    expect(siwcDestinationAllowed(null, { ...get, destination: "auth.example.test" })).toBe(false);
    expect(siwcDestinationAllowed(SIWC, { actionRef: "http.request", destination: "auth.example.test" })).toBe(false);
    expect(missingScopes("openid profile offline_access plan.use", "openid plan.use")).toEqual([]);
    expect(missingScopes("openid profile offline_access plan.use", "openid profile")).toEqual(["plan.use"]);
    expect(missingScopes("openid plan.use", null)).toEqual([]);
  });
});
