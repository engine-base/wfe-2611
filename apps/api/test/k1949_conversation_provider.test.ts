// K-1949「会話ごとに動かす AI（提供元）を持つ」の試験（口・本物の Postgres・RLS あり）。名前の頭の行 ID（K1949-API-…）は 11_tickets/K-1949.md の表に 1 対 1 で結ぶ。
//   土台（登録・PC をつなぐ・前の道すじの向け直し）は apps/api/test/agent_chat.test.ts と同じ。PC の自己診断（sessions.health）は管理者の接続で直に置く。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createAuth } from "@kaname/auth";
import { createDeviceResolver, createSessionResolver } from "@kaname/auth/resolver";
import { createPool } from "@kaname/db/pool";
import { createRepository } from "@kaname/db/repository";
import { MemoryVault, SecretsGateway } from "@kaname/secrets";
import { ObjectStore } from "@kaname/storage";
import { localDriver } from "@kaname/storage/local";
import { createApp } from "../src/app.js";
import { authExt } from "../src/auth/ext.js";
import { keepAuth, verifiedUser } from "./_pending.js";
import { pairForTest } from "./bridge_pair.js";
import { isMovedBridgePath, oldBridge, type OldBridge } from "./bridge_contract.js";
import { withDevice } from "../src/middleware/tenant.js";
import { delegateHooks } from "../src/hooks/delegate.js";

const DB_PKG = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "packages", "db");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const PW = "Str0ng-Passw0rd!";
const sent: { to: string; url: string; kind: string }[] = [];
let app: ReturnType<typeof createApp>;
let admin: pg.Pool;
const X = "/api/auth-ext";
// 前の道すじ 5 本（take・progress・finish・control・tool）は契約の口へ向け直す（K-62・apps/api/test/bridge_contract.ts）
let ob: OldBridge | undefined;
const viaContract = (): OldBridge => (ob ??= oldBridge(app));
const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  isMovedBridgePath(path)
    ? viaContract().call(path, body, headers)
    : app.request(`http://localhost${X}${path}`, {
        method,
        headers: { "content-type": "application/json", ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
const post = (path: string, body: unknown, h: Record<string, string> = {}) => req("POST", path, body, h);
const json = async <T>(r: Response | Promise<Response>) => ((await (await r).json()) as { data: T }).data;
const uniq = () => `qa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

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
  const secrets = new SecretsGateway(repo, new MemoryVault(), Buffer.alloc(32, 9));
  const objects = new ObjectStore(repo, localDriver(mkdtempSync(join(tmpdir(), "kaname-obj-"))), {
    signingSecret: "test-files",
    maxBytes: 1024 * 1024,
  });
  app = createApp({
    repo,
    auth,
    // PC の口は契約の口（K-57・K-62）。PC の印で解き、振る舞いは delegate の hooks
    resolve: withDevice(createSessionResolver(auth, appPool), createDeviceResolver(appPool)) as never,
    contract: { hooks: { ...delegateHooks(appPool) } },
    authExt: authExt({
      auth,
      appPool,
      authPool: new pg.Pool({ connectionString: AUTH_URL, max: 2 }),
      repo,
      secrets,
      objects,
      mailer: async (m) => void sent.push({ to: m.to, url: m.url, kind: m.kind }),
      config: {
        secretsMasterKey: "test-master",
        baseUrl: "http://localhost:3001",
        webBaseUrl: "http://localhost:3123",
        opsEmail: "ops@example.com",
        env: "test" as const,
      },
    }),
  });
}, 60_000);

/** 登録（確認メールを通す）→ PC を 1 台つなぐ。health は PC の自己診断の行（無ければ古い Bridge と同じ「行なし」） */
async function ready(health?: unknown[]) {
  const email = `${uniq()}@example.com`;
  const ver = await verifiedUser(AUTH_URL, { email, password: PW, companyName: "K" });
  const H = { authorization: `Bearer ${ver.token}` };
  const bp = await pairForTest(admin, email);
  const B = { "x-bridge-session": bp.token };
  if (health) await setHealth(bp.sid, health);
  return { H, B, member: bp.member, sid: bp.sid };
}
const setHealth = (sid: string, health: unknown[]) =>
  admin.query("update sessions set health = $2::jsonb, health_at = now() where id = $1", [sid, JSON.stringify(health)]);
const CLAUDE_ROW = { name: "本人のサブスクの Claude Code がある", ok: true, detail: "" };
const codexRow = (name: string, ok: boolean) => ({ name, ok, detail: "", provider: "codex" });
const CODEX_OK = [CLAUDE_ROW, codexRow("Codex がある", true), codexRow("ChatGPT にログインできている", true)];
const CODEX_LOGIN_MISSING = [
  CLAUDE_ROW,
  codexRow("Codex がある", true),
  codexRow("ChatGPT にログインできている", false),
];
const providerOf = async (conv: string) =>
  (await admin.query<{ provider: string }>("select provider from conversations where id = $1", [conv])).rows[0]
    ?.provider;
const convCount = async (member: string) =>
  Number(
    (await admin.query<{ n: string }>("select count(*) as n from conversations where owner_member_id = $1", [member]))
      .rows[0]!.n,
  );
const jobCount = async (member: string) =>
  Number(
    (await admin.query<{ n: string }>("select count(*) as n from bridge_jobs where member_id = $1", [member])).rows[0]!
      .n,
  );
type Taken = { job_id: string; provider?: string; conversation_id: string | null } | null;
const take = (B: Record<string, string>) => json<Taken>(post("/bridge/take", { protocol: 5 }, B));
const errOf = async (r: Response) => (await r.json()) as { code?: string; message?: string; field?: string };
const fn = async (sql: string, args: unknown[]) => (await admin.query<{ v: unknown }>(sql, args)).rows[0]!.v;

describe("K-1949 会話ごとに動かす AI（提供元）を持つ（口・本物の DB）", () => {
  it("K1949-API-001 AI を送らずに会話を作って言う：会話の提供元は claude・PC に渡る仕事の provider も claude", async () => {
    const { H, B } = await ready();
    const c = await json<{ conversation_id: string }>(post("/agent/conversations", {}, H));
    expect(await providerOf(c.conversation_id)).toBe("claude");
    const s = await json<{ job_id: string }>(
      post("/agent/say", { text: "こんにちは", conversation_id: c.conversation_id }, H),
    );
    const job = await take(B);
    expect(job?.job_id).toBe(s.job_id);
    expect(job?.provider).toBe("claude");
  });

  it("K1949-API-002 知らない AI（gemini・数・空の字）：会話を作る口も言う口も 422（field は provider）・会話も仕事も増えない", async () => {
    const { H, member } = await ready(CODEX_OK);
    for (const provider of ["gemini", 1, "", "Codex"]) {
      const a = await post("/agent/conversations", { provider }, H);
      expect(a.status, String(provider)).toBe(422);
      expect((await errOf(a)).field).toBe("provider");
      const b = await post("/agent/say", { text: "こんにちは", provider }, H);
      expect(b.status, String(provider)).toBe(422);
      expect((await errOf(b)).field).toBe("provider");
    }
    expect(await convCount(member)).toBe(0);
    expect(await jobCount(member)).toBe(0);
  });

  it("K1949-API-003 codex を選ぶが、PC の自己診断に codex の行が無い（古い Bridge）：409 PROVIDER_NOT_READY・会話も仕事も増えない", async () => {
    const { H, member } = await ready([CLAUDE_ROW]);
    const a = await post("/agent/conversations", { provider: "codex" }, H);
    expect(a.status).toBe(409);
    const e = await errOf(a);
    expect(e.code).toBe("PROVIDER_NOT_READY");
    expect(e.message).toBe("この PC では、選んだ AI がまだ使えません。設定で連携してから、もう一度選んでください");
    const b = await post("/agent/say", { text: "こんにちは", provider: "codex" }, H);
    expect(b.status).toBe(409);
    expect((await errOf(b)).code).toBe("PROVIDER_NOT_READY");
    expect(await convCount(member)).toBe(0);
    expect(await jobCount(member)).toBe(0);
  });

  it("K1949-API-004 codex の行が全部 ok の PC で codex を選ぶ：201・会話の提供元は codex・その会話の仕事の provider は codex", async () => {
    const { H, B } = await ready(CODEX_OK);
    const r = await post("/agent/conversations", { provider: "codex" }, H);
    expect(r.status, await r.clone().text()).toBe(201);
    const c = await json<{ conversation_id: string }>(r);
    expect(await providerOf(c.conversation_id)).toBe("codex");
    const s = await json<{ job_id: string }>(
      post("/agent/say", { text: "こんにちは", conversation_id: c.conversation_id }, H),
    );
    const job = await take(B);
    expect(job?.job_id).toBe(s.job_id);
    expect(job?.provider).toBe("codex");
  });

  it("K1949-API-005 codex の行のうち 1 つが ok でない（ログインしていない）：409 PROVIDER_NOT_READY・会話は増えない", async () => {
    const { H, member } = await ready(CODEX_LOGIN_MISSING);
    const a = await post("/agent/conversations", { provider: "codex" }, H);
    expect(a.status).toBe(409);
    expect((await errOf(a)).code).toBe("PROVIDER_NOT_READY");
    expect(await convCount(member)).toBe(0);
  });

  it("K1949-API-006 もう仕事が在る claude の会話に codex で言う：409 PROVIDER_LOCKED・提供元は claude のまま・仕事は増えない。同じ AI（claude）を送るのは通る", async () => {
    const { H, member } = await ready(CODEX_OK);
    const s = await json<{ conversation_id: string }>(post("/agent/say", { text: "はじめ" }, H));
    const before = await jobCount(member);
    const r = await post("/agent/say", { text: "続き", conversation_id: s.conversation_id, provider: "codex" }, H);
    expect(r.status).toBe(409);
    const e = await errOf(r);
    expect(e.code).toBe("PROVIDER_LOCKED");
    expect(e.message).toBe("この会話は、途中で AI を替えられません。新しい会話で選んでください");
    expect(await providerOf(s.conversation_id)).toBe("claude");
    expect(await jobCount(member)).toBe(before);
    const same = await post("/agent/say", { text: "続き", conversation_id: s.conversation_id, provider: "claude" }, H);
    expect(same.status, await same.clone().text()).toBe(201);
    expect(await jobCount(member)).toBe(before + 1);
  });

  it("K1949-API-007 仕事がまだ無い会話は、言うときに codex に決められる（最初の 1 回）", async () => {
    const { H, B } = await ready(CODEX_OK);
    const c = await json<{ conversation_id: string }>(post("/agent/conversations", {}, H));
    const s = await post(
      "/agent/say",
      { text: "こんにちは", conversation_id: c.conversation_id, provider: "codex" },
      H,
    );
    expect(s.status, await s.clone().text()).toBe(201);
    expect(await providerOf(c.conversation_id)).toBe("codex");
    expect((await take(B))?.provider).toBe("codex");
  });

  it("K1949-API-008 codex の会話を直して送り直す（分かれた会話）：新しい会話の提供元も codex・仕事の provider も codex", async () => {
    const { H, B } = await ready(CODEX_OK);
    const c = await json<{ conversation_id: string }>(post("/agent/conversations", { provider: "codex" }, H));
    const a = await json<{ job_id: string }>(
      post("/agent/say", { text: "今月の売上は", conversation_id: c.conversation_id }, H),
    );
    await take(B);
    await post("/bridge/finish", { job_id: a.job_id, state: "done", result: "120 万円です" }, B);
    const st = await json<{ messages: { id: string; who: string; text: string }[] }>(
      req("GET", `/agent/state?conversation_id=${c.conversation_id}`, undefined, H),
    );
    const edited = st.messages.find((m) => m.text === "今月の売上は")!;
    const r = await json<{ conversation_id: string; job_id: string }>(
      post("/agent/say", { text: "先月の売上は", conversation_id: c.conversation_id, branch_from: edited.id }, H),
    );
    expect(r.conversation_id).not.toBe(c.conversation_id);
    expect(await providerOf(r.conversation_id)).toBe("codex");
    const job = await take(B);
    expect(job?.job_id).toBe(r.job_id);
    expect(job?.provider).toBe("codex");
  });

  it("K1949-API-009 DB の関数：ほかの人の会話は not_found・知らない値は invalid・外した PC は使える数に入れない", async () => {
    const mine = await ready(CODEX_OK);
    const other = await ready(CODEX_OK);
    const c = await json<{ conversation_id: string }>(post("/agent/conversations", {}, mine.H));
    const set = "select app.agent_conversation_provider($1, $2, $3) as v";
    expect(await fn(set, [other.member, c.conversation_id, "codex"])).toBe("not_found");
    expect(await fn(set, [mine.member, c.conversation_id, "gemini"])).toBe("invalid");
    expect(await fn(set, [mine.member, c.conversation_id, null])).toBe("invalid");
    expect(await providerOf(c.conversation_id)).toBe("claude");
    const readySql = "select app.agent_provider_ready($1, $2) as v";
    expect(await fn(readySql, [mine.member, "codex"])).toBe(true);
    expect(await fn(readySql, [mine.member, "claude"])).toBe(true);
    expect(await fn(readySql, [mine.member, "gemini"])).toBe(false);
    await admin.query("update sessions set revoked_at = now() where id = $1", [mine.sid]);
    expect(await fn(readySql, [mine.member, "codex"])).toBe(false);
    expect(await fn(set, [mine.member, c.conversation_id, "codex"])).toBe("not_ready");
  });

  it("K1949-API-010 DB の関数：自己診断が並びでない（null・物）PC は codex を使えない。ほかの人の PC の印では仕事の提供元を読めない（claude が返る）", async () => {
    const p = await ready();
    const readySql = "select app.agent_provider_ready($1, $2) as v";
    expect(await fn(readySql, [p.member, "codex"])).toBe(false);
    await admin.query("update sessions set health = $2::jsonb where id = $1", [
      p.sid,
      JSON.stringify({ provider: "codex", ok: true }),
    ]);
    expect(await fn(readySql, [p.member, "codex"])).toBe(false);
    const q = await ready(CODEX_OK);
    const c = await json<{ conversation_id: string }>(post("/agent/conversations", { provider: "codex" }, q.H));
    const s = await json<{ job_id: string }>(
      post("/agent/say", { text: "こんにちは", conversation_id: c.conversation_id }, q.H),
    );
    const read = "select app.bridge_job_provider($1, $2) as v";
    expect(await fn(read, [q.sid, s.job_id])).toBe("codex");
    expect(await fn(read, [p.sid, s.job_id])).toBe("claude");
    expect(await fn(read, [q.sid, "00000000-0000-4000-8000-000000000000"])).toBe("claude");
  });
});
