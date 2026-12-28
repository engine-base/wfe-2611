// K-1952「ChatGPT をサーバーの側で動かす」の単体の試験（口・本物の DB・作り物の発行元と答えを作る口）。
//   名前の頭の行 ID（K1952-API-…）は 11_tickets/K-1952.md の行の表と 1 対 1。土台は F5/talk.harness.ts。
// 口：POST /api/v1/conversations/:id/messages ← { text, provider: "chatgpt" } → 201（サーバーの仕事が running で 1 つ）
// 係：runServerTalk（仕事を取る → token を読む・取り直す → 答えを作る口 → 答えか止まった訳を書いて仕事を終える）
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { ActionGateway, RateLimiter } from "@kaname/actions";
import type { SiwcConfig } from "@kaname/config";
import { createRepository } from "@kaname/db/repository";
import { MemoryVault, SecretsGateway } from "@kaname/secrets";
import { resetWorkIdle } from "../../../src/features/F1/password-reset/index.js";
import { answerTextOf, registerSiwc, siwcDestinationAllowed } from "../../../src/features/F10/me/ai-link-oidc.js";
import { AI_LINK_SECRET_KIND } from "../../../src/features/F10/me/ai-link.js";
import { runServerTalk, WHY, type AiTalkDeps } from "../../../src/features/F5/talk/ai-server-run.js";
import { setupTalk, type Person, type World } from "./talk.harness.js";

const h = setupTalk(["talk-say"], ["sendConversationMessage", "stopConversation"]);

type Row = Record<string, unknown>;
const ISSUER = "https://auth.example.test";
const API = "https://api.example.test/v1";
const SIWC: SiwcConfig = {
  issuer: ISSUER,
  clientId: "oaiapp_test",
  redirectUri: "https://kaname.example.test/account/ai/callback",
  scopes: "openid offline_access plan.use",
  apiBase: API,
  model: "model-test",
};
const NOW_MS = Date.now();
/** 設定から 1 つ欠けた形 */
const without = (k: "apiBase" | "model"): SiwcConfig =>
  Object.fromEntries(Object.entries(SIWC).filter(([key]) => key !== k)) as unknown as SiwcConfig;

/** 作り物の発行元と答えを作る口。受けた要求は calls に残す */
const far = {
  /** 答えを作る口の答え方（呼ばれた順に 1 つずつ使う。尽きたら最後の物） */
  answers: [{ status: 200, body: { output_text: "こんにちは。" } as unknown }],
  tokenStatus: 200,
  calls: [] as { method: string; url: string; body: string; auth: string }[],
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fakeFetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const headers = new Headers(init?.headers);
  far.calls.push({
    method: init?.method ?? "GET",
    url,
    body: typeof init?.body === "string" ? init.body : "",
    auth: headers.get("authorization") ?? "",
  });
  const u = new URL(url);
  if (u.pathname === "/.well-known/openid-configuration")
    return reply(200, {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      jwks_uri: `${ISSUER}/jwks`,
      code_challenge_methods_supported: ["S256"],
    });
  if (u.pathname === "/token") {
    if (far.tokenStatus !== 200) return reply(far.tokenStatus, { error: "invalid_grant" });
    return reply(200, { access_token: "at-new", refresh_token: "rt-new", token_type: "Bearer", expires_in: 3600 });
  }
  if (u.pathname === "/v1/responses") {
    const n = far.calls.filter((c) => c.url.endsWith("/v1/responses")).length;
    const a = far.answers[Math.min(n - 1, far.answers.length - 1)]!;
    return reply(a.status, a.body);
  }
  return reply(404, {});
}) as typeof fetch;

let made: { deps: AiTalkDeps; secrets: SecretsGateway } | null = null;
const tools = async (siwc: SiwcConfig | null = SIWC) => {
  if (!made) {
    const repo = await createRepository(h.f.pool);
    const secrets = new SecretsGateway(repo, new MemoryVault(), Buffer.alloc(32, 7));
    const actions = new ActionGateway(
      repo,
      { policy: async () => "auto" as const, destinationAllowed: async (r) => siwcDestinationAllowed(SIWC, r) },
      new RateLimiter(10_000),
      5_000,
      fakeFetch,
    );
    registerSiwc(actions);
    made = { deps: { appPool: h.f.pool, secrets, actions, siwc: SIWC }, secrets };
  }
  return { ...made, deps: { ...made.deps, siwc } };
};
const ctxOf = (p: Person) => ({ tenantId: p.tenantId, userId: p.id, role: "member" as const });
const q = async <T extends Row>(sql: string, p: unknown[] = []): Promise<T[]> =>
  (await h.f.admin.query<T>(sql, p)).rows;
const say = (who: Person, conv: string, body: unknown) =>
  h.call(who, "POST", `/conversations/${conv}/messages`, { body });
const jobsOf = (conv: string) =>
  q<{ id: string; state_id: string; runner: string; stopped_reason: string | null; result: string | null }>(
    "select id, state_id, runner, stopped_reason, result from bridge_jobs where conversation_id = $1 and deleted_at is null order by created_at, id",
    [conv],
  );
const msgsOf = (conv: string) =>
  q<{ body: string; kind: string; job_id: string | null }>(
    "select body, kind, job_id from messages where conversation_id = $1 and deleted_at is null order by created_at, id",
    [conv],
  );
/** ChatGPT と連携済みにする（token は預かり先に置き、連携の行は参照だけ） */
async function link(p: Person, o: { expiresInSec?: number | null; refresh?: string | null } = {}) {
  const t = await tools();
  const exp = o.expiresInSec === undefined ? 3600 : o.expiresInSec;
  const stored = await t.secrets.store(
    ctxOf(p),
    AI_LINK_SECRET_KIND,
    JSON.stringify({
      access_token: "at-old",
      refresh_token: o.refresh === undefined ? "rt-old" : o.refresh,
      token_type: "Bearer",
      expires_at: exp === null ? null : new Date(NOW_MS + exp * 1000).toISOString(),
    }),
  );
  if (stored.status !== "done" || typeof stored.value === "string") throw new Error("預けられなかった");
  await h.f.admin.query("select app.ai_link_save($1, $2, $3, $4, $5)", [
    p.id,
    "chatgpt",
    `sub-${p.id}`,
    SIWC.scopes,
    stored.value.ref,
  ]);
  return stored.value.ref;
}
const refOf = async (p: Person) =>
  (await q<{ secret_ref: string }>("select secret_ref from app.ai_links where member_id = $1", [p.id]))[0]?.secret_ref;
/** 連携して ChatGPT に言い、サーバーの仕事の id を返す（口の後ろの係は、設定の無い組み立てなので仕事を終える。試験は自分で仕事を作り直す） */
async function queued(w: World, text = "見積の合計を教えて") {
  const c = await h.conversation(w, w.me);
  const r = await h.f.admin.query<{ v: Row }>("select app.clone_talk_say_with($1, $2, $3, $4) as v", [
    w.me.id,
    c,
    text,
    "chatgpt",
  ]);
  const v = r.rows[0]!.v;
  expect(v["runner"]).toBe("server");
  return { conv: c, job: String(v["job_id"]) };
}
const fresh = () => {
  far.answers = [{ status: 200, body: { output_text: "こんにちは。" } }];
  far.tokenStatus = 200;
  far.calls = [];
};

describe("K-1952 言う口（provider）", () => {
  it("K1952-API-001 ChatGPT を選んで言う：PC が無くても 201。人の言葉の行 1 つと、サーバーの仕事（runner server・最初から running）が 1 つ。証跡 1（字は入れない・provider は chatgpt）", async () => {
    fresh();
    const w = await h.world("k1952-001");
    await link(w.me);
    const c = await h.conversation(w, w.me, { title: null });
    const r = await say(w.me, c, { text: "セイコー様の見積の合計は？", provider: "chatgpt" });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await h.json(r)).data as Record<string, string>;
    expect(Object.keys(d).sort()).toEqual(["conversation_id", "id", "job_id"]);
    await resetWorkIdle();
    const js = await jobsOf(c);
    expect(js).toHaveLength(1);
    expect(js[0]).toMatchObject({ id: d["job_id"], runner: "server" });
    expect((await msgsOf(c))[0]).toEqual({ body: "セイコー様の見積の合計は？", kind: "human", job_id: d["job_id"] });
    const aud = await q<{ payload: Row }>(
      "select payload from audit_events where tenant_id = $1 and action = 'clone_talk.say'",
      [w.tenantId],
    );
    expect(aud).toHaveLength(1);
    expect(aud[0]!.payload["provider"]).toBe("chatgpt");
    expect(JSON.stringify(aud[0]!.payload)).not.toContain("セイコー");
  });

  it("K1952-API-002 ChatGPT と連携していない人が ChatGPT を選ぶ：409（code CONFLICT）。行も仕事も証跡も増えない", async () => {
    const w = await h.world("k1952-002");
    const c = await h.conversation(w, w.me);
    const r = await say(w.me, c, { text: "こんにちは", provider: "chatgpt" });
    expect(r.status).toBe(409);
    expect((await h.json(r))["code"]).toBe("CONFLICT");
    expect(await msgsOf(c)).toEqual([]);
    expect(await jobsOf(c)).toEqual([]);
    expect(
      await h.count("select count(*) as n from audit_events where tenant_id = $1 and action = 'clone_talk.say'", [
        w.tenantId,
      ]),
    ).toBe(0);
  });

  it("K1952-API-003 provider の形：claude・chatgpt でない字・文字でない は 422（欄は provider）で何も変わらない。provider を付けない・claude は今までどおり PC の AI（PC が無ければ 409・E-TALK-010）", async () => {
    const w = await h.world("k1952-003");
    await link(w.me);
    const c = await h.conversation(w, w.me);
    for (const provider of ["gemini", "", 1, null, ["chatgpt"]]) {
      const r = await say(w.me, c, { text: "こんにちは", provider });
      expect(r.status, JSON.stringify(provider)).toBe(422);
      const details = ((await h.json(r))["details"] ?? []) as { field: string }[];
      expect(details.map((x) => x.field)).toContain("provider");
    }
    for (const body of [{ text: "こんにちは" }, { text: "こんにちは", provider: "claude" }]) {
      const r = await say(w.me, c, body);
      expect(r.status).toBe(409);
      expect((await h.json(r))["code"]).toBe("E-TALK-010");
    }
    expect(await msgsOf(c)).toEqual([]);
    expect(await jobsOf(c)).toEqual([]);
  });

  it("K1952-API-004 動いている仕事が在る会話に ChatGPT で続けて言う：409・E-TALK-012 で何も足さない。5 分を過ぎても動いたままのサーバーの仕事は止まった扱いにして、次の言葉を受ける", async () => {
    const w = await h.world("k1952-004");
    await link(w.me);
    const { conv, job } = await queued(w);
    const r = await say(w.me, conv, { text: "続き", provider: "chatgpt" });
    expect(r.status).toBe(409);
    expect((await h.json(r))["code"]).toBe("E-TALK-012");
    expect(await jobsOf(conv)).toHaveLength(1);
    await h.f.admin.query("update bridge_jobs set started_at = now() - interval '6 minutes' where id = $1", [job]);
    const r2 = await say(w.me, conv, { text: "続き", provider: "chatgpt" });
    expect(r2.status, await r2.clone().text()).toBe(201);
    await resetWorkIdle();
    const js = await jobsOf(conv);
    expect(js).toHaveLength(2);
    expect(js[0]).toMatchObject({ id: job, state_id: "stopped" });
    expect((await msgsOf(conv)).filter((m) => m.kind === "stopped" && m.job_id === job)).toHaveLength(1);
  });

  it("K1952-API-005 PC の掃除はサーバーの仕事を止めない：同じ人の PC が「動いたまま残った仕事」を掃除しても、サーバーの仕事は running のまま。PC の仕事（受け取った PC の列が空）は止まる", async () => {
    const w = await h.world("k1952-005");
    await link(w.me);
    const pc = await h.pc(w.me);
    const { conv, job } = await queued(w);
    const other = await h.conversation(w, w.me);
    const pcJob = await h.job(w, w.me, other, { state: "running" });
    await h.f.admin.query("select app.bridge_sweep_orphans_inner($1)", [pc]);
    expect((await jobsOf(conv))[0]).toMatchObject({ id: job, state_id: "running" });
    expect((await jobsOf(other))[0]).toMatchObject({ id: pcJob, state_id: "stopped" });
  });
});

describe("K-1952 動かす係（runServerTalk）", () => {
  it("K1952-API-006 答えが返る：会話に AI の行が 1 つ（仕事に結ぶ）・仕事は done。答えを作る口へは会話の字（人＝user・AI＝assistant の順）とモデルの名前を送り、預けた token を Bearer で付ける", async () => {
    fresh();
    const w = await h.world("k1952-006");
    await link(w.me);
    const c = await h.conversation(w, w.me);
    await h.message(c, { who: "me", text: "前の問い", minAgo: 3 });
    await h.message(c, { who: "ai", text: "前の答え", minAgo: 2 });
    const v = (
      await h.f.admin.query<{ v: Row }>("select app.clone_talk_say_with($1, $2, $3, $4) as v", [
        w.me.id,
        c,
        "今の問い",
        "chatgpt",
      ])
    ).rows[0]!.v;
    const t = await tools();
    await runServerTalk(t.deps, ctxOf(w.me), String(v["job_id"]), NOW_MS);
    const ms = await msgsOf(c);
    expect(ms.at(-1)).toEqual({ body: "こんにちは。", kind: "ai", job_id: v["job_id"] });
    expect((await jobsOf(c))[0]).toMatchObject({ state_id: "done", result: "こんにちは。" });
    const sent = far.calls.filter((x) => x.url === `${API}/responses`);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.auth).toBe("Bearer at-old");
    expect(JSON.parse(sent[0]!.body)).toEqual({
      model: "model-test",
      input: [
        { role: "user", content: "前の問い" },
        { role: "assistant", content: "前の答え" },
        { role: "user", content: "今の問い" },
      ],
    });
  });

  it("K1952-API-007 token の期限が近い（1 分を切った）：先に取り直してから呼ぶ。新しい token を預け直し、連携の行の参照が替わり、前の参照は読めなくなる。答えを作る口へは新しい token", async () => {
    fresh();
    const w = await h.world("k1952-007");
    const oldRef = await link(w.me, { expiresInSec: 30 });
    const { conv, job } = await queued(w);
    const t = await tools();
    await runServerTalk(t.deps, ctxOf(w.me), job, NOW_MS);
    expect((await jobsOf(conv))[0]).toMatchObject({ state_id: "done" });
    const newRef = await refOf(w.me);
    expect(newRef).toBeTruthy();
    expect(newRef).not.toBe(oldRef);
    const plain = await t.secrets.resolve(newRef!, { ...ctxOf(w.me), caller: "executor" });
    expect(plain.status).toBe("done");
    expect(JSON.parse(plain.status === "done" ? plain.value : "{}")).toMatchObject({
      access_token: "at-new",
      refresh_token: "rt-new",
    });
    expect((await t.secrets.resolve(oldRef, { ...ctxOf(w.me), caller: "executor" })).status).not.toBe("done");
    const form = far.calls.find((x) => x.url === `${ISSUER}/token`)!;
    expect(form.body).toContain("grant_type=refresh_token");
    expect(form.body).toContain("refresh_token=rt-old");
    expect(far.calls.find((x) => x.url === `${API}/responses`)!.auth).toBe("Bearer at-new");
  });

  it("K1952-API-008 答えを作る口が 401：1 回だけ取り直して呼び直す。取り直しを発行元が断る（連携が切れている）・取り直す token が無い なら、仕事は stopped で「連携が切れています」の行が出る", async () => {
    fresh();
    const w = await h.world("k1952-008");
    await link(w.me);
    far.answers = [
      { status: 401, body: { error: "invalid_token" } },
      { status: 200, body: { output_text: "取り直した後の答え" } },
    ];
    const a = await queued(w);
    const t = await tools();
    await runServerTalk(t.deps, ctxOf(w.me), a.job, NOW_MS);
    expect((await jobsOf(a.conv))[0]).toMatchObject({ state_id: "done", result: "取り直した後の答え" });
    expect(far.calls.filter((x) => x.url === `${API}/responses`).map((x) => x.auth)).toEqual([
      "Bearer at-old",
      "Bearer at-new",
    ]);

    fresh();
    far.answers = [{ status: 401, body: {} }];
    far.tokenStatus = 400;
    const b = await queued(w);
    await runServerTalk(t.deps, ctxOf(w.me), b.job, NOW_MS);
    expect((await jobsOf(b.conv))[0]).toMatchObject({ state_id: "stopped", stopped_reason: WHY.unlinked });
    expect((await msgsOf(b.conv)).at(-1)).toMatchObject({ kind: "stopped", body: WHY.unlinked });

    fresh();
    const w2 = await h.world("k1952-008b");
    await link(w2.me, { refresh: null });
    far.answers = [{ status: 401, body: {} }];
    const c = await queued(w2);
    await runServerTalk(t.deps, ctxOf(w2.me), c.job, NOW_MS);
    expect((await jobsOf(c.conv))[0]).toMatchObject({ state_id: "stopped", stopped_reason: WHY.unlinked });
  });

  it("K1952-API-009 答えを作る口が断る（403・429）・落ちている（500）・字の無い答え：仕事は stopped で、訳の行が 1 つ（断り＝プランと使える量を確かめる・ほか＝届かなかった）。AI の行は増えない。訳にもログにも token は出ない", async () => {
    const w = await h.world("k1952-009");
    await link(w.me);
    const t = await tools();
    const cases: [number, unknown, string][] = [
      [403, { error: "forbidden" }, WHY.refused],
      [429, { error: "rate" }, WHY.refused],
      [500, {}, WHY.down],
      [200, { output: [] }, WHY.down],
    ];
    for (const [status, body, why] of cases) {
      fresh();
      far.answers = [{ status, body }];
      const a = await queued(w);
      const logs = await h.captureLogs(() => runServerTalk(t.deps, ctxOf(w.me), a.job, NOW_MS));
      expect((await jobsOf(a.conv))[0], String(status)).toMatchObject({ state_id: "stopped", stopped_reason: why });
      const ms = await msgsOf(a.conv);
      expect(ms.filter((m) => m.kind === "ai")).toEqual([]);
      expect(ms.filter((m) => m.kind === "stopped").map((m) => m.body)).toEqual([why]);
      expect(logs).not.toContain("at-old");
      expect(JSON.stringify(ms)).not.toContain("at-old");
    }
  });

  it("K2042-API-009 本人の ChatGPT の枠を使い切った 429：訳は「ChatGPT の枠を使い切ったので止まりました」。戻る時刻は値が在る時だけ付ける（日本時間・今日でなければ日付も）。枠と書かれていない 429 は推測で言わない", async () => {
    const w = await h.world("k2042-009");
    await link(w.me);
    const t = await tools();
    const HEAD = "ChatGPT の枠を使い切ったので止まりました";
    // 2026-12-28 15:00（日本時間）に動かす
    const now = Date.parse("2026-12-28T06:00:00Z");
    const at = (iso: string) => Date.parse(iso) / 1000;
    const cases: [unknown, string][] = [
      [{ error: { code: "insufficient_quota" } }, HEAD],
      [{ error: { type: "usage_limit_reached", resets_at: at("2026-12-28T09:40:00Z") } }, `${HEAD}。18:40 に戻ります`],
      [
        { error: { type: "usage_limit_reached", resets_at: at("2026-12-30T00:05:00Z") } },
        `${HEAD}。12/30 9:05 に戻ります`,
      ],
      [{ error: { type: "usage_limit_reached", resets_at: "soon" } }, HEAD],
      [{ error: { code: "rate_limit_exceeded" } }, WHY.refused],
    ];
    for (const [body, why] of cases) {
      fresh();
      far.answers = [{ status: 429, body }];
      const a = await queued(w);
      await runServerTalk(t.deps, ctxOf(w.me), a.job, now);
      expect((await jobsOf(a.conv))[0], why).toMatchObject({ state_id: "stopped", stopped_reason: why });
      expect((await msgsOf(a.conv)).filter((m) => m.kind === "stopped").map((m) => m.body)).toEqual([why]);
    }
  });

  it("K1952-API-010 設定が無い環境（client ID が無い・答えを作る口の URL かモデルの名前が無い）：外を呼ばず、仕事は stopped で「まだ会話で使えません」の行が出る（壊れない）", async () => {
    const w = await h.world("k1952-010");
    await link(w.me);
    for (const siwc of [null, without("apiBase"), without("model")]) {
      fresh();
      const a = await queued(w);
      const t = await tools(siwc);
      await runServerTalk(t.deps, ctxOf(w.me), a.job, NOW_MS);
      expect((await jobsOf(a.conv))[0]).toMatchObject({ state_id: "stopped", stopped_reason: WHY.notReady });
      expect(far.calls).toEqual([]);
    }
  });

  it("K1952-API-011 止めるが押された仕事：答えが返っても AI の行を書かず、仕事は cancelled。ほかの人の仕事・PC の仕事・もう終わった仕事には何もしない", async () => {
    fresh();
    const w = await h.world("k1952-011");
    await link(w.me);
    const t = await tools();
    const a = await queued(w);
    const stopped = await h.call(w.me, "POST", `/conversations/${a.conv}/stop`, { body: {} });
    expect(stopped.status).toBe(201);
    await runServerTalk(t.deps, ctxOf(w.me), a.job, NOW_MS);
    expect((await jobsOf(a.conv))[0]).toMatchObject({ state_id: "cancelled" });
    expect((await msgsOf(a.conv)).filter((m) => m.kind === "ai")).toEqual([]);

    const b = await queued(w);
    await runServerTalk(t.deps, ctxOf(w.other), b.job, NOW_MS);
    expect((await jobsOf(b.conv))[0]).toMatchObject({ state_id: "running" });
    await runServerTalk(t.deps, ctxOf(w.me), b.job, NOW_MS);
    expect((await jobsOf(b.conv))[0]).toMatchObject({ state_id: "done" });
    const before = await msgsOf(b.conv);
    await runServerTalk(t.deps, ctxOf(w.me), b.job, NOW_MS);
    expect(await msgsOf(b.conv)).toEqual(before);
  });

  it("K1952-API-012 連携を外した後に走る・途中で連携をつなぎ直した：仕事は stopped で「連携が切れています」。取り直した token を残さない（連携の行の参照は替わらない）", async () => {
    fresh();
    const w = await h.world("k1952-012");
    await link(w.me);
    const t = await tools();
    const a = await queued(w);
    await h.f.admin.query("select app.ai_link_remove($1, $2)", [w.me.id, "chatgpt"]);
    await runServerTalk(t.deps, ctxOf(w.me), a.job, NOW_MS);
    expect((await jobsOf(a.conv))[0]).toMatchObject({ state_id: "stopped", stopped_reason: WHY.unlinked });
    expect(
      await h.f.admin.query("select app.ai_link_swap_ref($1, $2, $3, $4) as v", [w.me.id, "chatgpt", "x", "y"]),
    ).toMatchObject({
      rows: [{ v: false }],
    });
  });

  it("K1952-API-013 答えの字の取り出し：output_text が在ればそれ。無ければ output の中の message の output_text を順につなぐ。字が無い・形が違う は null", () => {
    expect(answerTextOf({ output_text: "A" })).toBe("A");
    expect(
      answerTextOf({
        output: [
          { type: "reasoning", content: [{ type: "summary_text", text: "考え" }] },
          {
            type: "message",
            content: [
              { type: "output_text", text: "こん" },
              { type: "output_text", text: "にちは" },
            ],
          },
        ],
      }),
    ).toBe("こんにちは");
    for (const bad of [null, {}, { output: "x" }, { output: [{ content: [{ type: "refusal", text: "no" }] }] }])
      expect(answerTextOf(bad)).toBeNull();
  });

  it("K1952-API-014 DB の関数の守り：どれも public から呼べない。app.ai_talk_take はほかの人の仕事・PC の仕事に null。app.ai_talk_finish はほかの人の仕事に null で何も書かない", async () => {
    const w = await h.world("k1952-014");
    await link(w.me);
    const a = await queued(w);
    const take = (m: string, j: string) =>
      h.f.admin.query<{ v: unknown }>("select app.ai_talk_take($1, $2) as v", [m, j]).then((r) => r.rows[0]!.v);
    expect(await take(w.other.id, a.job)).toBeNull();
    expect(await take(w.me.id, a.job)).toMatchObject({ stop: false });
    const fin = await h.f.admin.query<{ v: string | null }>("select app.ai_talk_finish($1, $2, $3, $4) as v", [
      w.other.id,
      a.job,
      "乗っ取り",
      null,
    ]);
    expect(fin.rows[0]!.v).toBeNull();
    expect((await msgsOf(a.conv)).map((m) => m.body)).not.toContain("乗っ取り");
    const grants = await q<{ proname: string; pub: boolean }>(
      `select p.proname, has_function_privilege('public', p.oid, 'execute') as pub from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app' and p.proname in ('clone_talk_say_with', 'ai_talk_take', 'ai_talk_finish', 'ai_link_swap_ref')`,
    );
    expect(grants).toHaveLength(4);
    expect(grants.every((g) => g.pub === false)).toBe(true);
  });
});
