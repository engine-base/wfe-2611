// K-2025 運営：AI の動かし方と使用量（D-083.5・D-083.6）：運営の口 3 本
//   getOpsLlm（GET /api/v1/ops/llm）／getOpsLlmLimit（GET /api/v1/ops/workspaces/:id/llm_limit）／
//   updateOpsLlmLimit（PUT /api/v1/ops/workspaces/:id/llm_limit＝理由・本人確認の取り直し・運営の記録と会社の記録）。
//   テストの名前の頭の行 ID（K2025-…）は 11_tickets/K-2025.md の表の行に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   プランの上限の値（plans.limits の llm_monthly_man・llm_metered_yen_per_man）はこの試験が置く仮の値で、土台（ops-plans.harness.ts）が afterAll で元に戻す。
//   個別の上限（ops_llm_limits）・動かし方（llm_routes）・使用量（usage_meters）はこの回の会社の行だけを afterAll で消す。
//   運営の記録（ops_audit_events）・会社の記録（audit_events）は追記専用なので消さず、前の数との差で数える。
//   提供者ごとの使用量は全社の和なので、置く前と後の差で見る（共用の DB のほかの行を巻き込まない）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import { OPS_TENANT, STEP, startOpsPlans, type OpsPlans } from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsPlans["ws"]>>;
const LIST = "/ops/llm";
const limitPath = (id: string) => `/ops/workspaces/${id}/llm_limit`;
const LIST_KEYS = ["can_edit", "companies", "month", "plan_limits", "providers"];
const COMPANY_KEYS = [
  "allowed_on",
  "custom",
  "limit_man",
  "metered_yen_per_man",
  "name",
  "plan_key",
  "plan_limit_man",
  "plan_name",
  "provider",
  "route",
  "route_closed",
  "status",
  "tenant_id",
  "used_man",
];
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

beforeAll(async () => {
  t = await startOpsPlans("k2025", ["ops-llm"]);
  ops2 = await t.ops("お金 佐野", ["money"]);
  reader = await t.ops("受付", ["inquiry"]);
  // プランの上限の仮の値（無料 20 万・チーム 100 万と従量 300 円・ビジネスは上限なし）。土台が afterAll で plans.limits を戻す
  for (const [key, patch] of [
    ["free", { llm_monthly_man: 20 }],
    ["team", { llm_monthly_man: 100, llm_metered_yen_per_man: 300 }],
  ] as const)
    await t.f.admin.query("update plans set limits = coalesce(limits, '{}'::jsonb) || $3::jsonb where tenant_id = $1 and key = $2", [
      OPS_TENANT,
      key,
      JSON.stringify(patch),
    ]);
  await t.f.admin.query(
    "update plans set limits = coalesce(limits, '{}'::jsonb) - 'llm_monthly_man' - 'llm_metered_yen_per_man' where tenant_id = $1 and key = 'business'",
    [OPS_TENANT],
  );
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
/** 使用量を DB に直に置く（鍵・量・monthsAgo 月前の月）。鍵は llm.managed（会社の和）・llm.managed.<提供者>（提供者ごと）・llm.managed.<提供者>.cost_yen（費用の概算） */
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
const opsAudits = (w: Ws) =>
  t.n("select count(*) as n from ops_audit_events where target_tenant_id = $1 and action like 'llm.limit_%'", [w.tenantId]);
const wsAudits = (w: Ws) =>
  t.n("select count(*) as n from audit_events where tenant_id = $1 and action like 'llm.limit_%' and actor_role = 'ops'", [
    w.tenantId,
  ]);
const override = (w: Ws) =>
  t.row<{ limit_man: number; updated_by: string }>(
    "select limit_man, updated_by from ops_llm_limits where target_tenant_id = $1",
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
  it("K2025-API-001 形：200・no-store・5 欄・今月（日本時間の YYYY-MM）・動かし方の行が無い会社は並びに出ない", async () => {
    const bare = await ws("行なし");
    const { r, j } = await list();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(LIST_KEYS);
    const month = await t.row<{ m: string }>(`select to_char(${MONTH}, 'YYYY-MM') as m`);
    expect(d["month"]).toBe(month?.m);
    expect(d["can_edit"]).toBe(true);
    expect((d["companies"] as Row[]).some((c) => c["tenant_id"] === bare.tenantId)).toBe(false);
    expect((d["companies"] as Row[]).some((c) => c["tenant_id"] === OPS_TENANT)).toBe(false);
  });

  it("K2025-API-002 会社の行：許可済み・申請あり・不要の 3 つの状態と、動かし方・提供者・許可した日・プラン・上限・14 欄", async () => {
    const a = await managed("許可済み");
    const b = await ws("申請", "free");
    await route(b, { closed: "managed" });
    const c = await ws("自分のキー", "business");
    await route(c, { def: "byok", closed: "byok", provider: "anthropic" });
    const [ra, rb, rc] = [await companyOf(a), await companyOf(b), await companyOf(c)];
    expect(Object.keys(ra!).sort()).toEqual(COMPANY_KEYS);
    const day = await t.row<{ d: string }>("select to_char((now() - interval '3 days') at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d");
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
      plan_limit_man: 100,
      limit_man: 100,
      custom: false,
      metered_yen_per_man: 300,
    });
    expect(rb).toMatchObject({
      plan_key: "free",
      route_closed: "managed",
      status: "requested",
      allowed_on: null,
      used_man: null,
      plan_limit_man: 20,
      limit_man: 20,
      metered_yen_per_man: null,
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

  it("K2025-API-003 使用量：会社の量は今月の llm.managed を万に切り捨てる・先月の行と提供者ごとの行と費用の行と運営のキーでない鍵は会社の量に数えない・提供者ごとの会社数と万と費用", async () => {
    const before = await providersNow();
    const a = await managed("使用量 A");
    const b = await managed("使用量 B");
    await meter(a, "llm.managed", 629_998);
    await meter(a, "llm.managed.anthropic", 619_999);
    await meter(a, "llm.managed.openai", 9_999);
    await meter(a, "llm.managed.anthropic.cost_yen", 18_600);
    await meter(a, "llm.managed", 5_000_000, 1); // 先月
    await meter(a, "llm.byok.anthropic", 3_000_000); // 自分のキーの量は運営のキーの量に数えない
    await meter(b, "llm.managed", 880_000);
    await meter(b, "llm.managed.anthropic", 880_000);
    await t.f.admin.query(
      `insert into usage_meters (tenant_id, meter_key, period_start, value) values ($1, 'runs', ${MONTH}, 777777)`,
      [a.tenantId],
    );
    expect((await companyOf(a))?.["used_man"]).toBe(62); // floor(629,998 / 10,000)
    expect((await companyOf(b))?.["used_man"]).toBe(88);
    const after = await providersNow();
    const diff = (p: string, k: string) => Number(after[p]?.[k] ?? 0) - Number(before[p]?.[k] ?? 0);
    expect([diff("anthropic", "companies"), diff("openai", "companies"), diff("google", "companies")]).toEqual([2, 1, 0]);
    expect(diff("anthropic", "cost_yen")).toBe(18_600);
    // 提供者の万は、提供者ごとの和を切り捨てる（会社ごとに切り捨ててから足さない）
    const sum = await t.n(
      `select floor(coalesce(sum(value), 0) / 10000) as n from usage_meters
        where meter_key = 'llm.managed.anthropic' and period_start = ${MONTH} and deleted_at is null`,
    );
    expect(after["anthropic"]?.["used_man"]).toBe(sum);
    expect(Object.keys(after["anthropic"]!).sort()).toEqual(["companies", "cost_yen", "provider", "used_man"]);
  });

  it("K2025-API-004 プランの上限：上限を持つプランだけ plan_limits に出る（値段の安い順）・持たないプランの会社は上限が null のまま読める", async () => {
    const d = (await list()).j.data as Row;
    const limits = d["plan_limits"] as Row[];
    expect(limits.filter((p) => ["free", "team", "business"].includes(String(p["plan_key"])))).toEqual([
      { plan_key: "free", name: "無料", limit_man: 20 },
      { plan_key: "team", name: "チーム", limit_man: 100 },
    ]);
    const c = await managed("上限なしのプラン", "business");
    await meter(c, "llm.managed", 30_000);
    expect(await companyOf(c)).toMatchObject({ used_man: 3, plan_limit_man: null, limit_man: null, custom: false });
  });

  it("K2025-API-005 入口：ログインなし 401・会社の管理者 403（3 本とも）・お金を持たない運営の人は読めて can_edit false、変える口は 403・何も変わらない", async () => {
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
    expect(await override(w)).toEqual({ limit_man: 150, updated_by: ops.id });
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
    expect(detail["by_name"]).toBe("お金 佐野");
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

  it("K2025-API-015 本人確認：取り直していない・20 分前の取り直しは 403 STEP_UP_REQUIRED・上限も記録も前のまま。読む 2 本は取り直さずに 200", async () => {
    const w = await managed("本人確認");
    const body = { limit_man: 150, expected_limit_man: 100, reason: "本人確認" };
    for (const step of [null, 20 * 60]) {
      const { r, j } = await put(w.tenantId, body, { step });
      expect([r.status, j["code"]]).toEqual([403, "STEP_UP_REQUIRED"]);
    }
    expect([await override(w), await opsAudits(w)]).toEqual([undefined, 0]);
    expect((await t.act(ops, "GET", LIST)).status).toBe(200);
    expect((await t.act(ops, "GET", limitPath(w.tenantId))).status).toBe(200);
  });

  it("K2025-API-016 プランに上限が無い会社：変える口は 409 E-OPS-028・何も書かない。読む口は 200 で上限 null", async () => {
    const w = await managed("上限なし", "business");
    const { r, j } = await put(w.tenantId, { limit_man: 500, expected_limit_man: 300, reason: "上限なし" });
    expect([r.status, j["code"]]).toEqual([409, "E-OPS-028"]);
    expect([await override(w), await opsAudits(w)]).toEqual([undefined, 0]);
    const g = await getLimit(w.tenantId);
    expect([g.r.status, (g.j.data as Row)["plan_limit_man"], (g.j.data as Row)["limit_man"]]).toEqual([200, null, null]);
  });

  it("K2025-API-017 動かし方の行が無い会社・申請中の会社でも、上限は変えられる（上限は会社のプランに付く）", async () => {
    const bare = await ws("行なし・変える");
    const asked = await ws("申請中・変える", "free");
    await route(asked, { closed: "managed" });
    expect((await put(bare.tenantId, { limit_man: 120, expected_limit_man: 100, reason: "先に上げる" })).r.status).toBe(200);
    expect((await put(asked.tenantId, { limit_man: 30, expected_limit_man: 20, reason: "先に上げる" })).r.status).toBe(200);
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
    expect((await put(w.tenantId, { limit_man: 1, expected_limit_man: 100, reason: "あ".repeat(500) })).r.status).toBe(200);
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

  it("K2025-API-021 履歴の並び：新しい順に 20 件まで・ほかの会社の変更は混ざらない", async () => {
    const w = await managed("履歴");
    const other = await managed("履歴・ほか");
    await set(other, 777);
    for (let i = 0; i < 22; i += 1) await set(w, 101 + i, `履歴 ${i}`);
    const h = ((await getLimit(w.tenantId)).j.data as Row)["history"] as Row[];
    expect(h).toHaveLength(20);
    expect(h.map((x) => x["to_man"])).toEqual(Array.from({ length: 20 }, (_, i) => 122 - i));
    expect(h.some((x) => x["to_man"] === 777)).toBe(false);
  });

  it("K2025-API-022 運営の記録の字：llm.limit_set は「AI の使用量の上限を変えた」・llm.limit_reset は「AI の使用量の上限をプランの値に戻した」・前からの字は変わらない", async () => {
    const r = await t.row<{ a: string; b: string; c: string; d: string }>(
      `select app.ops_audit_action_label('llm.limit_set') as a, app.ops_audit_action_label('llm.limit_reset') as b,
              app.ops_audit_action_label('peek.read') as c, app.ops_audit_action_label('x.unknown') as d`,
    );
    expect(r).toEqual({
      a: "AI の使用量の上限を変えた",
      b: "AI の使用量の上限をプランの値に戻した",
      c: "中の 1 件を開いた",
      d: "運営の操作",
    });
  });
});

describe("K-2025 DB の守り", () => {
  it("K2025-DB-001 2 層目：会社の人は個別の上限の表を読めず書けない・運営の関数 3 つは 42501・PUBLIC は運営の関数を呼べない", async () => {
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
    ])
      await expect(as((cl) => cl.query(sql))).rejects.toMatchObject({ code: "42501" });
    expect((await override(w))?.limit_man).toBe(150);
    const priv = await t.row<{ a: boolean; b: boolean; c: boolean }>(
      `select has_function_privilege('public', 'app.ops_llm()', 'execute') as a,
              has_function_privilege('public', 'app.ops_llm_limit(uuid)', 'execute') as b,
              has_function_privilege('public', 'app.ops_llm_limit_set(uuid, integer, integer, text)', 'execute') as c`,
    );
    expect(priv).toEqual({ a: false, b: false, c: false });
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
});
