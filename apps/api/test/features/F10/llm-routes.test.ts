// K-2024「AI の動かし方：動かす道を選んで保存する・今月の使用量と上限を読む・上限に届いた知らせを片づける」の口と DB の試験
//   （本物の Postgres・偽の画面のログイン。土台 F10/me.harness.ts の setupMe・道具 llm-routes.kit.ts）。行 ID（K2024-API-…）は 11_tickets/K-2024.md の表と 1 対 1。
//   会社の API キーの口（putLlmKey・revokeLlmKey・ackLlmKeyAlert）の行 K2024-KEY-… は llm-keys.test.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2024.py で作る）:
//   getLlmRoutes     GET  /llm-routes              → 200 { data: LlmRoutes }
//   updateLlmRoutes  PUT  /llm-routes              体 { default_route, offline_route }（両方必須・字・strict。在る道かは DB が確かめる）→ 200 { data: LlmRoutes }
//   ackLlmOverage    POST /llm-routes/overage-ack  体なし → 200 { data: LlmRoutes }
//   LlmRoutes＝{ default_route, offline_route, routes[], offline_routes[], managed_allowed, keys[], usage: { period_start, managed: { tokens, limit }, byok[] }, overage_acknowledged }（鍵は 8 つ）
//   断り：401／403（管理者でない）／409 E-LLM-005（運営の許可が要る道・field と reason つき）／409 E-LLM-006（上限に届いていない）／422／429／503 E-PAGE-003
// 試験が決める中の形:
//   動かす道と提供者は台帳の表 llm_route_kinds・llm_providers の行（行を足せば答えに出る）
//   DB の関数 app.llm_routes_read()・app.llm_routes_save(text, text)・app.llm_overage_ack()・列 llm_routes.overage_ack_period
//   使用量の行の鍵（運営の葉 K-2025 と同じ）：会社の量＝llm.managed.<提供者>.tokens の和・会社のキー＝llm.byok.<提供者>。提供者の付かない行 llm.managed と費用の行は足さない（K-2051）。
//   上限：K-2025 の関数 app.llm_limit_for（プランの値 plans.limits の llm_monthly_man と個別の表 ops_llm_limits・万）× 10000。usage_meters.limit_value は読まない
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupMe, type MeWorld } from "./me.harness.js";
import { featureWith, kit, MAN, monthStart, OPS, TOP_KEYS, type Answer, type RouteRow } from "./llm-routes.kit.js";

const h = setupMe("llm-routes.ts");
const k = kit(h);

const routeOf = (a: Answer, key: string): RouteRow => a.routes.find((x) => x.key === key)!;
const offlineOf = (a: Answer, key: string): RouteRow => a.offline_routes.find((x) => x.key === key)!;
const fieldsOf = (j: Record<string, unknown>): string[] =>
  ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const BRIDGE_WAIT = { default_route: "bridge", offline_route: "wait" };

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

describe("K-2024 AI の動かし方（getLlmRoutes・updateLlmRoutes・ackLlmOverage）", () => {
  it("K2024-API-001 何も保存していない・上限の無いプランの会社を管理者が読む：200・鍵はちょうど 8 つ・既定は bridge と wait・道と提供者は台帳の字と順・managed は運営の許可が要る・キーは 3 つとも未登録・量は 0 で上限なし・行は作らない", async () => {
    w = await fresh();
    await k.planLimit(w.tenantId, null);
    const r = await k.read(w.admin);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await k.dataOf(r);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect(d.default_route).toBe("bridge");
    expect(d.offline_route).toBe("wait");
    expect(d.routes.map((x) => x.key)).toEqual(["bridge", "byok", "managed"]);
    expect(routeOf(d, "bridge")).toEqual({
      key: "bridge",
      label: "メンバー各自の PC の Bridge",
      note: "各自の PC が開いている間に、各自の契約で動きます。費用は Kaname の請求に乗りません。",
      selectable: true,
      reason: null,
      needs_allow: false,
      member_side: true,
    });
    expect(routeOf(d, "byok")).toMatchObject({
      label: "会社の API キー（Anthropic・OpenAI・Google）",
      selectable: true,
      reason: null,
      needs_allow: false,
      member_side: false,
    });
    expect(routeOf(d, "managed")).toMatchObject({
      label: "運営マネージド",
      note: "運営のキーで動きます。プランの上限まで使えます。上限に届くと止まります。",
      selectable: false,
      reason: "not_allowed",
      needs_allow: true,
      member_side: false,
    });
    expect(d.offline_routes.map((x) => x.key)).toEqual(["wait", "byok", "managed"]);
    expect(offlineOf(d, "wait")).toEqual({
      key: "wait",
      label: "待つ（PC が開いたら順に片づける）",
      note: "外に出るものは止まったままです。",
      selectable: true,
      reason: null,
    });
    expect(offlineOf(d, "byok")).toMatchObject({ label: "会社の API キーで動かす", selectable: true, reason: null });
    expect(offlineOf(d, "managed")).toMatchObject({
      label: "運営マネージドで動かす",
      note: "上限に近づくと、管理者にお知らせが届きます。",
      selectable: false,
      reason: "not_allowed",
    });
    expect(d.managed_allowed).toBe(false);
    expect(d.keys).toEqual(
      [
        ["anthropic", "Anthropic"],
        ["openai", "OpenAI"],
        ["google", "Google"],
      ].map(([provider, label]) => ({
        provider,
        label,
        state: "none",
        by: null,
        since: null,
        checked_at: null,
        alert_acknowledged: false,
      })),
    );
    expect(d.usage).toEqual({ period_start: monthStart(), managed: { tokens: 0, limit: null }, byok: [] });
    expect(d.overage_acknowledged).toBe(false);
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);
  });

  it("K2024-API-002 今月の使用量と上限：会社の量は llm.managed.<提供者>.tokens の和・上限はプランの値（万）× 10000・会社の API キーは行の在る提供者だけ・先月と消した行と別の会社と提供者の付かない行と費用の行と知らない鍵と limit_value は出ない。個別の上限が在ればその値", async () => {
    w = await fresh();
    await k.planLimit(w.tenantId, 100);
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 62 * MAN, { limit: 5 * MAN });
    await k.meter(w.tenantId, "llm.managed.openai.tokens", 3 * MAN);
    await k.meter(w.tenantId, "llm.byok.anthropic", 18 * MAN);
    // 読まない行
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 900 * MAN, { period: monthStart(-1) });
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 700 * MAN, { deleted: true });
    await k.meter(w.tenantId, "llm.managed", 40 * MAN);
    await k.meter(w.tenantId, "llm.managed.anthropic.cost_yen", 5_400);
    await k.meter(w.tenantId, "llm.byok.openai", 33 * MAN, { deleted: true });
    await k.meter(w.tenantId, "llm.byok.unknown_provider", 9 * MAN);
    await k.meter(w.tenantId, "llm.something_else", 44 * MAN);
    await k.meter(w.tenantId, "runs", 777_777);
    await k.meter(w.tenantId, "llm.byok.anthropic", null);
    await k.planLimit(w.other.tenantId, 60);
    await k.meter(w.other.tenantId, "llm.managed.anthropic.tokens", 55 * MAN);
    await k.meter(w.other.tenantId, "llm.byok.google", 7 * MAN);

    const d = await k.dataOf(await k.read(w.admin));
    expect(d.usage.managed).toEqual({ tokens: 65 * MAN, limit: 100 * MAN });
    expect(typeof d.usage.managed.tokens).toBe("number");
    expect(d.usage.byok).toEqual([{ provider: "anthropic", label: "Anthropic", tokens: 18 * MAN }]);

    // ほかの提供者の行を足す：台帳の順（anthropic → openai → google）
    await k.meter(w.tenantId, "llm.byok.google", 2 * MAN);
    expect((await k.dataOf(await k.read(w.admin))).usage.byok.map((x) => [x.provider, x.tokens])).toEqual([
      ["anthropic", 18 * MAN],
      ["google", 2 * MAN],
    ]);

    // 運営がこの会社だけに決めた上限（K-2025 の表）が在れば、その値
    await k.customLimit(w.tenantId, 150);
    expect((await k.dataOf(await k.read(w.admin))).usage.managed).toEqual({ tokens: 65 * MAN, limit: 150 * MAN });
  });

  it("K2024-API-003 月の変わり目（日本時間）：先月の行だけの会社は量 0 で上限はプランの値のまま。先月に片づけた印は今月に効かない", async () => {
    w = await fresh();
    await k.planLimit(w.tenantId, 100);
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN, { period: monthStart(-1) });
    await h.f.admin.query("insert into llm_routes (tenant_id, overage_ack_period) values ($1, $2::date)", [
      w.tenantId,
      monthStart(-1),
    ]);
    const d = await k.dataOf(await k.read(w.admin));
    expect(d.usage.period_start).toBe(monthStart());
    expect(d.usage.managed).toEqual({ tokens: 0, limit: 100 * MAN });
    expect(d.overage_acknowledged).toBe(false);
    // 今月の分が届けば、先月の印が在っても片づけ前
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN);
    expect((await k.dataOf(await k.read(w.admin))).overage_acknowledged).toBe(false);
  });

  it("K2024-API-004 既定と同じ値（bridge・wait）を 2 回保存：どちらも 200 で読む口と同じ形・行は作らない・証跡も書かない", async () => {
    w = await fresh();
    for (const _ of [1, 2]) {
      const r = await k.save(w.admin, BRIDGE_WAIT);
      expect(r.status, await r.clone().text()).toBe(200);
      const d = await k.dataOf(r);
      expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
      expect([d.default_route, d.offline_route]).toEqual(["bridge", "wait"]);
    }
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(0);
  });

  it("K2024-API-005 運営の許可が無い会社で managed を保存：409・E-LLM-005・先に当たった欄と reason not_allowed。行も証跡も変わらない。会社の API キーの道は、有効なキーが無くても保存できる", async () => {
    w = await fresh();
    const cases: [Record<string, string>, string][] = [
      [{ default_route: "managed", offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: "managed" }, "offline_route"],
      [{ default_route: "managed", offline_route: "managed" }, "default_route"],
      [{ default_route: "byok", offline_route: "managed" }, "offline_route"],
    ];
    for (const [body, field] of cases) {
      const r = await k.save(w.admin, body);
      expect(r.status, JSON.stringify(body)).toBe(409);
      const j = await h.json(r);
      expect(j["code"]).toBe("E-LLM-005");
      expect(j["field"]).toBe(field);
      expect(j["reason"]).toBe("not_allowed");
      expect(j["data"]).toBeUndefined();
    }
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(0);

    expect(await k.keyRows(w.tenantId)).toHaveLength(0);
    const byok = await k.save(w.admin, { default_route: "byok", offline_route: "byok" });
    expect(byok.status, await byok.clone().text()).toBe(200);
    expect((await k.liveRows(w.tenantId))[0]).toMatchObject({ default_kind_id: "byok", offline_kind_id: "byok" });
  });

  it("K2024-API-006 入力の形の誤り：欄が無い・字でない・空・長すぎ・知らない欄・体が空・台帳に無い道・使い方が違う道は 422 で欄を返す。行も証跡も変わらない", async () => {
    w = await fresh();
    const cases: [unknown, string][] = [
      [{ offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge" }, "offline_route"],
      [{}, "default_route"],
      [{ default_route: 1, offline_route: "wait" }, "default_route"],
      [{ default_route: null, offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: ["wait"] }, "offline_route"],
      [{ default_route: "", offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: "x".repeat(65) }, "offline_route"],
      [{ default_route: "bridge", offline_route: "wait", provider: "anthropic" }, "provider"],
      // 台帳に無い道（下絵の仮の値）・使い方が違う道
      [{ default_route: "company-key", offline_route: "wait" }, "default_route"],
      [{ default_route: "wait", offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: "bridge" }, "offline_route"],
      [{ default_route: "nope", offline_route: "nope" }, "default_route"],
    ];
    for (const [body, field] of cases) {
      const r = await k.save(w.admin, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r)), JSON.stringify(body)).toContain(field);
    }
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(0);
  });

  it("K2024-API-007 見られる人：マネージャー・メンバー・閲覧のみ・止めた人は 6 口とも 403（data なし）・ログインなしは 401・2 人目の管理者は 200・別の会社の管理者にはこちらの値が出ない", async () => {
    w = await fresh();
    await k.planLimit(w.tenantId, 100);
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN);
    const mgr = await h.make(w, "sato", "佐藤 花子", { role: "manager" });
    const viewer = await h.make(w, "yamaguchi", "山口 健", { role: "viewer" });
    const all = (p: typeof w.admin, anon = false) => [
      () => k.read(p, anon),
      () => k.save(p, BRIDGE_WAIT, anon),
      () => k.ack(p, anon),
      () => k.putKey(p, "anthropic", { api_key: "k2024-test-key-0000000000000000" }, anon),
      () => k.revokeKey(p, "anthropic", anon),
      () => k.ackKey(p, "anthropic", anon),
    ];
    for (const p of [mgr, w.member, viewer, w.stopped]) {
      for (const run of all(p)) {
        const r = await run();
        expect(r.status, p.name).toBe(403);
        expect((await h.json(r))["data"]).toBeUndefined();
      }
    }
    for (const run of all(w.admin, true)) expect((await run()).status).toBe(401);
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(0);
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);

    const second = await k.read(w.admin2);
    expect(second.status).toBe(200);
    expect((await k.dataOf(second)).usage.managed).toEqual({ tokens: 100 * MAN, limit: 100 * MAN });

    // 別の会社の管理者：自分の会社の値だけ。片づけても、こちらの会社の行は変わらない
    await k.planLimit(w.other.tenantId, null);
    const theirs = await k.dataOf(await k.read(w.outsider));
    expect(theirs.usage.managed).toEqual({ tokens: 0, limit: null });
    expect((await k.ack(w.outsider)).status).toBe(409);
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
  });

  it("K2024-API-008 運営の許可が入ると managed を選べる → 保存で行 1・証跡 1（相手はその行・C2・from と to）・読み直すと同じ値", async () => {
    w = await fresh();
    await k.allowManaged(w.tenantId);
    const allowed = await k.dataOf(await k.read(w.admin));
    expect(allowed.managed_allowed).toBe(true);
    expect(routeOf(allowed, "managed")).toMatchObject({ selectable: true, reason: null, needs_allow: true });
    expect(offlineOf(allowed, "managed")).toMatchObject({ selectable: true, reason: null });

    const saved = await k.save(w.admin, { default_route: "managed", offline_route: "byok" });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const d = await k.dataOf(saved);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect([d.default_route, d.offline_route]).toEqual(["managed", "byok"]);
    const rows = await k.liveRows(w.tenantId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ default_kind_id: "managed", offline_kind_id: "byok", updated_by: w.admin.id });
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(1);
    const a = await k.lastAudit(w.tenantId, "llm_routes.update");
    expect(a.target_type).toBe("llm_routes");
    expect(a.target_id).toBe(rows[0]!.id);
    expect(a.choke_point_id).toBe("C2");
    expect(a.actor_member_id).toBe(w.admin.id);
    expect(a.payload).toEqual({
      from: { default_route: "bridge", offline_route: "wait" },
      to: { default_route: "managed", offline_route: "byok" },
    });
    const now = await k.dataOf(await k.read(w.admin2));
    expect([now.default_route, now.offline_route]).toEqual(["managed", "byok"]);
    expect(now.managed_allowed).toBe(true);
  });

  it("K2024-API-009 同じ値をもう一度保存しても証跡も更新日時も増えない。2 人の管理者が同時に違う値を保存しても生きた行は 1 つ", async () => {
    w = await fresh();
    const body = { default_route: "byok", offline_route: "byok" };
    expect((await k.save(w.admin, body)).status).toBe(200);
    const before = await k.liveRows(w.tenantId);
    const again = await k.save(w.admin, body);
    expect(again.status).toBe(200);
    const d = await k.dataOf(again);
    expect([d.default_route, d.offline_route]).toEqual(["byok", "byok"]);
    expect(await k.liveRows(w.tenantId)).toEqual(before);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(1);

    const w2 = await fresh();
    const pairs = [
      { default_route: "byok", offline_route: "wait" },
      { default_route: "bridge", offline_route: "byok" },
    ];
    const [r1, r2] = await Promise.all([k.save(w2.admin, pairs[0]!), k.save(w2.admin2, pairs[1]!)]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const rows = await k.liveRows(w2.tenantId);
    expect(rows).toHaveLength(1);
    expect(pairs).toContainEqual({ default_route: rows[0]!.default_kind_id, offline_route: rows[0]!.offline_kind_id });
    const n = await h.audits(w2.tenantId, "llm_routes.update");
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(2);
  });

  it("K2024-API-010 managed を保存した後に運営が許可を外した：読むと値は managed のままで選べない（not_allowed）・同じ値の保存は 409・bridge へは変えられる", async () => {
    w = await fresh();
    await k.allowManaged(w.tenantId);
    expect((await k.save(w.admin, { default_route: "managed", offline_route: "wait" })).status).toBe(200);
    await k.allowManaged(w.tenantId, false);

    const d = await k.dataOf(await k.read(w.admin));
    expect(d.default_route).toBe("managed");
    expect(d.managed_allowed).toBe(false);
    expect(routeOf(d, "managed")).toMatchObject({ selectable: false, reason: "not_allowed" });

    const same = await k.save(w.admin, { default_route: "managed", offline_route: "wait" });
    expect(same.status).toBe(409);
    expect(await h.json(same)).toMatchObject({ code: "E-LLM-005", field: "default_route", reason: "not_allowed" });
    expect((await k.liveRows(w.tenantId))[0]!.default_kind_id).toBe("managed");

    const back = await k.save(w.admin, BRIDGE_WAIT);
    expect(back.status).toBe(200);
    expect((await k.liveRows(w.tenantId))[0]).toMatchObject({ default_kind_id: "bridge", offline_kind_id: "wait" });
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(2);
  });

  it("K2024-API-011 上限に届いた知らせを片づける：届いていない・上限の無いプランは 409・E-LLM-006（行も証跡も無い）。届いたら 200 で今月の印と証跡 1・もう一度は 200 で証跡は 1 のまま・超えた会社も 200・運営が上限を上げた直後は 409", async () => {
    // 上限の無いプラン
    const w0 = await fresh();
    await k.planLimit(w0.tenantId, null);
    await k.meter(w0.tenantId, "llm.managed.anthropic.tokens", 500 * MAN, { limit: 1 * MAN });
    const noLimit = await k.ack(w0.admin);
    expect(noLimit.status).toBe(409);
    expect((await h.json(noLimit))["code"]).toBe("E-LLM-006");
    expect(await k.liveRows(w0.tenantId)).toHaveLength(0);

    // 届いていない（62 万／100 万）
    w = await fresh();
    await k.planLimit(w.tenantId, 100);
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 62 * MAN);
    const under = await k.ack(w.admin);
    expect(under.status).toBe(409);
    expect((await h.json(under))["code"]).toBe("E-LLM-006");
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(0);
    // ちょうど届いた（100 万／100 万）
    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 38 * MAN);
    expect((await k.dataOf(await k.read(w.admin))).overage_acknowledged).toBe(false);
    const done = await k.ack(w.admin);
    expect(done.status, await done.clone().text()).toBe(200);
    const d = await k.dataOf(done);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect(d.overage_acknowledged).toBe(true);
    const rows = await k.liveRows(w.tenantId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.overage_ack_period).toBe(monthStart());
    expect(rows[0]!.default_kind_id).toBeNull();
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(1);
    const a = await k.lastAudit(w.tenantId, "llm_routes.overage_ack");
    expect(a.target_id).toBe(rows[0]!.id);
    expect(a.choke_point_id).toBe("C2");
    expect(a.payload).toEqual({ period_start: monthStart(), tokens: 100 * MAN, limit: 100 * MAN });
    // 行ができた後も、動かす道は既定のまま読める
    expect([d.default_route, d.offline_route]).toEqual(["bridge", "wait"]);
    // もう一度
    const twice = await k.ack(w.admin2);
    expect(twice.status).toBe(200);
    expect((await k.dataOf(twice)).overage_acknowledged).toBe(true);
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(1);
    expect((await k.dataOf(await k.read(w.admin))).overage_acknowledged).toBe(true);

    // 超えた会社（120 万／100 万）→ 200。その後、運営が上限を 150 万に上げた直後は届いていない形に戻る
    const w2 = await fresh();
    await k.planLimit(w2.tenantId, 100);
    await k.meter(w2.tenantId, "llm.managed.anthropic.tokens", 120 * MAN);
    expect((await k.ack(w2.admin)).status).toBe(200);
    const w3 = await fresh();
    await k.planLimit(w3.tenantId, 100);
    await k.meter(w3.tenantId, "llm.managed.anthropic.tokens", 120 * MAN);
    await k.customLimit(w3.tenantId, 150);
    const raised = await k.ack(w3.admin);
    expect(raised.status).toBe(409);
    expect((await h.json(raised))["code"]).toBe("E-LLM-006");
    expect((await k.dataOf(await k.read(w3.admin))).usage.managed).toEqual({ tokens: 120 * MAN, limit: 150 * MAN });
  });

  it("K2024-API-012 DB が落ちた：読む口は 503・E-PAGE-003（data なし）。保存・片づけの証跡が書けない時も 503 で、行は前のまま", async () => {
    w = await fresh();
    await k.planLimit(w.tenantId, 100);
    await h.breakPool(["getLlmRoutes"], async () => {
      const r = await k.read(w.admin);
      expect(r.status).toBe(503);
      const j = await h.json(r);
      expect(j["code"]).toBe("E-PAGE-003");
      expect(j["data"]).toBeUndefined();
    });

    await h.breakOn(
      "audit_events",
      w.tenantId,
      "insert",
      async () => {
        const r = await k.save(w.admin, { default_route: "byok", offline_route: "wait" });
        expect(r.status).toBe(503);
        expect((await h.json(r))["code"]).toBe("E-PAGE-003");
      },
      "new.action = 'llm_routes.update'",
    );
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect((await k.dataOf(await k.read(w.admin))).default_route).toBe("bridge");

    await k.meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN);
    await h.breakOn(
      "audit_events",
      w.tenantId,
      "insert",
      async () => {
        const r = await k.ack(w.admin);
        expect(r.status).toBe(503);
        expect((await h.json(r))["code"]).toBe("E-PAGE-003");
      },
      "new.action = 'llm_routes.overage_ack'",
    );
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect((await k.dataOf(await k.read(w.admin))).overage_acknowledged).toBe(false);
  });

  it("K2024-API-013 1 分の上限：上限 2 で読む口を 3 回呼ぶと 3 回目は 429 で、待つ秒数が付く", async () => {
    w = await fresh();
    h.limits["getLlmRoutes"] = 2;
    try {
      expect((await k.read(w.admin2)).status).toBe(200);
      expect((await k.read(w.admin2)).status).toBe(200);
      const third = await k.read(w.admin2);
      expect(third.status).toBe(429);
      expect(Number((await h.json(third))["retry_after_sec"])).toBeGreaterThan(0);
    } finally {
      h.limits["getLlmRoutes"] = 100_000;
    }
  });

  it("K2024-API-014 DB の守り：メンバーが関数を直に呼ぶと 42501・管理者でも llm_routes を直に書けない・会社の人の文脈から llm_keys と台帳は書けない・運営と実行の側の関数は呼べない・台帳に無い字は 23503・同じ会社の生きた 2 行目は 23505", async () => {
    w = await fresh();
    const calls: [string, unknown[]][] = [
      ["select app.llm_routes_read()", []],
      ["select app.llm_routes_save($1, $2)", ["byok", "wait"]],
      ["select app.llm_overage_ack()", []],
      ["select app.llm_key_check($1)", ["anthropic"]],
      ["select app.llm_key_verify_failed($1, $2)", ["anthropic", "rejected"]],
      ["select app.llm_key_put($1, $2)", ["anthropic", "sec_x"]],
      ["select app.llm_key_revoke($1)", ["anthropic"]],
      ["select app.llm_key_alert_ack($1)", ["anthropic"]],
    ];
    for (const [sql, params] of calls) expect(await k.sqlState(k.fn(w.member, sql, params)), sql).toBe("42501");
    expect(await k.liveRows(w.tenantId)).toHaveLength(0);
    expect(await k.keyRows(w.tenantId)).toHaveLength(0);

    await h.f.admin.query(
      "insert into llm_routes (tenant_id, default_kind_id, offline_kind_id) values ($1, 'bridge', 'wait')",
      [w.tenantId],
    );
    // 管理者でも、関数を通さずに表を直に書き換える道は無い（運営の許可を自分で入れられない）
    for (const sql of [
      "update llm_routes set default_kind_id = 'managed' where tenant_id = $1",
      "update llm_routes set managed_allowed_at = now() where tenant_id = $1",
      "delete from llm_routes where tenant_id = $1",
    ])
      expect(await k.sqlState(k.fn(w.admin, sql, [w.tenantId])), sql).toBe("42501");
    expect(await k.sqlState(k.fn(w.admin, "insert into llm_routes (tenant_id) values ($1)", [w.tenantId]))).toBe(
      "42501",
    );
    expect((await k.liveRows(w.tenantId))[0]!.default_kind_id).toBe("bridge");
    expect(
      await h.num("select count(*) as n from llm_routes where tenant_id = $1 and managed_allowed_at is not null", [
        w.tenantId,
      ]),
    ).toBe(0);

    // キーの表：会社の人の文脈からは読めず書けない
    await h.f.admin.query(
      "insert into llm_keys (tenant_id, provider_key, vault_ref) values ($1, 'anthropic', 'sec_seed')",
      [w.tenantId],
    );
    expect(await k.sqlState(k.fn(w.admin, "select vault_ref from llm_keys where tenant_id = $1", [w.tenantId]))).toBe(
      "42501",
    );
    expect(
      await k.sqlState(
        k.fn(w.admin, "insert into llm_keys (tenant_id, provider_key, vault_ref) values ($1, 'openai', 'sec_y')", [
          w.tenantId,
        ]),
      ),
    ).toBe("42501");
    // 台帳：読めるが書けない。確かめ先の列は読めない
    expect(await k.sqlState(k.fn(w.admin, "select key, label from llm_route_kinds"))).toBe("");
    expect(await k.sqlState(k.fn(w.admin, "update llm_route_kinds set label = 'x' where key = 'bridge'"))).toBe(
      "42501",
    );
    expect(await k.sqlState(k.fn(w.admin, "select key, label from llm_providers"))).toBe("");
    expect(await k.sqlState(k.fn(w.admin, "select verify_url from llm_providers"))).toBe("42501");
    expect(await k.sqlState(k.fn(w.admin, "update llm_providers set label = 'x' where key = 'openai'"))).toBe("42501");
    // 実行の側の関数（無効にする）と運営の葉の関数（上限）は、会社の人の文脈から呼べない
    expect(await k.sqlState(k.fn(w.admin, "select app.llm_key_mark_invalid($1, $2)", [w.tenantId, "anthropic"]))).toBe(
      "42501",
    );
    expect(await k.sqlState(k.fn(w.admin, "select app.llm_limit_for($1)", [w.tenantId]))).toBe("42501");
    expect((await k.keyRows(w.tenantId))[0]!.state).toBe("valid");

    // 台帳に無い字・同じ会社の生きた 2 行目・同じ会社と提供者の生きた 2 つ目のキー
    expect(
      await k.sqlState(
        h.f.admin.query("update llm_routes set default_kind_id = 'company-key' where tenant_id = $1", [w.tenantId]),
      ),
    ).toBe("23503");
    expect(
      await k.sqlState(
        h.f.admin.query("update llm_routes set offline_kind_id = 'nope' where tenant_id = $1", [w.tenantId]),
      ),
    ).toBe("23503");
    expect(await k.sqlState(h.f.admin.query("insert into llm_routes (tenant_id) values ($1)", [w.tenantId]))).toBe(
      "23505",
    );
    expect(
      await k.sqlState(
        h.f.admin.query("insert into llm_keys (tenant_id, provider_key, vault_ref) values ($1, 'anthropic', 'sec_2')", [
          w.tenantId,
        ]),
      ),
    ).toBe("23505");
    // 消した行は数えない（消した後なら新しい行を入れられる）
    await h.f.admin.query("update llm_routes set deleted_at = now() where tenant_id = $1", [w.tenantId]);
    expect(await k.sqlState(h.f.admin.query("insert into llm_routes (tenant_id) values ($1)", [w.tenantId]))).toBe("");
  });

  it("K2024-API-015 台帳に行を足す・止める：足した道と提供者が、コードを変えずに答えの順に出て保存できる。止めた道は並びから消え、保存は 422。保存済みの値はそのまま返る", async () => {
    w = await fresh();
    await k.addKind("local", "社内のサーバー", { sort: 25, useDefault: true });
    await k.addProvider("mistral", "Mistral", 15);
    const d = await k.dataOf(await k.read(w.admin));
    expect(d.routes.map((x) => x.key)).toEqual(["bridge", "byok", "local", "managed"]);
    expect(routeOf(d, "local")).toMatchObject({
      label: "社内のサーバー",
      note: "社内のサーバーの説明",
      selectable: true,
      reason: null,
      needs_allow: false,
      member_side: false,
    });
    expect(d.offline_routes.map((x) => x.key)).toEqual(["wait", "byok", "managed"]);
    expect(d.keys.map((x) => [x.provider, x.label, x.state])).toEqual([
      ["anthropic", "Anthropic", "none"],
      ["mistral", "Mistral", "none"],
      ["openai", "OpenAI", "none"],
      ["google", "Google", "none"],
    ]);

    const saved = await k.save(w.admin, { default_route: "local", offline_route: "wait" });
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect((await k.liveRows(w.tenantId))[0]!.default_kind_id).toBe("local");
    // PC が閉じているときには使えない行（use_offline が false）
    const wrongUse = await k.save(w.admin, { default_route: "bridge", offline_route: "local" });
    expect(wrongUse.status).toBe(422);
    expect(fieldsOf(await h.json(wrongUse))).toContain("offline_route");

    // 足した提供者のキーを預けられる（偽の確かめ・偽の金庫）
    const { f, verify } = await featureWith(h);
    const put = await f.putKey(k.argsOf(w.admin, { api_key: "k2024-test-key-MMMMMMMMMMMMMMMM" }, "mistral"));
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect(verify.calls[0]!.spec.url).toBe("https://mistral.example.test/v1/models");
    expect(k.answerOf(put).keys.find((x) => x.provider === "mistral")!.state).toBe("valid");

    // 止める：並びから消える・保存は 422・保存済みの値はそのまま返る
    await k.enableKind("local", false);
    await k.enableProvider("mistral", false);
    const off = await k.dataOf(await k.read(w.admin));
    expect(off.routes.map((x) => x.key)).toEqual(["bridge", "byok", "managed"]);
    expect(off.keys.map((x) => x.provider)).toEqual(["anthropic", "openai", "google"]);
    expect(off.default_route).toBe("local");
    const again = await k.save(w.admin, { default_route: "local", offline_route: "wait" });
    expect(again.status).toBe(422);
    expect(fieldsOf(await h.json(again))).toContain("default_route");
    expect((await k.save(w.admin, BRIDGE_WAIT)).status).toBe(200);
    expect((await k.liveRows(w.tenantId))[0]!.default_kind_id).toBe("bridge");
  });
});
