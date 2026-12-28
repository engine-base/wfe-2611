// K-2024「AI の動かし方：動かす道を選んで保存する・今月の使用量と上限を読む・上限に届いた知らせを片づける」の口と DB の試験
//   （本物の Postgres・偽の画面のログイン。土台 F10/me.harness.ts の setupMe）。行 ID（K2024-API-…）は 11_tickets/K-2024.md の表と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2024.py で作る）:
//   getLlmRoutes     GET  /llm-routes              → 200 { data: LlmRoutes }
//   updateLlmRoutes  PUT  /llm-routes              体 { default_route, offline_route }（両方必須・strict）→ 200 { data: LlmRoutes }
//   ackLlmOverage    POST /llm-routes/overage-ack  体なし → 200 { data: LlmRoutes }
//   LlmRoutes＝{ default_route, offline_route, routes: [{ key, selectable, reason }]×3, managed_allowed, usage: { period_start, managed: { tokens, limit }, byok: [{ provider, tokens }] }, overage_acknowledged }
//   断り：401／403（管理者でない）／409 E-LLM-005（選べない道・field と reason つき）／409 E-LLM-006（上限に届いていない）／422／429／503 E-PAGE-003
// 試験が決める中の形:
//   apps/api/src/features/F10/llm-routes/index.ts の llmRoutesFeature({ appPool, enabledRoutes }) → { read, save, ackOverage }（どれも (a: HookArgs) => Promise<HookReply>）と定数 SELECTABLE_ROUTES
//   DB の関数 app.llm_routes_read(text[])・app.llm_routes_save(text, text, text[])・app.llm_overage_ack()・列 llm_routes.overage_ack_period
//   使用量の行の鍵：llm.managed.<anthropic|openai|google>.tokens（3 社の合計が運営マネージドの量）・llm.byok.<提供者>.tokens。
//     費用の行（….cost_yen）は読まない。月は日本時間のその月の 1 日。単位はトークン（運営の葉 K-2025 と同じ鍵）
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../src/contract/deps.js";
import { setupMe, type J, type MeWorld, type P } from "./me.harness.js";

const h = setupMe("llm-routes.ts");
const HERE = dirname(fileURLToPath(import.meta.url));
/** 口の本体と、関門 C3 の入口の置き場。準備で読まない（実装の前に、まだ無いファイルを準備で読んで準備ごと落とさない） */
const FEATURE = join(HERE, "..", "..", "..", "src", "features", "F10", "llm-routes", "index.ts");
const LLM_PKG = join(HERE, "..", "..", "..", "..", "..", "packages", "llm", "src", "index.ts");

const OPS = ["getLlmRoutes", "updateLlmRoutes", "ackLlmOverage"] as const;
const ALL_ROUTES = ["bridge", "byok", "managed"] as const;
const TOP_KEYS = ["default_route", "managed_allowed", "offline_route", "overage_acknowledged", "routes", "usage"];
const MAN = 10_000;

type Route = { key: string; selectable: boolean; reason: string | null };
interface Answer {
  default_route: string;
  offline_route: string;
  routes: Route[];
  managed_allowed: boolean;
  usage: {
    period_start: string;
    managed: { tokens: number; limit: number | null };
    byok: { provider: string; tokens: number }[];
  };
  overage_acknowledged: boolean;
}
interface Feature {
  read: (a: HookArgs) => Promise<HookReply>;
  save: (a: HookArgs) => Promise<HookReply>;
  ackOverage: (a: HookArgs) => Promise<HookReply>;
}

/** 日本時間の今月（shift 0）・先月（shift -1）の 1 日（YYYY-MM-DD） */
const monthStart = (shift = 0): string => {
  const jst = new Date(Date.now() + 9 * 3_600_000);
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth() + shift, 1)).toISOString().slice(0, 10);
};
/** ログインなしの呼び方（土台の Bearer を空にする） */
const ANON = { headers: { authorization: "" } };
const read = (p: P, anon = false) => h.call(p, "GET", "/llm-routes", anon ? ANON : {});
const save = (p: P, body: unknown, anon = false) => h.call(p, "PUT", "/llm-routes", anon ? { body, ...ANON } : { body });
const ack = (p: P, anon = false) => h.call(p, "POST", "/llm-routes/overage-ack", anon ? ANON : {});
const dataOf = async (r: Response): Promise<Answer> => (await h.json(r))["data"] as unknown as Answer;
const routeOf = (a: Answer, key: string): Route => a.routes.find((x) => x.key === key)!;
const fieldsOf = (j: J): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);

/** 使用量の行を 1 つ入れる（今月が既定） */
async function meter(
  tenantId: string,
  key: string,
  value: number | null,
  o: { limit?: number | null; period?: string; deleted?: boolean } = {},
) {
  await h.f.admin.query(
    `insert into usage_meters (tenant_id, meter_key, period_start, value, limit_value, deleted_at)
     values ($1, $2, $3::date, $4, $5, $6)`,
    [tenantId, key, o.period ?? monthStart(), value, o.limit ?? null, o.deleted ? new Date() : null],
  );
}
/** 運営が運営マネージドを許可した形にする（生きた行が無ければ作る） */
async function allowManaged(tenantId: string, on = true) {
  const n = await h.num("select count(*) as n from llm_routes where tenant_id = $1 and deleted_at is null", [tenantId]);
  if (n === 0) await h.f.admin.query("insert into llm_routes (tenant_id) values ($1)", [tenantId]);
  await h.f.admin.query(
    "update llm_routes set managed_allowed_at = case when $2 then now() end where tenant_id = $1 and deleted_at is null",
    [tenantId, on],
  );
}
const liveRows = (tenantId: string) =>
  h.rows<{
    id: string;
    default_kind_id: string | null;
    offline_kind_id: string | null;
    overage_ack_period: string | null;
    updated_by: string | null;
    updated_at: string;
  }>(
    `select id, default_kind_id, offline_kind_id, overage_ack_period::text as overage_ack_period, updated_by, updated_at::text as updated_at
       from llm_routes where tenant_id = $1 and deleted_at is null`,
    [tenantId],
  );
const lastAudit = (tenantId: string, action: string) =>
  h.one<{ payload: Record<string, unknown>; target_type: string; target_id: string; choke_point_id: string; actor_member_id: string }>(
    `select payload, target_type, target_id::text as target_id, choke_point_id, actor_member_id::text as actor_member_id
       from audit_events where tenant_id = $1 and action = $2 order by occurred_at desc limit 1`,
    [tenantId, action],
  );

/** 3 つの道とも動く並びを渡した口の本体（サーバーで動かす道ができた後の形）。HTTP の入口は通さず、口の振る舞いを直に呼ぶ */
let wideOnce: Promise<Feature> | null = null;
const wide = (): Promise<Feature> =>
  (wideOnce ??= (async () => {
    const m = (await import(FEATURE)) as {
      llmRoutesFeature: (d: { appPool: unknown; enabledRoutes: ReadonlySet<string> }) => Feature;
    };
    return m.llmRoutesFeature({ appPool: h.f.pool, enabledRoutes: new Set<string>(ALL_ROUTES) });
  })());
const argsOf = (p: P, input: Record<string, unknown> = {}): HookArgs =>
  ({ ctx: { tenantId: p.tenantId, userId: p.id, role: "member" }, input, id: null }) as unknown as HookArgs;
const bodyOf = (r: HookReply) => r.body as J;
const wideData = (r: HookReply): Answer => bodyOf(r)["data"] as unknown as Answer;
/** DB の関数を、その人の会社の文脈で直に呼ぶ（断りは例外で返る） */
const fn = (p: P, sql: string, params: unknown[] = []) =>
  withTenant(h.f.pool, { tenantId: p.tenantId, userId: p.id, role: "member" }, (cl) => cl.query(sql, params));
const sqlState = async (run: Promise<unknown>): Promise<string> => {
  try {
    await run;
    return "";
  } catch (e) {
    return String((e as { code?: unknown }).code ?? "no-code");
  }
};

let w: MeWorld;
const fresh = async (): Promise<MeWorld> => {
  await h.ready();
  return h.world();
};

beforeAll(async () => {
  for (const op of OPS) h.limits[op] = 100_000;
}, 60_000);

describe("K-2024 AI の動かし方（getLlmRoutes・updateLlmRoutes・ackLlmOverage）", () => {
  it("K2024-API-001 何も保存していない会社を管理者が読む：200・鍵はちょうど 6 つ・既定は bridge と wait・byok と managed は準備中で選べない・量は 0 で上限なし・行は作らない", async () => {
    w = await fresh();
    const r = await read(w.admin);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await dataOf(r);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect(d.default_route).toBe("bridge");
    expect(d.offline_route).toBe("wait");
    expect(d.routes).toEqual([
      { key: "bridge", selectable: true, reason: null },
      { key: "byok", selectable: false, reason: "not_ready" },
      { key: "managed", selectable: false, reason: "not_ready" },
    ]);
    expect(d.managed_allowed).toBe(false);
    expect(d.usage).toEqual({ period_start: monthStart(), managed: { tokens: 0, limit: null }, byok: [] });
    expect(d.overage_acknowledged).toBe(false);
    expect(await liveRows(w.tenantId)).toHaveLength(0);
  });

  it("K2024-API-002 今月の使用量の行を読む：運営マネージドは量と上限・同じ鍵の 2 行は量を足し上限は大きい方・会社の API キーは行の在る提供者だけ・先月と消した行と別の会社と知らない鍵は出ない", async () => {
    w = await fresh();
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 62 * MAN, { limit: 100 * MAN });
    await meter(w.tenantId, "llm.byok.anthropic.tokens", 18 * MAN);
    // 読まない行
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 900 * MAN, { limit: 5 * MAN, period: monthStart(-1) });
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 700 * MAN, { limit: 999 * MAN, deleted: true });
    await meter(w.tenantId, "llm.byok.openai.tokens", 33 * MAN, { deleted: true });
    await meter(w.tenantId, "llm.something_else", 44 * MAN);
    await meter(w.tenantId, "llm.managed.anthropic.cost_yen", 5_400, { limit: 777 * MAN });
    await meter(w.tenantId, "llm.managed", 88 * MAN);
    await meter(w.tenantId, "runs", 777_777);
    await meter(w.other.tenantId, "llm.managed.anthropic.tokens", 55 * MAN, { limit: 60 * MAN });
    await meter(w.other.tenantId, "llm.byok.google.tokens", 7 * MAN);
    const d = await dataOf(await read(w.admin));
    expect(d.usage.managed).toEqual({ tokens: 62 * MAN, limit: 100 * MAN });
    expect(d.usage.byok).toEqual([{ provider: "anthropic", tokens: 18 * MAN }]);
    expect(typeof d.usage.managed.tokens).toBe("number");

    // 同じ鍵の 2 つ目の行と、ほかの提供者の行：量は足す・上限は大きい方。提供者は anthropic → openai → google の順
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 2 * MAN, { limit: 120 * MAN });
    await meter(w.tenantId, "llm.managed.openai.tokens", 1 * MAN, { limit: 110 * MAN });
    await meter(w.tenantId, "llm.byok.google.tokens", 2 * MAN);
    await meter(w.tenantId, "llm.byok.anthropic.tokens", null);
    const d2 = await dataOf(await read(w.admin));
    expect(d2.usage.managed).toEqual({ tokens: 65 * MAN, limit: 120 * MAN });
    expect(d2.usage.byok).toEqual([
      { provider: "anthropic", tokens: 18 * MAN },
      { provider: "google", tokens: 2 * MAN },
    ]);
  });

  it("K2024-API-003 月の変わり目（日本時間）：先月の行だけの会社は量 0・上限なし。先月に片づけた印は今月に効かない", async () => {
    w = await fresh();
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN, { limit: 100 * MAN, period: monthStart(-1) });
    await h.f.admin.query("insert into llm_routes (tenant_id, overage_ack_period) values ($1, $2::date)", [
      w.tenantId,
      monthStart(-1),
    ]);
    const d = await dataOf(await read(w.admin));
    expect(d.usage.period_start).toBe(monthStart());
    expect(d.usage.managed).toEqual({ tokens: 0, limit: null });
    expect(d.overage_acknowledged).toBe(false);
    // 今月の分が届けば、先月の印が在っても片づけ前
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN, { limit: 100 * MAN });
    expect((await dataOf(await read(w.admin))).overage_acknowledged).toBe(false);
  });

  it("K2024-API-004 既定と同じ値（bridge・wait）を 2 回保存：どちらも 200 で読む口と同じ形・行は作らない・証跡も書かない", async () => {
    w = await fresh();
    for (const _ of [1, 2]) {
      const r = await save(w.admin, { default_route: "bridge", offline_route: "wait" });
      expect(r.status, await r.clone().text()).toBe(200);
      const d = await dataOf(r);
      expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
      expect([d.default_route, d.offline_route]).toEqual(["bridge", "wait"]);
    }
    expect(await liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(0);
  });

  it("K2024-API-005 選べない道を保存：409・E-LLM-005・先に当たった欄と reason not_ready（運営の許可が在っても）。行も証跡も変わらない", async () => {
    w = await fresh();
    await allowManaged(w.tenantId);
    const before = await liveRows(w.tenantId);
    const cases: [Record<string, string>, string][] = [
      [{ default_route: "byok", offline_route: "wait" }, "default_route"],
      [{ default_route: "managed", offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: "byok" }, "offline_route"],
      [{ default_route: "bridge", offline_route: "managed" }, "offline_route"],
      [{ default_route: "managed", offline_route: "byok" }, "default_route"],
    ];
    for (const [body, field] of cases) {
      const r = await save(w.admin, body);
      expect(r.status, JSON.stringify(body)).toBe(409);
      const j = await h.json(r);
      expect(j["code"]).toBe("E-LLM-005");
      expect(j["field"]).toBe(field);
      expect(j["reason"]).toBe("not_ready");
      expect(j["data"]).toBeUndefined();
    }
    expect(await liveRows(w.tenantId)).toEqual(before);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(0);
    // 許可が在る事は読む口に出るが、動く並びに無い間は選べない
    const d = await dataOf(await read(w.admin));
    expect(d.managed_allowed).toBe(true);
    expect(routeOf(d, "managed")).toEqual({ key: "managed", selectable: false, reason: "not_ready" });
  });

  it("K2024-API-006 入力の形の誤り：欄が無い・決まりの外の字・字でない・知らない欄・体が空は 422 で欄を返す。行も証跡も変わらない", async () => {
    w = await fresh();
    const cases: [unknown, string][] = [
      [{ offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge" }, "offline_route"],
      [{}, "default_route"],
      [{ default_route: "company-key", offline_route: "wait" }, "default_route"],
      [{ default_route: "wait", offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: "bridge" }, "offline_route"],
      [{ default_route: 1, offline_route: "wait" }, "default_route"],
      [{ default_route: null, offline_route: "wait" }, "default_route"],
      [{ default_route: "bridge", offline_route: ["wait"] }, "offline_route"],
      [{ default_route: "bridge", offline_route: "wait", provider: "anthropic" }, "provider"],
    ];
    for (const [body, field] of cases) {
      const r = await save(w.admin, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r)), JSON.stringify(body)).toContain(field);
    }
    expect(await liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(0);
  });

  it("K2024-API-007 見られる人：マネージャー・メンバー・閲覧のみ・止めた人は 3 口とも 403（data なし）・ログインなしは 401・2 人目の管理者は 200・別の会社の管理者にはこちらの値が出ない", async () => {
    w = await fresh();
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN, { limit: 100 * MAN });
    const mgr = await h.make(w, "sato", "佐藤 花子", { role: "manager" });
    const viewer = await h.make(w, "yamaguchi", "山口 健", { role: "viewer" });
    for (const p of [mgr, w.member, viewer, w.stopped]) {
      for (const r of [
        await read(p),
        await save(p, { default_route: "bridge", offline_route: "wait" }),
        await ack(p),
      ]) {
        expect(r.status, p.name).toBe(403);
        expect((await h.json(r))["data"]).toBeUndefined();
      }
    }
    expect((await read(w.admin, true)).status).toBe(401);
    expect((await save(w.admin, { default_route: "bridge", offline_route: "wait" }, true)).status).toBe(401);
    expect((await ack(w.admin, true)).status).toBe(401);
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(0);

    const second = await read(w.admin2);
    expect(second.status).toBe(200);
    expect((await dataOf(second)).usage.managed).toEqual({ tokens: 100 * MAN, limit: 100 * MAN });

    // 別の会社の管理者：自分の会社の値だけ。片づけても、こちらの会社の行は変わらない
    const theirs = await dataOf(await read(w.outsider));
    expect(theirs.usage.managed).toEqual({ tokens: 0, limit: null });
    expect((await ack(w.outsider)).status).toBe(409);
    expect(await liveRows(w.tenantId)).toHaveLength(0);
  });

  it("K2024-API-008 3 つの道が動く並びの本体：許可なしの managed は 409（not_allowed）→ 許可が入ると選べる → 保存で行 1・証跡 1（相手はその行・C2・from と to）。HTTP の読む口は保存した値をそのまま返し managed は準備中", async () => {
    w = await fresh();
    const f = await wide();
    const first = wideData(await f.read(argsOf(w.admin)));
    expect(first.routes).toEqual([
      { key: "bridge", selectable: true, reason: null },
      { key: "byok", selectable: true, reason: null },
      { key: "managed", selectable: false, reason: "not_allowed" },
    ]);
    const denied = await f.save(argsOf(w.admin, { default_route: "managed", offline_route: "byok" }));
    expect(denied.status).toBe(409);
    expect(bodyOf(denied)).toMatchObject({ code: "E-LLM-005", field: "default_route", reason: "not_allowed" });
    const deniedOffline = await f.save(argsOf(w.admin, { default_route: "byok", offline_route: "managed" }));
    expect(bodyOf(deniedOffline)).toMatchObject({ code: "E-LLM-005", field: "offline_route", reason: "not_allowed" });
    expect(await liveRows(w.tenantId)).toHaveLength(0);

    await allowManaged(w.tenantId);
    const allowed = wideData(await f.read(argsOf(w.admin)));
    expect(allowed.managed_allowed).toBe(true);
    expect(routeOf(allowed, "managed")).toEqual({ key: "managed", selectable: true, reason: null });

    const saved = await f.save(argsOf(w.admin, { default_route: "managed", offline_route: "byok" }));
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(Object.keys(wideData(saved)).sort()).toEqual(TOP_KEYS);
    expect([wideData(saved).default_route, wideData(saved).offline_route]).toEqual(["managed", "byok"]);
    const rows = await liveRows(w.tenantId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ default_kind_id: "managed", offline_kind_id: "byok", updated_by: w.admin.id });
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(1);
    const a = await lastAudit(w.tenantId, "llm_routes.update");
    expect(a.target_type).toBe("llm_routes");
    expect(a.target_id).toBe(rows[0]!.id);
    expect(a.choke_point_id).toBe("C2");
    expect(a.actor_member_id).toBe(w.admin.id);
    expect(a.payload).toEqual({
      from: { default_route: "bridge", offline_route: "wait" },
      to: { default_route: "managed", offline_route: "byok" },
    });

    // HTTP の口（今動く道は bridge だけ）：保存した値はそのまま返す。選べるかは今の並びで決まる
    const now = await dataOf(await read(w.admin));
    expect([now.default_route, now.offline_route]).toEqual(["managed", "byok"]);
    expect(routeOf(now, "managed")).toEqual({ key: "managed", selectable: false, reason: "not_ready" });
    // 同じ値でも、選べない道は保存を断る
    expect((await save(w.admin, { default_route: "managed", offline_route: "byok" })).status).toBe(409);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(1);
  });

  it("K2024-API-009 同じ値をもう一度保存しても証跡も更新日時も増えない。2 人の管理者が同時に違う値を保存しても生きた行は 1 つ", async () => {
    w = await fresh();
    const f = await wide();
    const body = { default_route: "byok", offline_route: "byok" };
    expect((await f.save(argsOf(w.admin, body))).status).toBe(200);
    const before = await liveRows(w.tenantId);
    const again = await f.save(argsOf(w.admin, body));
    expect(again.status).toBe(200);
    expect([wideData(again).default_route, wideData(again).offline_route]).toEqual(["byok", "byok"]);
    expect(await liveRows(w.tenantId)).toEqual(before);
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(1);

    const w2 = await fresh();
    const pairs = [
      { default_route: "byok", offline_route: "wait" },
      { default_route: "bridge", offline_route: "byok" },
    ];
    const [r1, r2] = await Promise.all([
      f.save(argsOf(w2.admin, pairs[0]!)),
      f.save(argsOf(w2.admin2, pairs[1]!)),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const rows = await liveRows(w2.tenantId);
    expect(rows).toHaveLength(1);
    expect(pairs).toContainEqual({ default_route: rows[0]!.default_kind_id, offline_route: rows[0]!.offline_kind_id });
    const n = await h.audits(w2.tenantId, "llm_routes.update");
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(2);
  });

  it("K2024-API-010 managed を保存した後に運営が許可を外した：読むと値は managed のままで選べない（not_allowed）・同じ値の保存は 409・bridge へは変えられる", async () => {
    w = await fresh();
    const f = await wide();
    await allowManaged(w.tenantId);
    expect((await f.save(argsOf(w.admin, { default_route: "managed", offline_route: "wait" }))).status).toBe(200);
    await allowManaged(w.tenantId, false);

    const d = wideData(await f.read(argsOf(w.admin)));
    expect(d.default_route).toBe("managed");
    expect(d.managed_allowed).toBe(false);
    expect(routeOf(d, "managed")).toEqual({ key: "managed", selectable: false, reason: "not_allowed" });

    const same = await f.save(argsOf(w.admin, { default_route: "managed", offline_route: "wait" }));
    expect(same.status).toBe(409);
    expect(bodyOf(same)).toMatchObject({ code: "E-LLM-005", field: "default_route", reason: "not_allowed" });
    expect((await liveRows(w.tenantId))[0]!.default_kind_id).toBe("managed");

    const back = await f.save(argsOf(w.admin, { default_route: "bridge", offline_route: "wait" }));
    expect(back.status).toBe(200);
    expect((await liveRows(w.tenantId))[0]).toMatchObject({ default_kind_id: "bridge", offline_kind_id: "wait" });
    expect(await h.audits(w.tenantId, "llm_routes.update")).toBe(2);
  });

  it("K2024-API-011 上限に届いた知らせを片づける：届いていない・上限なしは 409・E-LLM-006（行も証跡も無い）。届いたら 200 で今月の印と証跡 1・もう一度は 200 で証跡は 1 のまま・超えた会社も 200", async () => {
    w = await fresh();
    // 上限が決まっていない
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 62 * MAN);
    const noLimit = await ack(w.admin);
    expect(noLimit.status).toBe(409);
    expect((await h.json(noLimit))["code"]).toBe("E-LLM-006");
    // 届いていない（62 万／100 万）
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 0, { limit: 100 * MAN });
    const under = await ack(w.admin);
    expect(under.status).toBe(409);
    expect((await h.json(under))["code"]).toBe("E-LLM-006");
    expect(await liveRows(w.tenantId)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(0);
    // ちょうど届いた（100 万／100 万）
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 38 * MAN);
    expect((await dataOf(await read(w.admin))).overage_acknowledged).toBe(false);
    const done = await ack(w.admin);
    expect(done.status, await done.clone().text()).toBe(200);
    const d = await dataOf(done);
    expect(Object.keys(d).sort()).toEqual(TOP_KEYS);
    expect(d.overage_acknowledged).toBe(true);
    const rows = await liveRows(w.tenantId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.overage_ack_period).toBe(monthStart());
    expect(rows[0]!.default_kind_id).toBeNull();
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(1);
    const a = await lastAudit(w.tenantId, "llm_routes.overage_ack");
    expect(a.target_id).toBe(rows[0]!.id);
    expect(a.choke_point_id).toBe("C2");
    expect(a.payload).toEqual({ period_start: monthStart(), tokens: 100 * MAN, limit: 100 * MAN });
    // 行ができた後も、動かす道は既定のまま読める
    expect([d.default_route, d.offline_route]).toEqual(["bridge", "wait"]);
    // もう一度
    const twice = await ack(w.admin2);
    expect(twice.status).toBe(200);
    expect((await dataOf(twice)).overage_acknowledged).toBe(true);
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(1);
    expect((await dataOf(await read(w.admin))).overage_acknowledged).toBe(true);

    // 超えた会社（120 万／100 万）
    const w2 = await fresh();
    await meter(w2.tenantId, "llm.managed.anthropic.tokens", 120 * MAN, { limit: 100 * MAN });
    expect((await ack(w2.admin)).status).toBe(200);
  });

  it("K2024-API-012 DB が落ちた：読む口は 503・E-PAGE-003（data なし）。保存・片づけの証跡が書けない時も 503 で、行は前のまま", async () => {
    w = await fresh();
    await h.breakPool(["getLlmRoutes"], async () => {
      const r = await read(w.admin);
      expect(r.status).toBe(503);
      const j = await h.json(r);
      expect(j["code"]).toBe("E-PAGE-003");
      expect(j["data"]).toBeUndefined();
    });

    const f = await wide();
    await h.breakOn(
      "audit_events",
      w.tenantId,
      "insert",
      async () => {
        const r = await f.save(argsOf(w.admin, { default_route: "byok", offline_route: "wait" }));
        expect(r.status).toBe(503);
        expect(bodyOf(r)["code"]).toBe("E-PAGE-003");
      },
      "new.action = 'llm_routes.update'",
    );
    expect(await liveRows(w.tenantId)).toHaveLength(0);
    expect(wideData(await f.read(argsOf(w.admin))).default_route).toBe("bridge");

    await meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN, { limit: 100 * MAN });
    await h.breakOn(
      "audit_events",
      w.tenantId,
      "insert",
      async () => {
        const r = await ack(w.admin);
        expect(r.status).toBe(503);
        expect((await h.json(r))["code"]).toBe("E-PAGE-003");
      },
      "new.action = 'llm_routes.overage_ack'",
    );
    expect(await liveRows(w.tenantId)).toHaveLength(0);
    expect((await dataOf(await read(w.admin))).overage_acknowledged).toBe(false);
  });

  it("K2024-API-013 1 分の上限：上限 2 で読む口を 3 回呼ぶと 3 回目は 429 で、待つ秒数が付く", async () => {
    w = await fresh();
    h.limits["getLlmRoutes"] = 2;
    try {
      expect((await read(w.admin2)).status).toBe(200);
      expect((await read(w.admin2)).status).toBe(200);
      const third = await read(w.admin2);
      expect(third.status).toBe(429);
      expect(Number((await h.json(third))["retry_after_sec"])).toBeGreaterThan(0);
    } finally {
      h.limits["getLlmRoutes"] = 100_000;
    }
  });

  it("K2024-API-014 DB の守り：メンバーが関数を直に呼ぶと 42501・kaname_app は表を直に書き換えられない・決まりの外の字は 23514・同じ会社の生きた 2 行目は 23505", async () => {
    w = await fresh();
    await meter(w.tenantId, "llm.managed.anthropic.tokens", 100 * MAN, { limit: 100 * MAN });
    expect(await sqlState(fn(w.member, "select app.llm_routes_read($1::text[])", [[...ALL_ROUTES]]))).toBe("42501");
    expect(
      await sqlState(fn(w.member, "select app.llm_routes_save($1, $2, $3::text[])", ["byok", "wait", [...ALL_ROUTES]])),
    ).toBe("42501");
    expect(await sqlState(fn(w.member, "select app.llm_overage_ack()"))).toBe("42501");
    expect(await liveRows(w.tenantId)).toHaveLength(0);

    await h.f.admin.query("insert into llm_routes (tenant_id, default_kind_id, offline_kind_id) values ($1, 'bridge', 'wait')", [
      w.tenantId,
    ]);
    // 管理者でも、関数を通さずに表を直に書き換える道は無い（例外か 0 行。どちらでも値は変わらない）
    await sqlState(fn(w.admin, "update llm_routes set default_kind_id = 'managed' where tenant_id = $1", [w.tenantId]));
    await sqlState(
      fn(w.admin, "update llm_routes set managed_allowed_at = now() where tenant_id = $1", [w.tenantId]),
    );
    expect((await liveRows(w.tenantId))[0]!.default_kind_id).toBe("bridge");
    expect(
      await h.num("select count(*) as n from llm_routes where tenant_id = $1 and managed_allowed_at is not null", [
        w.tenantId,
      ]),
    ).toBe(0);

    expect(
      await sqlState(
        h.f.admin.query("update llm_routes set default_kind_id = 'company-key' where tenant_id = $1", [w.tenantId]),
      ),
    ).toBe("23514");
    expect(
      await sqlState(h.f.admin.query("update llm_routes set offline_kind_id = 'bridge' where tenant_id = $1", [w.tenantId])),
    ).toBe("23514");
    expect(await sqlState(h.f.admin.query("insert into llm_routes (tenant_id) values ($1)", [w.tenantId]))).toBe("23505");
    // 消した行は数えない（消した後なら新しい行を入れられる）
    await h.f.admin.query("update llm_routes set deleted_at = now() where tenant_id = $1", [w.tenantId]);
    expect(await sqlState(h.f.admin.query("insert into llm_routes (tenant_id) values ($1)", [w.tenantId]))).toBe("");
  });

  it("K2024-API-015 口の定数 SELECTABLE_ROUTES は、関門 C3（packages/llm）の ENABLED_ROUTES のうち bridge・byok・managed に当たる字とちょうど同じ", async () => {
    const mine = (await import(FEATURE)) as { SELECTABLE_ROUTES: ReadonlySet<string> };
    const gate = (await import(LLM_PKG)) as { ENABLED_ROUTES: ReadonlySet<string> };
    const want = ALL_ROUTES.filter((k) => gate.ENABLED_ROUTES.has(k));
    expect([...mine.SELECTABLE_ROUTES].sort()).toEqual([...want].sort());
    expect(want).toContain("bridge");
  });
});
