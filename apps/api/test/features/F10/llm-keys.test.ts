// K-2024「AI の動かし方：会社の API キーを預ける・失効させる・キーが無効の知らせを片づける」の口と DB の試験
//   （本物の Postgres・土台 F10/me.harness.ts の setupMe・道具 llm-routes.kit.ts）。行 ID（K2024-KEY-…）は 11_tickets/K-2024.md の表と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形:
//   putLlmKey       PUT    /llm-routes/keys/:provider            体 { api_key }（字・前後の空白を除いて 8〜512 字・strict）→ 200 { data: LlmRoutes }
//   revokeLlmKey    DELETE /llm-routes/keys/:provider            体なし → 200 { data: LlmRoutes }（生きたキーが無くても 200）
//   ackLlmKeyAlert  POST   /llm-routes/keys/:provider/alert-ack  体なし → 200 { data: LlmRoutes }
//   断り：404（台帳に無い提供者）／422（入力）／422 E-LLM-007（提供者が断った）／502 E-LLM-008（提供者に確かめられない）／409 E-LLM-009（無効になっていない）
//         ／502 E-SEC-001・503 E-SEC-002・503 E-SEC-003（金庫）／503 E-PAGE-003
// 試験が決める中の形:
//   llmRoutesFeature({ appPool, secrets, verifyKey, config }) の putKey・revokeKey・ackKeyAlert（提供者は a.id・体は a.input）
//   預ける順：入力 → app.llm_key_check → 消える保管先の確かめ → 確かめ（関門 C1）→ 金庫（関門 C8）→ app.llm_key_put → 前のキーの金庫の失効
//   表 llm_keys（会社と提供者に生きた行は 1 つ・金庫の参照だけ）・証跡 llm_key.put／llm_key.verify_failed／llm_key.revoke／llm_key.alert_ack
//   確かめの本物：verify.ts の registerLlmKeyVerify(gateway)・gatewayVerify(gateway)（関門 C1 の行為 llm.key_verify）
//   キーの値は、行・答え・証跡・ログのどこにも出ない
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ActionGateway, RateLimiter } from "@kaname/actions";
import { createRepository } from "@kaname/db/repository";
import { setupMe, type MeWorld } from "./me.harness.js";
import {
  fakeSecrets,
  fakeVerify,
  featureWith,
  KEY_A,
  KEY_B,
  kit,
  OPS,
  todayJst,
  TOP_KEYS,
  VERIFY,
  type Answer,
  type KeyRow,
  type VerifyResult,
  type VerifySpec,
} from "./llm-routes.kit.js";

const h = setupMe("llm-routes.ts");
const k = kit(h);

const keyOf = (a: Answer, provider: string): KeyRow => a.keys.find((x) => x.provider === provider)!;
const fieldsOf = (j: Record<string, unknown>): string[] =>
  ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const liveKeys = async (tenantId: string) => (await k.keyRows(tenantId)).filter((r) => !r.revoked);
/** 実行の側が「提供者が断った」と記す（アプリの役からは呼べない関数なので、管理の接続で呼ぶ） */
const markInvalid = async (tenantId: string, provider: string): Promise<boolean> =>
  (
    await h.f.admin.query<{ v: boolean }>("select app.llm_key_mark_invalid($1, $2) as v", [tenantId, provider])
  ).rows[0]!.v;

let w: MeWorld;
const fresh = async (): Promise<MeWorld> => {
  await h.ready();
  return h.world();
};

beforeAll(async () => {
  for (const op of OPS) h.limits[op] = 100_000;
}, 60_000);
afterAll(async () => {
  await k.cleanup();
});

describe("K-2024 会社の API キー（putLlmKey・revokeLlmKey・ackLlmKeyAlert）", () => {
  it("K2024-KEY-001 管理者が通るキーを預ける：200・その提供者が有効・預けた人と日と確かめた時刻・生きた行 1（金庫の参照）・証跡 1（C8・提供者だけ）・確かめは 1 回で台帳の宛先とそのキー", async () => {
    w = await fresh();
    const { f, verify, secrets } = await featureWith(h);
    const before = Date.now();
    const r = await f.putKey(k.argsOf(w.admin, { api_key: `  ${KEY_A}  ` }, "anthropic"));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const d = k.answerOf(r);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    const key = keyOf(d, "anthropic");
    expect(key).toMatchObject({
      provider: "anthropic",
      label: "Anthropic",
      state: "valid",
      by: w.admin.name,
      since: todayJst(),
      alert_acknowledged: false,
    });
    expect(Date.parse(key.checked_at!)).toBeGreaterThanOrEqual(before - 5_000);
    expect(Date.parse(key.checked_at!)).toBeLessThanOrEqual(Date.now() + 5_000);
    expect(keyOf(d, "openai").state).toBe("none");

    const rows = await liveKeys(w.tenantId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider_key: "anthropic", state: "valid", deposited_by: w.admin.id });
    expect(secrets.live()).toEqual([rows[0]!.vault_ref]);
    // 金庫に入るのは前後の空白を除いたキー
    expect(JSON.parse(secrets.stored.get(rows[0]!.vault_ref)!.plaintext)).toEqual({ value: KEY_A });
    expect(secrets.stored.get(rows[0]!.vault_ref)!.kind).toBe("api_key");

    expect(await h.audits(w.tenantId, "llm_key.put")).toBe(1);
    const a = await k.lastAudit(w.tenantId, "llm_key.put");
    expect(a.target_type).toBe("llm_keys");
    expect(a.target_id).toBe(rows[0]!.id);
    expect(a.choke_point_id).toBe("C8");
    expect(a.actor_member_id).toBe(w.admin.id);
    expect(a.payload).toEqual({ provider: "anthropic", replaced: false });

    expect(verify.calls).toHaveLength(1);
    expect(verify.calls[0]!.tenantId).toBe(w.tenantId);
    expect(verify.calls[0]!.apiKey).toBe(KEY_A);
    expect(verify.calls[0]!.spec).toEqual({
      url: "https://api.anthropic.com/v1/models",
      header: "x-api-key",
      prefix: "",
      extra: { "anthropic-version": "2023-06-01" },
    });
    // 読む口（HTTP）にも同じ形で出る
    expect(keyOf(await k.dataOf(await k.read(w.admin2)), "anthropic")).toEqual(key);
  });

  it("K2024-KEY-002 預けた後、答え・証跡・行・ログのどこにもキーの値と金庫の参照が出ない", async () => {
    w = await fresh();
    const { f, secrets } = await featureWith(h);
    let reply = "";
    const logs = await h.captureLogs(async () => {
      const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "openai"));
      expect(r.status).toBe(200);
      reply = JSON.stringify(r.body);
    });
    const ref = secrets.live()[0]!;
    expect(reply).not.toContain(KEY_A);
    expect(reply).not.toContain(ref);
    expect(reply).not.toContain("vault_ref");
    const audits = await k.auditText(w.tenantId);
    expect(audits).not.toContain(KEY_A);
    expect(audits).not.toContain(ref);
    expect(logs).not.toContain(KEY_A);
    expect(JSON.stringify(await k.keyRows(w.tenantId))).not.toContain(KEY_A);
    // 読む口の全文にも出ない
    const read = await (await k.read(w.admin)).text();
    expect(read).not.toContain(KEY_A);
    expect(read).not.toContain(ref);
  });

  it("K2024-KEY-003 入力の誤り：api_key が無い・字でない・空・空白だけ・短い・長い・知らない欄は 422、台帳に無い・形の違う・止めた提供者は 404。確かめは呼ばれず、金庫にも行にも何も増えない", async () => {
    w = await fresh();
    const { f, verify, secrets } = await featureWith(h);
    const bad: [Record<string, unknown>, string][] = [
      [{}, "api_key"],
      [{ api_key: 12345678 }, "api_key"],
      [{ api_key: null }, "api_key"],
      [{ api_key: "" }, "api_key"],
      [{ api_key: "          " }, "api_key"],
      [{ api_key: "1234567" }, "api_key"],
      [{ api_key: "x".repeat(513) }, "api_key"],
    ];
    for (const [input, field] of bad) {
      const r = await f.putKey(k.argsOf(w.admin, input, "anthropic"));
      expect(r.status, JSON.stringify(input)).toBe(422);
      expect(fieldsOf(k.bodyOf(r)), JSON.stringify(input)).toContain(field);
    }
    // 入口（HTTP）：知らない欄・欄が無い
    const extra = await k.putKey(w.admin, "anthropic", { api_key: KEY_A, provider: "openai" });
    expect(extra.status).toBe(422);
    expect(fieldsOf(await h.json(extra))).toContain("provider");
    const none = await k.putKey(w.admin, "anthropic", {});
    expect(none.status).toBe(422);
    expect(fieldsOf(await h.json(none))).toContain("api_key");

    for (const provider of ["nope", "Anthropic", "a".repeat(65)]) {
      const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, provider));
      expect(r.status, provider).toBe(404);
      expect((await f.revokeKey(k.argsOf(w.admin, {}, provider))).status, provider).toBe(404);
      expect((await f.ackKeyAlert(k.argsOf(w.admin, {}, provider))).status, provider).toBe(404);
    }
    expect((await k.putKey(w.admin, "nope", { api_key: KEY_A })).status).toBe(404);
    await k.enableProvider("google", false);
    try {
      expect((await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "google"))).status).toBe(404);
    } finally {
      await k.enableProvider("google", true);
    }
    expect(verify.calls).toHaveLength(0);
    expect(secrets.count.store).toBe(0);
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_key.put")).toBe(0);
  });

  it("K2024-KEY-004 確かめが通らない：提供者が断ったら 422・E-LLM-007、届かない・投げたら 502・E-LLM-008。金庫には置かず、行は 0、証跡 llm_key.verify_failed が 1 行ずつ", async () => {
    w = await fresh();
    const cases: [VerifyResult | (() => never), number, string, string][] = [
      ["rejected", 422, "E-LLM-007", "rejected"],
      ["unreachable", 502, "E-LLM-008", "unreachable"],
      [
        () => {
          throw new Error("落ちた（試験）");
        },
        502,
        "E-LLM-008",
        "unreachable",
      ],
    ];
    let n = 0;
    for (const [result, status, code, recorded] of cases) {
      const verify = fakeVerify(result);
      const secrets = fakeSecrets();
      const { f } = await featureWith(h, { verify, secrets });
      const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"));
      expect(r.status, code).toBe(status);
      expect(k.bodyOf(r)["code"]).toBe(code);
      expect(k.bodyOf(r)["data"]).toBeUndefined();
      expect(JSON.stringify(r.body)).not.toContain(KEY_A);
      expect(verify.calls).toHaveLength(1);
      expect(secrets.count.store).toBe(0);
      n += 1;
      expect(await h.audits(w.tenantId, "llm_key.verify_failed")).toBe(n);
      const a = await k.lastAudit(w.tenantId, "llm_key.verify_failed");
      expect(a.choke_point_id).toBe("C1");
      expect(a.payload).toEqual({ provider: "anthropic", result: recorded });
    }
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_key.put")).toBe(0);
    expect(keyOf(await k.dataOf(await k.read(w.admin)), "anthropic").state).toBe("none");
  });

  it("K2024-KEY-005 金庫と DB の失敗：置けないは 502・E-SEC-001、上限は 503・E-SEC-003 と待つ秒数、staging で消える保管先は 503・E-SEC-002（確かめも呼ばない）。金庫の後に DB が落ちたら 503 で、置いた物は失効済み・行は 0", async () => {
    w = await fresh();
    {
      const secrets = fakeSecrets();
      secrets.flags.failStore = true;
      const { f } = await featureWith(h, { secrets });
      const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"));
      expect(r.status).toBe(502);
      expect(k.bodyOf(r)["code"]).toBe("E-SEC-001");
    }
    {
      const secrets = fakeSecrets();
      secrets.flags.limited = 30;
      const { f } = await featureWith(h, { secrets });
      const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"));
      expect(r.status).toBe(503);
      expect(k.bodyOf(r)["code"]).toBe("E-SEC-003");
      expect(k.bodyOf(r)["retry_after_sec"]).toBe(30);
    }
    {
      const secrets = fakeSecrets();
      secrets.flags.durable = false;
      const { f, verify } = await featureWith(h, { secrets, env: "staging" });
      const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"));
      expect(r.status).toBe(503);
      expect(k.bodyOf(r)["code"]).toBe("E-SEC-002");
      expect(verify.calls).toHaveLength(0);
      expect(secrets.count.store).toBe(0);
    }
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);

    // 金庫に置いた後、行と証跡の取引が落ちた：置いた物を失効させて 503
    const secrets = fakeSecrets();
    const { f } = await featureWith(h, { secrets });
    await h.breakOn(
      "audit_events",
      w.tenantId,
      "insert",
      async () => {
        const r = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"));
        expect(r.status).toBe(503);
        expect(k.bodyOf(r)["code"]).toBe("E-PAGE-003");
      },
      "new.action = 'llm_key.put'",
    );
    expect(secrets.count.store).toBe(1);
    expect(secrets.live()).toEqual([]);
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);
    expect(keyOf(await k.dataOf(await k.read(w.admin)), "anthropic").state).toBe("none");
  });

  it("K2024-KEY-006 預け直す：有効なキーの上に預けると生きた行は新しい 1 つで、前の行と金庫の前の物は失効（証跡 replaced true）。無効のキーの上に預けると有効に戻る", async () => {
    w = await fresh();
    const { f, secrets } = await featureWith(h);
    expect((await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"))).status).toBe(200);
    const first = (await liveKeys(w.tenantId))[0]!;
    const again = await f.putKey(k.argsOf(w.admin2, { api_key: KEY_B }, "anthropic"));
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(keyOf(k.answerOf(again), "anthropic")).toMatchObject({ state: "valid", by: w.admin2.name });
    const all = await k.keyRows(w.tenantId);
    expect(all).toHaveLength(2);
    const live = all.filter((r) => !r.revoked);
    expect(live).toHaveLength(1);
    expect(live[0]!.vault_ref).not.toBe(first.vault_ref);
    expect(all.find((r) => r.id === first.id)!.revoked).toBe(true);
    expect(secrets.stored.get(first.vault_ref)!.revoked).toBe(true);
    expect(secrets.live()).toEqual([live[0]!.vault_ref]);
    expect((await k.lastAudit(w.tenantId, "llm_key.put")).payload).toEqual({ provider: "anthropic", replaced: true });
    expect(await h.audits(w.tenantId, "llm_key.put")).toBe(2);

    // 無効になったキー（片づけ済み）の上に預ける：有効に戻り、片づけた印は新しい行に持ち越さない
    expect(await markInvalid(w.tenantId, "anthropic")).toBe(true);
    expect((await f.ackKeyAlert(k.argsOf(w.admin, {}, "anthropic"))).status).toBe(200);
    const fixed = await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"));
    expect(fixed.status).toBe(200);
    expect(keyOf(k.answerOf(fixed), "anthropic")).toMatchObject({ state: "valid", alert_acknowledged: false });
    expect(await liveKeys(w.tenantId)).toHaveLength(1);
    expect(secrets.live()).toHaveLength(1);
  });

  it("K2024-KEY-007 2 人の管理者が同じ提供者に同時に預けても生きた行は 1 つで、負けた方の参照は金庫で失効。前のキーの金庫の失効が落ちても 200 で、ログに参照と訳（値は無い）", async () => {
    w = await fresh();
    const { f, secrets } = await featureWith(h);
    const [r1, r2] = await Promise.all([
      f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "openai")),
      f.putKey(k.argsOf(w.admin2, { api_key: KEY_B }, "openai")),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const live = await liveKeys(w.tenantId);
    expect(live).toHaveLength(1);
    expect(secrets.live()).toEqual([live[0]!.vault_ref]);
    expect(secrets.stored.size).toBe(2);

    // 預け直しのとき、前のキーの金庫の失効だけが落ちる
    const before = live[0]!.vault_ref;
    secrets.flags.failRevoke = true;
    let status = 0;
    const logs = await h.captureLogs(async () => {
      status = (await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "openai"))).status;
    });
    secrets.flags.failRevoke = false;
    expect(status).toBe(200);
    expect(await liveKeys(w.tenantId)).toHaveLength(1);
    expect((await liveKeys(w.tenantId))[0]!.vault_ref).not.toBe(before);
    expect(logs).toContain(before);
    expect(logs).not.toContain(KEY_A);
    expect(logs).not.toContain(KEY_B);
  });

  it("K2024-KEY-008 失効させる：有効なキーは 200 で未登録に戻り、行と金庫の物が失効・証跡 1。もう一度・キーの無い提供者は 200 で何も変わらない。金庫の失効が落ちても 200。別の会社の同じ提供者は変わらない", async () => {
    w = await fresh();
    const { f, secrets } = await featureWith(h);
    expect((await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"))).status).toBe(200);
    expect((await f.putKey(k.argsOf(w.outsider, { api_key: KEY_B }, "anthropic"))).status).toBe(200);
    const mine = (await liveKeys(w.tenantId))[0]!;
    const theirs = (await liveKeys(w.other.tenantId))[0]!;

    const r = await f.revokeKey(k.argsOf(w.admin, {}, "anthropic"));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const d = k.answerOf(r);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect(keyOf(d, "anthropic")).toEqual({
      provider: "anthropic",
      label: "Anthropic",
      state: "none",
      by: null,
      since: null,
      checked_at: null,
      alert_acknowledged: false,
    });
    expect(await liveKeys(w.tenantId)).toHaveLength(0);
    expect(secrets.stored.get(mine.vault_ref)!.revoked).toBe(true);
    expect(await h.audits(w.tenantId, "llm_key.revoke")).toBe(1);
    const a = await k.lastAudit(w.tenantId, "llm_key.revoke");
    expect(a.target_id).toBe(mine.id);
    expect(a.choke_point_id).toBe("C8");
    expect(a.payload).toEqual({ provider: "anthropic" });

    // もう一度・キーの無い提供者
    const revokes = secrets.count.revoke;
    for (const provider of ["anthropic", "google"]) {
      const again = await f.revokeKey(k.argsOf(w.admin2, {}, provider));
      expect(again.status, provider).toBe(200);
      expect(keyOf(k.answerOf(again), provider).state).toBe("none");
    }
    expect(await h.audits(w.tenantId, "llm_key.revoke")).toBe(1);
    expect(secrets.count.revoke).toBe(revokes);

    // 別の会社の行と金庫の物はそのまま
    expect((await liveKeys(w.other.tenantId))[0]!.id).toBe(theirs.id);
    expect(secrets.stored.get(theirs.vault_ref)!.revoked).toBe(false);
    expect(await h.audits(w.other.tenantId, "llm_key.revoke")).toBe(0);

    // 金庫の失効が落ちた：行は失効して 200・ログに参照と訳
    expect((await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "openai"))).status).toBe(200);
    const ref = (await liveKeys(w.tenantId))[0]!.vault_ref;
    secrets.flags.failRevoke = true;
    let status = 0;
    const logs = await h.captureLogs(async () => {
      status = (await f.revokeKey(k.argsOf(w.admin, {}, "openai"))).status;
    });
    secrets.flags.failRevoke = false;
    expect(status).toBe(200);
    expect(await liveKeys(w.tenantId)).toHaveLength(0);
    expect(logs).toContain(ref);
    expect(logs).not.toContain(KEY_A);

    // DB が落ちた：503 で行も金庫も変わらない
    expect((await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "google"))).status).toBe(200);
    const kept = (await liveKeys(w.tenantId))[0]!;
    await h.breakOn(
      "audit_events",
      w.tenantId,
      "insert",
      async () => {
        const down = await f.revokeKey(k.argsOf(w.admin, {}, "google"));
        expect(down.status).toBe(503);
        expect(k.bodyOf(down)["code"]).toBe("E-PAGE-003");
      },
      "new.action = 'llm_key.revoke'",
    );
    expect((await liveKeys(w.tenantId))[0]!.id).toBe(kept.id);
    expect(secrets.stored.get(kept.vault_ref)!.revoked).toBe(false);
  });

  it("K2024-KEY-009 キーが無効：実行の側が無効にすると読む口に invalid と確かめた時刻が出る → 片づけると 200 で印と証跡 1・もう一度は証跡が増えない。有効なキー・キーの無い提供者の片づけは 409・E-LLM-009。もう一度無効にしても片づけた印は消えない", async () => {
    w = await fresh();
    const { f } = await featureWith(h);
    expect((await f.putKey(k.argsOf(w.admin, { api_key: KEY_A }, "anthropic"))).status).toBe(200);
    const deposited = keyOf(await k.dataOf(await k.read(w.admin)), "anthropic");

    // 有効なキー・キーの無い提供者
    for (const provider of ["anthropic", "openai"]) {
      const no = await k.ackKey(w.admin, provider);
      expect(no.status, provider).toBe(409);
      expect((await h.json(no))["code"]).toBe("E-LLM-009");
    }
    expect(await h.audits(w.tenantId, "llm_key.alert_ack")).toBe(0);
    // キーの無い提供者を無効にはできない
    expect(await markInvalid(w.tenantId, "openai")).toBe(false);

    expect(await markInvalid(w.tenantId, "anthropic")).toBe(true);
    const bad = keyOf(await k.dataOf(await k.read(w.admin)), "anthropic");
    expect(bad).toMatchObject({ state: "invalid", by: w.admin.name, since: deposited.since, alert_acknowledged: false });
    expect(Date.parse(bad.checked_at!)).toBeGreaterThanOrEqual(Date.parse(deposited.checked_at!));
    // 別の会社には出ない
    expect(keyOf(await k.dataOf(await k.read(w.outsider)), "anthropic").state).toBe("none");

    const done = await k.ackKey(w.admin, "anthropic");
    expect(done.status, await done.clone().text()).toBe(200);
    const d = await k.dataOf(done);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect(keyOf(d, "anthropic")).toMatchObject({ state: "invalid", alert_acknowledged: true });
    expect(await h.audits(w.tenantId, "llm_key.alert_ack")).toBe(1);
    const a = await k.lastAudit(w.tenantId, "llm_key.alert_ack");
    expect(a.choke_point_id).toBe("C2");
    expect(a.payload).toEqual({ provider: "anthropic" });
    expect(a.target_id).toBe((await liveKeys(w.tenantId))[0]!.id);

    const twice = await k.ackKey(w.admin2, "anthropic");
    expect(twice.status).toBe(200);
    expect(await h.audits(w.tenantId, "llm_key.alert_ack")).toBe(1);

    // もう無効の行をもう一度無効にしても、何も変わらない
    expect(await markInvalid(w.tenantId, "anthropic")).toBe(false);
    expect(keyOf(await k.dataOf(await k.read(w.admin)), "anthropic").alert_acknowledged).toBe(true);
    // 片づけの証跡が書けない：503 で印は付かない
    const w2 = await fresh();
    expect((await f.putKey(k.argsOf(w2.admin, { api_key: KEY_A }, "google"))).status).toBe(200);
    expect(await markInvalid(w2.tenantId, "google")).toBe(true);
    await h.breakOn(
      "audit_events",
      w2.tenantId,
      "insert",
      async () => {
        expect((await k.ackKey(w2.admin, "google")).status).toBe(503);
      },
      "new.action = 'llm_key.alert_ack'",
    );
    expect(keyOf(await k.dataOf(await k.read(w2.admin)), "google").alert_acknowledged).toBe(false);
  });

  it("K2024-KEY-010 確かめの本物（関門 C1 に偽の fetch）：200 は ok・401 と 403 は rejected・500 と投げると未登録の関門は unreachable。呼ぶのは台帳の道に GET・header は prefix ＋ キー・extra つき・redirect は error。関門の証跡にキーの値が無い。宛先の許しは台帳の生きた提供者の確かめ先だけ", async () => {
    w = await fresh();
    const mod = (await import(VERIFY)) as {
      LLM_KEY_VERIFY: string;
      registerLlmKeyVerify: (g: ActionGateway) => void;
      gatewayVerify: (
        g: ActionGateway,
      ) => (ctx: { tenantId: string; userId: string; role: string }, v: VerifySpec, apiKey: string) => Promise<VerifyResult>;
    };
    expect(mod.LLM_KEY_VERIFY).toBe("llm.key_verify");
    const seen: { url: string; init: RequestInit }[] = [];
    let next: number | "throw" = 200;
    const fetchImpl = (async (url: unknown, init?: RequestInit) => {
      seen.push({ url: String(url), init: init ?? {} });
      if (next === "throw") throw new Error("届かない（試験）");
      return new Response(JSON.stringify({ data: [], echo: "body-is-not-read" }), { status: next });
    }) as typeof fetch;
    const repo = await createRepository(h.f.pool);
    const hooks = { policy: async () => "auto" as const };
    const gateway = new ActionGateway(repo, hooks, new RateLimiter(10_000), 5_000, fetchImpl);
    mod.registerLlmKeyVerify(gateway);
    const verify = mod.gatewayVerify(gateway);
    const ctx = { tenantId: w.tenantId, userId: w.admin.id, role: "member" };
    const openai: VerifySpec = {
      url: "https://api.openai.com/v1/models",
      header: "authorization",
      prefix: "Bearer ",
      extra: {},
    };
    const anthropic: VerifySpec = {
      url: "https://api.anthropic.com/v1/models",
      header: "x-api-key",
      prefix: "",
      extra: { "anthropic-version": "2023-06-01" },
    };

    next = 200;
    expect(await verify(ctx, openai, KEY_A)).toBe("ok");
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe("https://api.openai.com/v1/models");
    expect(seen[0]!.init.method).toBe("GET");
    expect(seen[0]!.init.redirect).toBe("error");
    expect(new Headers(seen[0]!.init.headers).get("authorization")).toBe(`Bearer ${KEY_A}`);
    expect(seen[0]!.init.body).toBeUndefined();

    expect(await verify(ctx, anthropic, KEY_B)).toBe("ok");
    const hd = new Headers(seen[1]!.init.headers);
    expect(hd.get("x-api-key")).toBe(KEY_B);
    expect(hd.get("anthropic-version")).toBe("2023-06-01");

    next = 401;
    expect(await verify(ctx, openai, KEY_A)).toBe("rejected");
    next = 403;
    expect(await verify(ctx, openai, KEY_A)).toBe("rejected");
    next = 500;
    expect(await verify(ctx, openai, KEY_A)).toBe("unreachable");
    next = 302;
    expect(await verify(ctx, openai, KEY_A)).toBe("unreachable");
    next = "throw";
    expect(await verify(ctx, openai, KEY_A)).toBe("unreachable");
    // 行為を登録していない関門（止められた形）
    const bare = new ActionGateway(repo, hooks, new RateLimiter(10_000), 5_000, fetchImpl);
    expect(await mod.gatewayVerify(bare)(ctx, openai, KEY_A)).toBe("unreachable");

    const audits = await k.auditText(w.tenantId);
    expect(audits).not.toContain(KEY_A);
    expect(audits).not.toContain(KEY_B);

    // 宛先の許し（関門 C1 の destinationAllowed が読む DB の関数）：台帳の生きた提供者の確かめ先の host だけ
    const hostOk = async (host: string): Promise<boolean> =>
      (await k.fn(w.member, "select app.llm_verify_host_ok($1) as v", [host])).rows[0]!.v as boolean;
    expect(await hostOk("api.openai.com")).toBe(true);
    expect(await hostOk("api.anthropic.com")).toBe(true);
    expect(await hostOk("generativelanguage.googleapis.com")).toBe(true);
    expect(await hostOk("evil.example.test")).toBe(false);
    expect(await hostOk("api.openai.com.evil.example.test")).toBe(false);
    await k.enableProvider("openai", false);
    try {
      expect(await hostOk("api.openai.com")).toBe(false);
    } finally {
      await k.enableProvider("openai", true);
    }
    const allow = (
      mod as unknown as {
        llmVerifyDestinationAllowed: (
          pool: unknown,
        ) => (r: { actionRef: string; destination?: string }) => Promise<boolean>;
      }
    ).llmVerifyDestinationAllowed(h.f.pool);
    expect(await allow({ actionRef: "llm.key_verify", destination: "api.openai.com" })).toBe(true);
    expect(await allow({ actionRef: "llm.key_verify", destination: "evil.example.test" })).toBe(false);
    expect(await allow({ actionRef: "llm.key_verify" })).toBe(false);
    expect(await allow({ actionRef: "pwned.range", destination: "api.openai.com" })).toBe(false);
  });
});
