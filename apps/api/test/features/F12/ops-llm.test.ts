// K-2025 運営：AI の動かし方と使用量（D-083.5・D-083.6）：運営の口 4 本
//   getOpsLlm（GET /api/v1/ops/llm）／getOpsLlmLimit（GET /api/v1/ops/workspaces/:id/llm_limit）／
//   updateOpsLlmLimit（PUT /api/v1/ops/workspaces/:id/llm_limit＝理由・本人確認の取り直し・運営の記録と会社の記録）／
//   updateOpsLlmPermit（PUT /api/v1/ops/workspaces/:id/llm_permit＝運営のキーを許可する・止める・運営の記録と会社の記録）。
//   テストの名前の頭の行 ID（K2025-…）は 11_tickets/K-2025.md の表の行に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   プランの上限・知らせる % は、K-2029 のプランの形（plan_versions.quotas の行・notify_percent）にこの試験が置く仮の値（手伝い planLlm の 1 か所）。
//   置く前の値を覚えて afterAll で戻す（この回に足した版の行は、土台 ops-plans.harness.ts が afterAll で消す）。
//   個別の上限（ops_llm_limits）・動かし方（llm_routes）・使用量（usage_meters）はこの回の会社の行だけを afterAll で消す。
//   運営の記録（ops_audit_events）・会社の記録（audit_events）は追記専用なので消さず、前の数との差で数える。
//   提供者ごとの使用量は全社の和なので、置く前と後の差で見る（共用の DB のほかの行を巻き込まない）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import { OPS_TENANT, PLANS_PATH, STEP, startOpsPlans, type OpsPlans, type PlanKey } from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsPlans["ws"]>>;
const LIST = "/ops/llm";
const limitPath = (id: string) => `/ops/workspaces/${id}/llm_limit`;
const permitPath = (id: string) => `/ops/workspaces/${id}/llm_permit`;
const LIST_KEYS = ["can_edit", "companies", "month", "plan_limits", "providers"];
const COMPANY_KEYS = [
  "allowed_on",
  "custom",
  "limit_man",
  "name",
  "plan_key",
  "plan_limit_man",
  "plan_name",
  "provider",
  "reached",
  "route",
  "route_closed",
  "status",
  "tenant_id",
  "told_by",
  "used_man",
  "warn_percent",
];
const PERMIT_KEYS = ["allowed_on", "status", "tenant_id"];
const LIMIT_KEYS = [
  "can_edit",
  "custom",
  "history",
  "limit_man",
  "name",
  "plan_key",
  "plan_limit_man",
  "plan_name",
  "tenant_id",
];
const HISTORY_KEYS = ["actor_name", "at", "from_man", "id", "reason", "reset", "to_man"];
const MONTH = "date_trunc('month', now() at time zone 'Asia/Tokyo')::date";
const NONE = "00000000-0000-4000-8000-00000000dead";

let t: OpsPlans;
let ops: Person;
let ops2: Person;
let reader: Person;
const tenants: string[] = [];

/** プランの「上限の行」と「知らせる %」を、そのプランの今の版の行に直に置く（K-2029 の形：plan_versions.quotas・notify_percent）。
 *  limit＝運営のキーの月の上限（万・行の鍵 llm_managed）／yen＝前に在った超過の値段の行（鍵 llm_managed_metered_yen・もう読まない・K-2051）。null・省くとその行を置かない。
 *  K-2029 の形が変わったら、直すのはここと DB の関数 app.plan_llm_limit_of の中だけ */
const planLlm = async (key: PlanKey, o: { limit: number | null; yen?: number | null; notify?: number | null }) => {
  const p = await t.plan(key);
  const quotas = [
    ...(o.limit == null
      ? []
      : [{ key: "llm_managed", label: "運営のキーの月の上限", amount: o.limit, unit: "万トークン相当", note: "" }]),
    ...(o.yen == null
      ? []
      : [{ key: "llm_managed_metered_yen", label: "運営のキーの超過の従量", amount: o.yen, unit: "円／万", note: "" }]),
  ];
  await t.f.admin.query(
    `insert into plan_versions (plan_id, version, quotas, notify_percent) values ($1, $2, $3::jsonb, $4)
     on conflict (plan_id, version) do update set quotas = excluded.quotas, notify_percent = excluded.notify_percent`,
    [p.id, p.version, JSON.stringify(quotas), o.notify ?? null],
  );
};
/** 置く前の版の行の値（afterAll で戻す） */
let shapesBefore: { id: string; quotas: unknown; notify_percent: number | null }[] = [];

beforeAll(async () => {
  t = await startOpsPlans("k2025", ["ops-llm", "ops-plans-read"]);
  ops2 = await t.ops("お金 佐野", ["money"]);
  reader = await t.ops("受付", ["inquiry"]);
  shapesBefore = (
    await t.f.admin.query<{ id: string; quotas: unknown; notify_percent: number | null }>(
      `select pv.id, pv.quotas, pv.notify_percent from plan_versions pv join plans p on p.id = pv.plan_id
        where p.tenant_id = $1 and p.key = any($2::text[])`,
      [OPS_TENANT, ["free", "team", "business"]],
    )
  ).rows;
  // 仮の値：無料は上限 20 万（値段と知らせる % は決めていない）・チームは上限 100 万と、もう読まない超過の値段の行と、知らせる 80%・ビジネスは上限の行なし
  await planLlm("free", { limit: 20 });
  await planLlm("team", { limit: 100, yen: 300, notify: 80 });
  await planLlm("business", { limit: null });
});
// 書く口の上限は 1 人に 1 分あたりの回数で決まるので、試験ごとに新しい運営の人で呼ぶ（K-1517 の試験と同じ）
let opsNo = 0;
beforeEach(async () => {
  ops = await t.ops(`お金 高本${++opsNo}`, ["money"]);
});
afterAll(async () => {
  if (!t) return;
  for (const table of ["ops_llm_limits"])
    await t.f.admin.query(`delete from ${table} where target_tenant_id = any($1::uuid[])`, [tenants]);
  for (const table of ["llm_routes", "usage_meters"])
    await t.f.admin.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  for (const v of shapesBefore)
    await t.f.admin.query("update plan_versions set quotas = $2::jsonb, notify_percent = $3 where id = $1", [
      v.id,
      v.quotas === null ? null : JSON.stringify(v.quotas),
      v.notify_percent,
    ]);
  await t.close();
});

const ws = async (label: string, plan: "free" | "team" | "business" = "team"): Promise<Ws> => {
  const w = await t.ws(label, { plan });
  tenants.push(w.tenantId);
  return w;
};
/** 動かし方の行を DB に直に置く（allowed＝運営が許可した・何日前か） */
const route = (
  w: Ws,
  o: { def?: string | null; closed?: string | null; provider?: string | null; allowedDaysAgo?: number | null } = {},
) =>
  t.f.admin.query(
    `insert into llm_routes (tenant_id, default_kind_id, offline_kind_id, provider_id, managed_allowed_by_ops_member_id, managed_allowed_at)
     values ($1, $2, $3, $4, case when $5::int is null then null else $6::uuid end,
             case when $5::int is null then null else now() - make_interval(days => $5::int) end)`,
    [w.tenantId, o.def ?? "bridge", o.closed ?? null, o.provider ?? null, o.allowedDaysAgo ?? null, ops2.id],
  );
/** 運営のキーを許可した会社（いつもは本人の PC・閉じているときは運営のキー） */
const managed = async (label: string, plan: "free" | "team" | "business" = "team"): Promise<Ws> => {
  const w = await ws(label, plan);
  await route(w, { closed: "managed", allowedDaysAgo: 3 });
  return w;
};
/** 使用量を DB に直に置く（鍵・量・monthsAgo 月前の月）。鍵は llm.managed.<提供者>.tokens（量・会社の量はその和）・llm.managed.<提供者>.cost_yen（費用の概算） */
const meter = (w: Ws, key: string, value: number, monthsAgo = 0) =>
  t.f.admin.query(
    `insert into usage_meters (tenant_id, meter_key, period_start, value)
     values ($1, $2, (${MONTH} - make_interval(months => $3::int))::date, $4)`,
    [w.tenantId, key, monthsAgo, value],
  );
const list = async (who: Person | null = ops) => {
  const r = await t.act(who, "GET", LIST);
  return { r, j: await t.json(r) };
};
const companyOf = async (w: Ws, who: Person = ops): Promise<Row | undefined> =>
  (((await list(who)).j.data as Row)["companies"] as Row[]).find((c) => c["tenant_id"] === w.tenantId);
const providersNow = async (): Promise<Record<string, Row>> =>
  Object.fromEntries((((await list()).j.data as Row)["providers"] as Row[]).map((p) => [String(p["provider"]), p]));
const getLimit = async (id: string, who: Person | null = ops) => {
  const r = await t.act(who, "GET", limitPath(id));
  return { r, j: await t.json(r) };
};
const put = async (id: string, body: unknown, o: { who?: Person | null; step?: number | null } = {}) => {
  const r = await t.act(
    o.who === undefined ? ops : o.who,
    "PUT",
    limitPath(id),
    body,
    o.step === null ? {} : { stepUpAgoSec: o.step ?? STEP },
  );
  return { r, j: await t.json(r) };
};
/** 今の値を読んでから変える（200 を確かめる） */
const set = async (w: Ws, limit: number | null, reason = `${Date.now()} 試験の変更`, who: Person = ops) => {
  const now = Number(((await getLimit(w.tenantId, who)).j.data as Row)["limit_man"]);
  const x = await put(w.tenantId, { limit_man: limit, expected_limit_man: now, reason }, { who });
  expect(x.r.status, JSON.stringify(x.j)).toBe(200);
  return x;
};
const permit = async (id: string, body: unknown, who: Person | null = ops) => {
  const r = await t.act(who, "PUT", permitPath(id), body);
  return { r, j: await t.json(r) };
};
/** その会社の生きた動かし方の行（許可の列と動かし方の列） */
const routeRows = async (w: Ws) =>
  (
    await t.f.admin.query<{
      managed_allowed_at: Date | null;
      managed_allowed_by_ops_member_id: string | null;
      default_kind_id: string | null;
      offline_kind_id: string | null;
    }>(
      `select managed_allowed_at, managed_allowed_by_ops_member_id, default_kind_id, offline_kind_id
         from llm_routes where tenant_id = $1 and deleted_at is null`,
      [w.tenantId],
    )
  ).rows;
const permitAudits = (w: Ws) =>
  t.n("select count(*) as n from ops_audit_events where target_tenant_id = $1 and action like 'llm.permit_%'", [
    w.tenantId,
  ]);
const wsPermitAudits = (w: Ws) =>
  t.n(
    "select count(*) as n from audit_events where tenant_id = $1 and action like 'llm.permit_%' and actor_role = 'ops'",
    [w.tenantId],
  );
const lastPermitAudit = (w: Ws) =>
  t.row<{ action: string; target_type: string; payload: Row; ops_member_id: string }>(
    `select action, target_type, payload, ops_member_id from ops_audit_events
      where target_tenant_id = $1 and action like 'llm.permit_%' order by occurred_at desc, id desc limit 1`,
    [w.tenantId],
  );
const opsAudits = (w: Ws) =>
  t.n("select count(*) as n from ops_audit_events where target_tenant_id = $1 and action like 'llm.limit_%'", [
    w.tenantId,
  ]);
const wsAudits = (w: Ws) =>
  t.n(
    "select count(*) as n from audit_events where tenant_id = $1 and action like 'llm.limit_%' and actor_role = 'ops'",
    [w.tenantId],
  );
const override = (w: Ws) =>
  t.row<{ limit_man: number; updated_by: string; plan_id: string }>(
    "select limit_man, updated_by, plan_id from ops_llm_limits where target_tenant_id = $1",
    [w.tenantId],
  );
const lastAudit = (w: Ws) =>
  t.row<{ action: string; target_type: string; target_id: string; payload: Row; ops_member_id: string }>(
    `select action, target_type, target_id, payload, ops_member_id from ops_audit_events
      where target_tenant_id = $1 and action like 'llm.limit_%' order by occurred_at desc, id desc limit 1`,
    [w.tenantId],
  );
const ctxOf = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member", stepUpAt: null });

describe("K-2025 読む（全社）", () => {
  it("K2025-API-001 形：200・no-store・5 欄・今月（日本時間の YYYY-MM）・動かし方の行が無い会社も「不要」で 1 行出る（K-2071）・運営の会社は出ない", async () => {
    const bare = await ws("行なし");
    const { r, j } = await list();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(LIST_KEYS);
    const month = await t.row<{ m: string }>(`select to_char(${MONTH}, 'YYYY-MM') as m`);
    expect(d["month"]).toBe(month?.m);
    expect(d["can_edit"]).toBe(true);
    const mine = (d["companies"] as Row[]).filter((c) => c["tenant_id"] === bare.tenantId);
    expect(mine.map((c) => [c["status"], c["route"], c["used_man"]])).toEqual([["unneeded", null, null]]);
    expect((d["companies"] as Row[]).some((c) => c["tenant_id"] === OPS_TENANT)).toBe(false);
  });

  it("K2025-API-002 会社の行：許可済み・申請あり・不要の 3 つの状態と、動かし方・提供者・許可した日・プラン・上限・知らせる %・16 欄", async () => {
    const a = await managed("許可済み");
    const b = await ws("申請", "free");
    await route(b, { closed: "managed" });
    const c = await ws("自分のキー", "business");
    await route(c, { def: "byok", closed: "byok", provider: "anthropic" });
    const [ra, rb, rc] = [await companyOf(a), await companyOf(b), await companyOf(c)];
    expect(Object.keys(ra!).sort()).toEqual(COMPANY_KEYS);
    const day = await t.row<{ d: string }>(
      "select to_char((now() - interval '3 days') at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d",
    );
    expect(ra).toMatchObject({
      name: a.name,
      plan_key: "team",
      plan_name: "チーム",
      route: "bridge",
      route_closed: "managed",
      provider: null,
      status: "allowed",
      allowed_on: day?.d,
      used_man: 0,
      reached: false,
      plan_limit_man: 100,
      limit_man: 100,
      custom: false,
      warn_percent: 80,
      told_by: null,
    });
    expect(rb).toMatchObject({
      plan_key: "free",
      route_closed: "managed",
      status: "requested",
      allowed_on: null,
      used_man: null,
      plan_limit_man: 20,
      limit_man: 20,
      warn_percent: null,
    });
    expect(rc).toMatchObject({
      plan_key: "business",
      route: "byok",
      route_closed: "byok",
      provider: "anthropic",
      status: "unneeded",
      used_man: null,
      plan_limit_man: null,
      limit_man: null,
      custom: false,
    });
  });

  it("K2025-API-003 使用量：会社の量は今月の llm.managed.<提供者>.tokens の和を万に切り捨てる・先月の行と鍵 llm.managed だけの行と費用の行と運営のキーでない鍵は数えない・提供者ごとの会社数と万と費用・知らない提供者も 1 行", async () => {
    const before = await providersNow();
    const a = await managed("使用量 A");
    const b = await managed("使用量 B");
    await meter(a, "llm.managed.anthropic.tokens", 619_999);
    await meter(a, "llm.managed.openai.tokens", 9_999);
    await meter(a, "llm.managed.anthropic.cost_yen", 18_600);
    await meter(a, "llm.managed", 7_000_000); // 提供者の付かない鍵は読まない（同じ量を 2 か所に持たない）
    await meter(a, "llm.managed.anthropic.tokens", 5_000_000, 1); // 先月
    await meter(a, "llm.byok.anthropic.tokens", 3_000_000); // 自分のキーの量は運営のキーの量に数えない
    await meter(b, "llm.managed.anthropic.tokens", 880_000);
    await meter(b, `llm.managed.k2025_${t.run.replace(/[^a-z0-9]/g, "_")}.tokens`, 20_000); // 知らない提供者
    await t.f.admin.query(
      `insert into usage_meters (tenant_id, meter_key, period_start, value) values ($1, 'runs', ${MONTH}, 777777)`,
      [a.tenantId],
    );
    expect((await companyOf(a))?.["used_man"]).toBe(62); // floor((619,999 + 9,999) / 10,000)
    expect((await companyOf(b))?.["used_man"]).toBe(90); // floor((880,000 + 20,000) / 10,000)
    const after = await providersNow();
    const diff = (p: string, k: string) => Number(after[p]?.[k] ?? 0) - Number(before[p]?.[k] ?? 0);
    expect([diff("anthropic", "companies"), diff("openai", "companies"), diff("google", "companies")]).toEqual([
      2, 1, 0,
    ]);
    expect(diff("anthropic", "cost_yen")).toBe(18_600);
    // 提供者の万は、提供者ごとの和を切り捨てる（会社ごとに切り捨ててから足さない）
    const sum = await t.n(
      `select floor(coalesce(sum(value), 0) / 10000) as n from usage_meters
        where meter_key = 'llm.managed.anthropic.tokens' and period_start = ${MONTH} and deleted_at is null`,
    );
    expect(after["anthropic"]?.["used_man"]).toBe(sum);
    expect(Object.keys(after["anthropic"]!).sort()).toEqual(["companies", "cost_yen", "provider", "used_man"]);
    expect(after[`k2025_${t.run.replace(/[^a-z0-9]/g, "_")}`]).toMatchObject({
      companies: 1,
      used_man: 2,
      cost_yen: null,
    });
  });

  it("K2051-API-001 従量は口に出ない：前に決めた超過の値段の行が版に在っても、読む口の答えに従量の欄が無く、プランの一覧の上限の行にもその行は出ない。版の行の値は消えずに残る", async () => {
    await managed("従量なし");
    const { r, j } = await list();
    expect(r.status).toBe(200);
    expect(JSON.stringify(j)).not.toContain("metered");
    const planner = await t.ops("プラン", ["plan_propose"]);
    const plans = (await t.json(await t.act(planner, "GET", PLANS_PATH))).data as Row[];
    const team = plans.find((p) => p["plan_key"] === "team");
    expect((team?.["quotas"] as Row[]).map((q) => q["key"])).toEqual(["llm_managed"]);
    const p = await t.plan("team");
    const kept = await t.row<{ quotas: Row[] }>(
      "select quotas from plan_versions where plan_id = $1 and version = $2",
      [p.id, p.version],
    );
    expect(kept?.quotas.map((q) => q["key"])).toEqual(["llm_managed", "llm_managed_metered_yen"]);
  });

  it("K2051-API-002 会社の側と運営の側は同じ量を読む：提供者ごとの行の和が、会社の側の量（app.llm_managed_tokens）と運営の used_man・reached の両方に出る。鍵 llm.managed だけの行・費用の行・先月の行はどちらも数えない", async () => {
    const w = await managed("同じ量");
    const own = async () =>
      Number((await t.row<{ n: string }>("select app.llm_managed_tokens($1) as n", [w.tenantId]))!.n);
    await meter(w, "llm.managed", 9_000_000);
    await meter(w, "llm.managed.anthropic.cost_yen", 8_000_000);
    await meter(w, "llm.managed.anthropic.tokens", 7_000_000, 1);
    expect([await own(), (await companyOf(w))?.["used_man"]]).toEqual([0, 0]);
    await meter(w, "llm.managed.anthropic.tokens", 600_000);
    await meter(w, "llm.managed.google.tokens", 399_999);
    expect(await own()).toBe(999_999);
    expect(await companyOf(w)).toMatchObject({ used_man: 99, reached: false });
    await meter(w, "llm.managed.openai.tokens", 1);
    expect(await own()).toBe(1_000_000);
    expect(await companyOf(w)).toMatchObject({ used_man: 100, reached: true });
  });

  it("K2025-API-004 プランの上限：上限を持つプランだけ plan_limits に出る（値段の安い順）・持たないプランの会社は上限が null のまま読める", async () => {
    const d = (await list()).j.data as Row;
    const limits = d["plan_limits"] as Row[];
    expect(limits.filter((p) => ["free", "team", "business"].includes(String(p["plan_key"])))).toEqual([
      { plan_key: "free", name: "無料", limit_man: 20 },
      { plan_key: "team", name: "チーム", limit_man: 100 },
    ]);
    const c = await managed("上限なしのプラン", "business");
    await meter(c, "llm.managed.anthropic.tokens", 30_000);
    expect(await companyOf(c)).toMatchObject({
      used_man: 3,
      reached: false,
      plan_limit_man: null,
      limit_man: null,
      custom: false,
    });
  });

  it("K2025-API-005 入口：ログインなし 401・会社の管理者 403（読む 2 本と変える口）・お金を持たない運営の人は読めて can_edit false、変える口は 403・何も変わらない", async () => {
    const w = await managed("入口");
    const body = { limit_man: 150, expected_limit_man: 100, reason: "入口" };
    expect((await list(null)).r.status).toBe(401);
    expect((await getLimit(w.tenantId, null)).r.status).toBe(401);
    expect((await put(w.tenantId, body, { who: null })).r.status).toBe(401);
    for (const r of [
      (await list(w.admin)).r,
      (await getLimit(w.tenantId, w.admin)).r,
      (await put(w.tenantId, body, { who: w.admin })).r,
    ])
      expect(r.status).toBe(403);
    expect(((await list(reader)).j.data as Row)["can_edit"]).toBe(false);
    const one = await getLimit(w.tenantId, reader);
    expect([one.r.status, (one.j.data as Row)["can_edit"]]).toEqual([200, false]);
    const no = await put(w.tenantId, body, { who: reader });
    expect([no.r.status, no.j["code"]]).toEqual([403, "FORBIDDEN"]);
    expect(await override(w)).toBeUndefined();
    expect(await opsAudits(w)).toBe(0);
  });

  it("K2025-API-006 上限（回数）：読む口を上限まで呼んだ次が 429・retry_after_sec は 1〜60 の整数", async () => {
    const p = await t.ops("回数", ["money"]);
    let last: Response | null = null;
    for (let i = 0; i < 70; i += 1) {
      last = await t.act(p, "GET", LIST);
      if (last.status === 429) break;
    }
    expect(last!.status).toBe(429);
    const sec = Number((await t.json(last!))["retry_after_sec"]);
    expect(Number.isInteger(sec) && sec >= 1 && sec <= 60).toBe(true);
  });
});

describe("K-2025 1 社の上限を読む", () => {
  it("K2025-API-007 形：200・9 欄・プランの値のまま（custom false）・履歴は空", async () => {
    const w = await managed("1 社");
    const { r, j } = await getLimit(w.tenantId);
    expect(r.status).toBe(200);
    expect(Object.keys(j.data as Row).sort()).toEqual(LIMIT_KEYS);
    expect(j.data).toEqual({
      tenant_id: w.tenantId,
      name: w.name,
      plan_key: "team",
      plan_name: "チーム",
      plan_limit_man: 100,
      limit_man: 100,
      custom: false,
      can_edit: true,
      history: [],
    });
  });

  it("K2025-API-008 対象：無い会社・運営の会社・消した会社は 404 NOT_FOUND（読む・変える）・uuid でない :id は 422", async () => {
    const gone = await managed("消した");
    await t.f.admin.query("update tenants set deleted_at = now() where id = $1", [gone.tenantId]);
    const body = { limit_man: 150, expected_limit_man: 100, reason: "対象" };
    for (const id of [NONE, OPS_TENANT, gone.tenantId]) {
      const g = await getLimit(id);
      expect([g.r.status, g.j["code"]], id).toEqual([404, "NOT_FOUND"]);
      const p = await put(id, body);
      expect([p.r.status, p.j["code"]], id).toEqual([404, "NOT_FOUND"]);
    }
    expect((await getLimit("abc")).r.status).toBe(422);
    expect((await put("abc", body)).r.status).toBe(422);
    expect(await override(gone)).toBeUndefined();
  });
});

describe("K-2025 上限を変える", () => {
  it("K2025-API-009 変える：200・個別の値 150・custom true・個別の行・運営の記録 1 行（llm.limit_set・理由・前と後・誰が）・会社の記録にも 1 行・読み直すと同じ・履歴の先頭", async () => {
    const w = await managed("変える");
    const { r, j } = await put(w.tenantId, { limit_man: 150, expected_limit_man: 100, reason: "月末の取り込み" });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(LIMIT_KEYS);
    expect(d).toMatchObject({ plan_limit_man: 100, limit_man: 150, custom: true });
    expect(await override(w)).toEqual({ limit_man: 150, updated_by: ops.id, plan_id: (await t.plan("team")).id });
    expect([await opsAudits(w), await wsAudits(w)]).toEqual([1, 1]);
    const e = await lastAudit(w);
    expect([e?.action, e?.target_type, e?.target_id, e?.ops_member_id]).toEqual([
      "llm.limit_set",
      "ops_llm_limits",
      w.tenantId,
      ops.id,
    ]);
    expect(e?.payload).toMatchObject({ reason: "月末の取り込み", from_man: 100, to_man: 150, reset: false });
    expect(JSON.stringify(e?.payload)).not.toContain(w.name);
    const h = (d["history"] as Row[])[0]!;
    expect(Object.keys(h).sort()).toEqual(HISTORY_KEYS);
    expect(h).toMatchObject({ from_man: 100, to_man: 150, reset: false, reason: "月末の取り込み" });
    expect(String(h["actor_name"])).toContain("お金 高本");
    expect(Number.isNaN(Date.parse(String(h["at"])))).toBe(false);
    expect((await getLimit(w.tenantId)).j.data).toEqual(d);
    expect(await companyOf(w)).toMatchObject({ limit_man: 150, plan_limit_man: 100, custom: true });
  });

  it("K2025-API-010 プランの値に戻す：limit_man null で 150 → 100・個別の行が消える・記録は llm.limit_reset（reset true）", async () => {
    const w = await managed("戻す");
    await set(w, 150);
    const { r, j } = await put(w.tenantId, { limit_man: null, expected_limit_man: 150, reason: "戻す" });
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(j.data).toMatchObject({ limit_man: 100, custom: false });
    expect(await override(w)).toBeUndefined();
    const e = await lastAudit(w);
    expect(e?.action).toBe("llm.limit_reset");
    expect(e?.payload).toMatchObject({ reason: "戻す", from_man: 150, to_man: 100, reset: true });
    expect([await opsAudits(w), await wsAudits(w)]).toEqual([2, 2]);
    expect(((j.data as Row)["history"] as Row[]).map((h) => [h["from_man"], h["to_man"], h["reset"]])).toEqual([
      [150, 100, true],
      [100, 150, false],
    ]);
  });

  it("K2025-API-011 プランの値と同じ数：limit_man 100 を送ると、戻すと同じ（個別の行が消える・llm.limit_reset）", async () => {
    const w = await managed("同じ数で戻す");
    await set(w, 150);
    const { r, j } = await put(w.tenantId, { limit_man: 100, expected_limit_man: 150, reason: "プランと同じ" });
    expect(r.status).toBe(200);
    expect(j.data).toMatchObject({ limit_man: 100, custom: false });
    expect(await override(w)).toBeUndefined();
    expect((await lastAudit(w))?.action).toBe("llm.limit_reset");
  });

  it("K2025-API-012 数が変わらない：今と同じ数は、今の値でも古い値を添えても 200・個別の行も記録も増えない", async () => {
    const w = await managed("同じ値");
    await set(w, 150);
    for (const expected of [150, 100]) {
      const { r, j } = await put(w.tenantId, { limit_man: 150, expected_limit_man: expected, reason: "同じ" });
      expect(r.status).toBe(200);
      expect(j.data).toMatchObject({ limit_man: 150, custom: true });
    }
    const plain = await managed("同じ値・プランのまま");
    const x = await put(plain.tenantId, { limit_man: null, expected_limit_man: 100, reason: "同じ" });
    expect([x.r.status, (x.j.data as Row)["custom"]]).toEqual([200, false]);
    expect([await opsAudits(w), await opsAudits(plain), await override(plain)]).toEqual([1, 0, undefined]);
  });

  it("K2025-API-013 古い値：ほかの人が先に変えた後に、前の値を添えて違う数を送ると 409 E-OPS-027・先に変えた人の名前と時刻・欄なし・上限は先の人のまま", async () => {
    const w = await managed("古い値");
    await set(w, 150, "先に変える", ops2);
    const before = await opsAudits(w);
    const { r, j } = await put(w.tenantId, { limit_man: 200, expected_limit_man: 100, reason: "後から" });
    expect([r.status, j["code"]]).toEqual([409, "E-OPS-027"]);
    const detail = j["detail"] as Row;
    expect(detail["by_name"]).toBe("運営 お金 佐野"); // 土台の運営の人の名前は「運営 <名前>」（ops-ws.harness.ts）
    expect(Number.isNaN(Date.parse(String(detail["at"])))).toBe(false);
    expect(j["details"]).toBeUndefined();
    expect((await override(w))?.limit_man).toBe(150);
    expect(await opsAudits(w)).toBe(before);
  });

  it("K2025-API-014 同時に 2 人：同じ値から違う数を同時に送ると 200 と 409 が 1 つずつ・記録は 1 行だけ", async () => {
    const w = await managed("同時");
    const [a, b] = await Promise.all([
      put(w.tenantId, { limit_man: 150, expected_limit_man: 100, reason: "同時 A" }),
      put(w.tenantId, { limit_man: 200, expected_limit_man: 100, reason: "同時 B" }, { who: ops2 }),
    ]);
    expect([a.r.status, b.r.status].sort()).toEqual([200, 409]);
    expect(await opsAudits(w)).toBe(1);
    expect((await override(w))?.limit_man).toBe(a.r.status === 200 ? 150 : 200);
  });

  it("K2025-API-015 本人確認：取り直していない・20 分前の取り直しは 403 STEP_UP_REQUIRED・上限も記録も前のまま。読む 2 本と許可の口は取り直さずに 200", async () => {
    const w = await managed("本人確認");
    const body = { limit_man: 150, expected_limit_man: 100, reason: "本人確認" };
    for (const step of [null, 20 * 60]) {
      const { r, j } = await put(w.tenantId, body, { step });
      expect([r.status, j["code"]]).toEqual([403, "STEP_UP_REQUIRED"]);
    }
    expect([await override(w), await opsAudits(w)]).toEqual([undefined, 0]);
    expect((await t.act(ops, "GET", LIST)).status).toBe(200);
    expect((await t.act(ops, "GET", limitPath(w.tenantId))).status).toBe(200);
    expect((await permit(w.tenantId, { allowed: true })).r.status).toBe(200);
  });

  it("K2025-API-016 プランに上限が無い会社：変える口は 409 E-OPS-028・何も書かない。読む口は 200 で上限 null", async () => {
    const w = await managed("上限なし", "business");
    const { r, j } = await put(w.tenantId, { limit_man: 500, expected_limit_man: 300, reason: "上限なし" });
    expect([r.status, j["code"]]).toEqual([409, "E-OPS-028"]);
    expect([await override(w), await opsAudits(w)]).toEqual([undefined, 0]);
    const g = await getLimit(w.tenantId);
    expect([g.r.status, (g.j.data as Row)["plan_limit_man"], (g.j.data as Row)["limit_man"]]).toEqual([
      200,
      null,
      null,
    ]);
  });

  it("K2025-API-017 動かし方の行が無い会社・申請中の会社でも、上限は変えられる（上限は会社のプランに付く）", async () => {
    const bare = await ws("行なし・変える");
    const asked = await ws("申請中・変える", "free");
    await route(asked, { closed: "managed" });
    expect((await put(bare.tenantId, { limit_man: 120, expected_limit_man: 100, reason: "先に上げる" })).r.status).toBe(
      200,
    );
    expect((await put(asked.tenantId, { limit_man: 30, expected_limit_man: 20, reason: "先に上げる" })).r.status).toBe(
      200,
    );
    expect([(await override(bare))?.limit_man, (await override(asked))?.limit_man]).toEqual([120, 30]);
  });
});

describe("K-2025 入力", () => {
  it("K2025-API-018 形の誤り：上限（0・100000・1.5・字・無い）・添える今の値（無い・0・字・null）・理由（無い・空・空白だけ・501 字）・知らない欄は 422・何も変えない", async () => {
    const w = await managed("入力");
    const ok = { limit_man: 150, expected_limit_man: 100, reason: "入力" };
    const bad: unknown[] = [
      { ...ok, limit_man: 0 },
      { ...ok, limit_man: 100000 },
      { ...ok, limit_man: 1.5 },
      { ...ok, limit_man: "150" },
      { expected_limit_man: 100, reason: "入力" },
      { limit_man: 150, reason: "入力" },
      { ...ok, expected_limit_man: 0 },
      { ...ok, expected_limit_man: "100" },
      { ...ok, expected_limit_man: null },
      { limit_man: 150, expected_limit_man: 100 },
      { ...ok, reason: "" },
      { ...ok, reason: " 　\n" },
      { ...ok, reason: "あ".repeat(501) },
      { ...ok, note: "知らない欄" },
      [],
      "x",
    ];
    for (const body of bad) {
      const { r, j } = await put(w.tenantId, body);
      expect([r.status, j["code"]], JSON.stringify(body)).toEqual([422, "VALIDATION_ERROR"]);
    }
    expect([await override(w), await opsAudits(w)]).toEqual([undefined, 0]);
    // 境目：1 と 99999 と 500 字の理由は通る
    expect((await put(w.tenantId, { limit_man: 1, expected_limit_man: 100, reason: "あ".repeat(500) })).r.status).toBe(
      200,
    );
    expect((await put(w.tenantId, { limit_man: 99999, expected_limit_man: 1, reason: "境目" })).r.status).toBe(200);
  });

  it("K2025-API-019 表記ゆらぎ：理由は前後の空白（半角・全角・改行）を落として残し、中の空白と全角の字は打ったまま残す", async () => {
    const w = await managed("ゆらぎ");
    await put(w.tenantId, { limit_man: 150, expected_limit_man: 100, reason: " 　\n問い合わせ　ＡＢＣ  の件\n　 " });
    expect((await lastAudit(w))?.payload["reason"]).toBe("問い合わせ　ＡＢＣ  の件");
  });
});

describe("K-2025 失敗と履歴", () => {
  it("K2025-API-020 記録が書けない：503 E-PAGE-003・上限は前のまま・個別の行も会社の記録も増えない（1 つの取引）", async () => {
    const w = await managed("失敗");
    const restore = await t.breakWrites("ops_audit_events", `NEW.target_tenant_id::text = '${w.tenantId}'`);
    try {
      const { r, j } = await put(w.tenantId, { limit_man: 150, expected_limit_man: 100, reason: "失敗" });
      expect([r.status, j["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restore();
    }
    expect([await override(w), await opsAudits(w), await wsAudits(w)]).toEqual([undefined, 0, 0]);
    expect(((await getLimit(w.tenantId)).j.data as Row)["limit_man"]).toBe(100);
  });

  it("K2025-API-021 履歴の並び：新しい順に 20 件まで・ほかの会社の変更と許可の記録は混ざらない", async () => {
    const w = await managed("履歴");
    const other = await managed("履歴・ほか");
    await set(other, 777);
    for (let i = 0; i < 22; i += 1) await set(w, 101 + i, `履歴 ${i}`);
    expect((await permit(w.tenantId, { allowed: false })).r.status).toBe(200); // 許可の記録（llm.permit_stop）が 1 行足される
    const h = ((await getLimit(w.tenantId)).j.data as Row)["history"] as Row[];
    expect(h).toHaveLength(20);
    expect(h.map((x) => x["to_man"])).toEqual(Array.from({ length: 20 }, (_, i) => 122 - i));
    expect(h.some((x) => x["to_man"] === 777)).toBe(false);
    expect(h.every((x) => typeof x["from_man"] === "number" && typeof x["reason"] === "string")).toBe(true);
  });

  it("K2025-API-022 運営の記録の字：上限の 2 つ・許可の 2 つの字が出る・前からの字は変わらない・知らない種類は「運営の操作」", async () => {
    const r = await t.row<{ a: string; b: string; c: string; d: string; e: string; f: string }>(
      `select app.ops_audit_action_label('llm.limit_set') as a, app.ops_audit_action_label('llm.limit_reset') as b,
              app.ops_audit_action_label('peek.read') as c, app.ops_audit_action_label('x.unknown') as d,
              app.ops_audit_action_label('llm.permit_allow') as e, app.ops_audit_action_label('llm.permit_stop') as f`,
    );
    expect(r).toEqual({
      a: "AI の使用量の上限を変えた",
      b: "AI の使用量の上限をプランの値に戻した",
      c: "中の 1 件を開いた",
      d: "運営の操作",
      e: "運営のキーを許可した",
      f: "運営のキーの許可を止めた",
    });
  });
});

describe("K-2025 個別の上限とプラン", () => {
  it("K2025-API-023 プランが変わった：個別 150 の会社がチームから無料に変わると、上限は無料の 20・custom false（個別の行は残るが効かない）。30 に変えると行は 1 行のまま無料のプランに付く", async () => {
    const w = await managed("プランが変わる");
    await set(w, 150);
    const free = await t.plan("free");
    await t.f.admin.query("update subscriptions set plan_id = $2 where tenant_id = $1 and deleted_at is null", [
      w.tenantId,
      free.id,
    ]);
    const g = await getLimit(w.tenantId);
    expect(g.j.data).toMatchObject({ plan_key: "free", plan_limit_man: 20, limit_man: 20, custom: false });
    expect(await companyOf(w)).toMatchObject({ plan_limit_man: 20, limit_man: 20, custom: false });
    expect((await override(w))?.limit_man).toBe(150);
    const x = await put(w.tenantId, { limit_man: 30, expected_limit_man: 20, reason: "無料で上げる" });
    expect(x.r.status, JSON.stringify(x.j)).toBe(200);
    expect(x.j.data).toMatchObject({ limit_man: 30, custom: true });
    expect(await override(w)).toMatchObject({ limit_man: 30, plan_id: free.id });
    expect(await t.n("select count(*) as n from ops_llm_limits where target_tenant_id = $1", [w.tenantId])).toBe(1);
    expect((await lastAudit(w))?.payload).toMatchObject({ from_man: 20, to_man: 30, reset: false });
  });

  it("K2025-API-024 個別の値とプランの値が同じ：個別 150 の後にプランの上限が 150 になった会社に limit_man null → 200・custom false・個別の行が消える・記録は llm.limit_reset 1 行（150 → 150）", async () => {
    const w = await managed("プランと同じ値の個別");
    await set(w, 150);
    await planLlm("team", { limit: 150, yen: 300, notify: 80 });
    try {
      expect((await getLimit(w.tenantId)).j.data).toMatchObject({ plan_limit_man: 150, limit_man: 150, custom: true });
      const before = await opsAudits(w);
      const { r, j } = await put(w.tenantId, { limit_man: null, expected_limit_man: 150, reason: "個別を外す" });
      expect(r.status, JSON.stringify(j)).toBe(200);
      expect(j.data).toMatchObject({ limit_man: 150, custom: false });
      expect(await override(w)).toBeUndefined();
      expect(await opsAudits(w)).toBe(before + 1);
      const e = await lastAudit(w);
      expect(e?.action).toBe("llm.limit_reset");
      expect(e?.payload).toMatchObject({ reason: "個別を外す", from_man: 150, to_man: 150, reset: true });
    } finally {
      await planLlm("team", { limit: 100, yen: 300, notify: 80 });
    }
  });
});

describe("K-2025 運営のキーを許可する・止める", () => {
  it("K2025-API-025 許可する：申請中の会社 → 200・3 欄・allowed・許可した日は日本時間の今日・行の許可の列（いつ・誰が）・動かし方の列は前のまま・運営の記録と会社の記録に 1 行ずつ・読む口でも allowed", async () => {
    const w = await ws("許可する", "free");
    await route(w, { closed: "managed" });
    const { r, j } = await permit(w.tenantId, { allowed: true });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const today = await t.row<{ d: string }>("select to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d");
    expect(Object.keys(j.data as Row).sort()).toEqual(PERMIT_KEYS);
    expect(j.data).toEqual({ tenant_id: w.tenantId, status: "allowed", allowed_on: today?.d });
    const rows = await routeRows(w);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.managed_allowed_at).not.toBeNull();
    expect([rows[0]?.managed_allowed_by_ops_member_id, rows[0]?.default_kind_id, rows[0]?.offline_kind_id]).toEqual([
      ops.id,
      "bridge",
      "managed",
    ]);
    expect([await permitAudits(w), await wsPermitAudits(w)]).toEqual([1, 1]);
    const e = await lastPermitAudit(w);
    expect([e?.action, e?.target_type, e?.ops_member_id]).toEqual(["llm.permit_allow", "llm_routes", ops.id]);
    expect(e?.payload).toMatchObject({ from: "requested", to: "allowed" });
    expect(JSON.stringify(e?.payload)).not.toContain(w.name);
    expect(await companyOf(w)).toMatchObject({ status: "allowed", allowed_on: today?.d, used_man: 0 });
  });

  it("K2025-API-026 止める：許可済みの会社（今月 62 万）→ 200・requested・許可した日 null・行の許可の列が 2 つとも null・記録 llm.permit_stop・今月の使用は読む口に残る", async () => {
    const w = await managed("止める");
    await meter(w, "llm.managed.anthropic.tokens", 620_000);
    const { r, j } = await permit(w.tenantId, { allowed: false });
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(j.data).toEqual({ tenant_id: w.tenantId, status: "requested", allowed_on: null });
    const rows = await routeRows(w);
    expect([rows[0]?.managed_allowed_at, rows[0]?.managed_allowed_by_ops_member_id, rows[0]?.offline_kind_id]).toEqual([
      null,
      null,
      "managed",
    ]);
    const e = await lastPermitAudit(w);
    expect([e?.action, e?.payload["from"], e?.payload["to"]]).toEqual(["llm.permit_stop", "allowed", "requested"]);
    expect([await permitAudits(w), await wsPermitAudits(w)]).toEqual([1, 1]);
    expect(await companyOf(w)).toMatchObject({ status: "requested", allowed_on: null, used_man: 62, limit_man: 100 });
    // 運営のキーを選んでいない会社を止めると unneeded
    const own = await ws("止める・自分のキー");
    await route(own, { def: "byok", closed: "byok", provider: "anthropic", allowedDaysAgo: 1 });
    expect((await permit(own.tenantId, { allowed: false })).j.data).toMatchObject({ status: "unneeded" });
  });

  it("K2025-API-027 同じ向き・同時・行なし：もう許可済みを許可／許可の無い会社を止める は 200 で何も書かない。2 人が同時に許可すると 200 が 2 つで記録は 1 行。動かし方の行が無い会社を許可すると行が 1 つ足される", async () => {
    const a = await managed("もう許可済み");
    const at = (await routeRows(a))[0]?.managed_allowed_at;
    const x = await permit(a.tenantId, { allowed: true });
    expect([x.r.status, (x.j.data as Row)["status"]]).toEqual([200, "allowed"]);
    expect((await routeRows(a))[0]?.managed_allowed_at).toEqual(at);
    const b = await ws("許可の無い会社", "free");
    await route(b, { closed: "managed" });
    const y = await permit(b.tenantId, { allowed: false });
    expect([y.r.status, (y.j.data as Row)["status"]]).toEqual([200, "requested"]);
    expect([await permitAudits(a), await permitAudits(b)]).toEqual([0, 0]);
    const c = await ws("同時に許可", "free");
    await route(c, { closed: "managed" });
    const both = await Promise.all([
      permit(c.tenantId, { allowed: true }),
      permit(c.tenantId, { allowed: true }, ops2),
    ]);
    expect(both.map((z) => z.r.status)).toEqual([200, 200]);
    expect(await permitAudits(c)).toBe(1);
    const bare = await ws("行なし・許可");
    const z = await permit(bare.tenantId, { allowed: true });
    expect([z.r.status, (z.j.data as Row)["status"]]).toEqual([200, "allowed"]);
    const rows = await routeRows(bare);
    expect(rows).toHaveLength(1);
    expect([rows[0]?.default_kind_id, rows[0]?.offline_kind_id, rows[0]?.managed_allowed_by_ops_member_id]).toEqual([
      null,
      null,
      ops.id,
    ]);
    expect((await permit(bare.tenantId, { allowed: false })).r.status).toBe(200);
    expect((await routeRows(bare))[0]?.managed_allowed_at).toBeNull();
  });

  it("K2025-API-028 入口と形：ログインなし 401・会社の管理者 403・お金を持たない運営の人 403 FORBIDDEN・無い会社と運営の会社と消した会社 404・uuid でない :id と体の誤り 6 通りは 422・どれも何も変わらない", async () => {
    const w = await ws("許可の入口", "free");
    await route(w, { closed: "managed" });
    expect((await permit(w.tenantId, { allowed: true }, null)).r.status).toBe(401);
    expect((await permit(w.tenantId, { allowed: true }, w.admin)).r.status).toBe(403);
    const no = await permit(w.tenantId, { allowed: true }, reader);
    expect([no.r.status, no.j["code"]]).toEqual([403, "FORBIDDEN"]);
    const gone = await managed("許可・消した");
    await t.f.admin.query("update tenants set deleted_at = now() where id = $1", [gone.tenantId]);
    for (const id of [NONE, OPS_TENANT, gone.tenantId]) {
      const p = await permit(id, { allowed: false });
      expect([p.r.status, p.j["code"]], id).toEqual([404, "NOT_FOUND"]);
    }
    expect((await permit("abc", { allowed: true })).r.status).toBe(422);
    const bad: unknown[] = [
      {},
      { allowed: "true" },
      { allowed: 1 },
      { allowed: null },
      { allowed: true, reason: "知らない欄" },
      [],
    ];
    for (const body of bad) {
      const { r, j } = await permit(w.tenantId, body);
      expect([r.status, j["code"]], JSON.stringify(body)).toEqual([422, "VALIDATION_ERROR"]);
    }
    expect((await routeRows(w))[0]?.managed_allowed_at).toBeNull();
    expect((await routeRows(gone))[0]?.managed_allowed_at).not.toBeNull();
    expect([await permitAudits(w), await permitAudits(gone)]).toEqual([0, 0]);
  });

  it("K2025-API-029 記録が書けない：503 E-PAGE-003・許可の列は null のまま・運営の記録も会社の記録も増えない（1 つの取引）", async () => {
    const w = await ws("許可の失敗", "free");
    await route(w, { closed: "managed" });
    const restore = await t.breakWrites("ops_audit_events", `NEW.target_tenant_id::text = '${w.tenantId}'`);
    try {
      const { r, j } = await permit(w.tenantId, { allowed: true });
      expect([r.status, j["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restore();
    }
    expect((await routeRows(w))[0]?.managed_allowed_at).toBeNull();
    expect([await permitAudits(w), await wsPermitAudits(w)]).toEqual([0, 0]);
    expect((await companyOf(w))?.["status"]).toBe("requested");
  });

  it("K2025-API-030 届いた境と先に伝えた人：999,999 トークン／100 万は reached false・ちょうど 1,000,000 は reached true（used_man 100）。今月の上限の知らせを片づけた証跡の人の名前が told_by・先月の証跡だけなら null", async () => {
    const w = await managed("届いた境");
    await meter(w, "llm.managed.anthropic.tokens", 999_999);
    expect(await companyOf(w)).toMatchObject({ used_man: 99, limit_man: 100, reached: false, told_by: null });
    await meter(w, "llm.managed.openai.tokens", 1);
    expect(await companyOf(w)).toMatchObject({ used_man: 100, limit_man: 100, reached: true });
    const ack = (who: Ws, daysAgo: number) =>
      t.f.admin.query(
        `insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, occurred_at)
         values ($1, $2, 'member', 'llm_routes.overage_ack', 'llm_routes', now() - make_interval(days => $3::int))`,
        [who.tenantId, who.admin.id, daysAgo],
      );
    await ack(w, 0);
    const name = await t.row<{ n: string }>("select display_name as n from members where id = $1", [w.admin.id]);
    expect((await companyOf(w))?.["told_by"]).toBe(name?.n);
    const old = await managed("先月の証跡");
    await ack(old, 40);
    expect((await companyOf(old))?.["told_by"]).toBeNull();
  });
});

describe("K-2025 DB の守り", () => {
  it("K2025-DB-001 2 層目：会社の人は個別の上限の表を読めず書けない・運営の関数 4 つは 42501・PUBLIC は運営の関数を呼べない", async () => {
    const w = await managed("守り");
    await set(w, 150);
    const as = <T>(fn: (cl: PoolClient) => Promise<T>) => withTenant(t.f.pool, ctxOf(w.admin), fn);
    expect((await as((cl) => cl.query("select * from ops_llm_limits"))).rowCount).toBe(0);
    await expect(
      as((cl) => cl.query("insert into ops_llm_limits (target_tenant_id, limit_man) values ($1, 99999)", [w.tenantId])),
    ).rejects.toMatchObject({ code: "42501" });
    expect((await as((cl) => cl.query("update ops_llm_limits set limit_man = 99999"))).rowCount).toBe(0);
    for (const sql of [
      "select app.ops_llm()",
      `select app.ops_llm_limit('${w.tenantId}')`,
      `select app.ops_llm_limit_set('${w.tenantId}', 99999, 150, '守り')`,
      `select app.ops_llm_permit_set('${w.tenantId}', false)`,
    ])
      await expect(as((cl) => cl.query(sql))).rejects.toMatchObject({ code: "42501" });
    expect((await override(w))?.limit_man).toBe(150);
    expect((await routeRows(w))[0]?.managed_allowed_at).not.toBeNull();
    const priv = await t.row<{ a: boolean; b: boolean; c: boolean; d: boolean }>(
      `select has_function_privilege('public', 'app.ops_llm()', 'execute') as a,
              has_function_privilege('public', 'app.ops_llm_limit(uuid)', 'execute') as b,
              has_function_privilege('public', 'app.ops_llm_limit_set(uuid, integer, integer, text)', 'execute') as c,
              has_function_privilege('public', 'app.ops_llm_permit_set(uuid, boolean)', 'execute') as d`,
    );
    expect(priv).toEqual({ a: false, b: false, c: false, d: false });
  });

  it("K2025-DB-002 表の守り：同じ会社の 2 行目は 23505・上限 0 と 100000 は 23514", async () => {
    const w = await managed("表の守り");
    await set(w, 150);
    const ins = (limit: number, tenant = w.tenantId) =>
      t.f.admin.query("insert into ops_llm_limits (target_tenant_id, limit_man) values ($1, $2)", [tenant, limit]);
    await expect(ins(200)).rejects.toMatchObject({ code: "23505" });
    const x = await ws("表の守り 2");
    await expect(ins(0, x.tenantId)).rejects.toMatchObject({ code: "23514" });
    await expect(ins(100000, x.tenantId)).rejects.toMatchObject({ code: "23514" });
  });

  it("K2025-DB-003 上限を決める 1 か所（会社の側の関数が読む）：app.llm_limit_for は 変える前 100・150 に変えた後 150・戻した後 100・上限の無いプランの会社は null。アプリの役は直に呼べない", async () => {
    const w = await managed("上限の関数");
    const limitFor = async (x: Ws) =>
      (await t.f.admin.query<{ n: number | null }>("select app.llm_limit_for($1) as n", [x.tenantId])).rows[0]?.n;
    expect(await limitFor(w)).toBe(100);
    await set(w, 150);
    expect(await limitFor(w)).toBe(150);
    await set(w, null);
    expect(await limitFor(w)).toBe(100);
    const none = await managed("上限の関数・上限なし", "business");
    expect(await limitFor(none)).toBeNull();
    const priv = await t.row<{ a: boolean; b: boolean }>(
      `select has_function_privilege('kaname_app', 'app.llm_limit_for(uuid)', 'execute') as a,
              has_function_privilege('kaname_app', 'app.llm_plan_limit(uuid)', 'execute') as b`,
    );
    expect(priv).toEqual({ a: false, b: false });
  });
});
