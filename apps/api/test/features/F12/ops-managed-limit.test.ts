// K-2059「運営が用意する API の上限を、運営のプランの画面から付ける・変える・外す」の口の試験（本物の DB・本物の入口）。
//   名前の頭の行 ID（K2059-API-…）は 11_tickets/K-2059.md の表と 1 対 1。
//   プランの案の口で付けた 1 つの値が、会社の側の「止まる」（app.llm_managed_stop）と運営の /ops/llm の両方に同じ数で効くことを見る。
//   足したプラン・案・会社の行は afterAll で消す（今ある 3 つのプランは変えない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { withTenant } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import { OPS_TENANT, PLANS_PATH, PROPOSALS, STEP, startOpsPlans, type OpsPlans } from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsPlans["ws"]>>;
const TAG = randomUUID().slice(0, 8);
const MAN = 10_000;
const managed = (amount: number | null, note = "") => [
  { key: "llm_managed", label: "運営が用意する API の上限（月）", amount, unit: "万トークン相当", note },
];

let t: OpsPlans;
let proposer: Person;
let decider: Person;
const tenants: string[] = [];

beforeAll(async () => {
  t = await startOpsPlans("k2059", [
    "ops-plans-read",
    "ops-plans-add",
    "ops-plans-decide",
    "ops-plans-write",
    "ops-llm",
  ]);
  proposer = await t.ops("上限の佐野", ["plan_propose"]);
  decider = await t.ops("上限の高本", ["plan_decide", "money"]);
});
afterAll(async () => {
  if (!t) return;
  await t.f.admin.query("delete from ops_llm_limits where target_tenant_id = any($1::uuid[])", [tenants]);
  for (const table of ["llm_routes", "usage_meters", "subscriptions"])
    await t.f.admin.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  const mine = await t.f.admin.query<{ id: string }>("select id from plans where tenant_id = $1 and name like $2", [
    OPS_TENANT,
    `%${TAG}`,
  ]);
  const ids = mine.rows.map((r) => r.id);
  await t.f.admin.query("delete from ops_plan_proposals where plan_id = any($1::uuid[])", [ids]);
  await t.f.admin.query("delete from plan_versions where plan_id = any($1::uuid[])", [ids]);
  await t.f.admin.query("delete from plans where id = any($1::uuid[])", [ids]);
  await t.close();
});

const ok = async (r: Response, status: number): Promise<Row> => {
  expect(r.status, await r.clone().text()).toBe(status);
  return (await t.json(r)).data as Row;
};
const decide = async (id: string) =>
  ok(
    await t.act(
      decider,
      "POST",
      `${PROPOSALS}/${id}/decide`,
      { notice_body: "中身が変わります" },
      { stepUpAgoSec: STEP },
    ),
    200,
  );
/** 上限の行を持たない新しいプランを足して決める */
const freshPlan = async (label: string): Promise<{ key: string; id: string }> => {
  const body = {
    name: `${label}${TAG}`,
    price_monthly: 8000,
    member_limit: 10,
    trial_days: 0,
    base_plan_key: "team",
    reason: `${t.run} 足す`,
    quotas: [],
    notify_percent: null,
  };
  const row = await ok(await t.act(proposer, "POST", PLANS_PATH, body), 201);
  await decide(String(row["id"]));
  const key = String(row["plan_key"]);
  const id = (await t.row<{ id: string }>("select id from plans where tenant_id = $1 and key = $2", [OPS_TENANT, key]))!
    .id;
  return { key, id };
};
const propose = (key: string, quotas: unknown) =>
  t.act(proposer, "POST", PROPOSALS, {
    plan_key: key,
    price_monthly: 8000,
    member_limit: 10,
    existing_policy: "keep",
    reason: `${t.run} 上限を変える`,
    quotas,
  });
/** 案を作る → 決める人に回す → 決める */
const change = async (key: string, quotas: unknown) => {
  const id = String((await ok(await propose(key, quotas), 201))["id"]);
  await ok(await t.act(proposer, "POST", `${PROPOSALS}/${id}/submit`, {}), 200);
  await decide(id);
};
/** そのプランに今日入った、運営の API で動く会社。今月は 2 万トークン使った */
const company = async (label: string, planId: string): Promise<Ws> => {
  const w = await t.ws(label);
  tenants.push(w.tenantId);
  await t.f.admin.query("update subscriptions set plan_id = $2, started_at = now() where tenant_id = $1", [
    w.tenantId,
    planId,
  ]);
  await t.f.admin.query(
    "insert into llm_routes (tenant_id, default_kind_id, managed_allowed_at) values ($1, 'managed', now())",
    [w.tenantId],
  );
  await t.f.admin.query(
    `insert into usage_meters (tenant_id, meter_key, period_start, value)
     values ($1, 'llm.managed.anthropic.tokens', date_trunc('month', now() at time zone 'Asia/Tokyo')::date, $2)`,
    [w.tenantId, 2 * MAN],
  );
  return w;
};
/** 会社の側（止まっているか）と運営の側（/ops/llm の上限・届いたか）を並べて読む */
const both = async (w: Ws) => {
  const stop = await withTenant(
    t.f.pool,
    { tenantId: w.tenantId, userId: w.admin.id, role: "member" },
    async (cl) => (await cl.query<{ v: string | null }>("select app.llm_managed_stop() as v")).rows[0]!.v,
  );
  const list = await ok(await t.act(decider, "GET", "/ops/llm"), 200);
  const c = (list["companies"] as Row[]).find((x) => x["tenant_id"] === w.tenantId);
  return [stop, c?.["plan_limit_man"], c?.["limit_man"], c?.["reached"]];
};

describe("K-2059 運営が用意する API の上限", () => {
  it("K2059-API-001 プランの案で付ける・変える・外すと、会社の側の「止まる」と /ops/llm に同じ値で効く：上限なしは止まらない → 2 万で止まる → 3 万に上げると動く → 外すと上限なしに戻る", async () => {
    const p = await freshPlan("上限");
    const w = await company("上限の会社", p.id);
    expect(await both(w)).toEqual([null, null, null, false]);
    await change(p.key, managed(2));
    expect(await both(w)).toEqual(["admin", 2, 2, true]);
    await change(p.key, managed(3));
    expect(await both(w)).toEqual([null, 3, 3, false]);
    await change(p.key, []);
    expect(await both(w)).toEqual([null, null, null, false]);
  });

  it("K2059-API-002 プランに上限を付けた後は、会社ごとの個別の値も変えられ、両方の側に個別の値で効く", async () => {
    const p = await freshPlan("個別");
    const w = await company("個別の会社", p.id);
    const put = (limit: number, expected: number) =>
      t.act(
        decider,
        "PUT",
        `/ops/workspaces/${w.tenantId}/llm_limit`,
        { limit_man: limit, expected_limit_man: expected, reason: "この会社だけ" },
        { stepUpAgoSec: STEP },
      );
    const no = await put(1, 5);
    expect([no.status, (await t.json(no))["code"]]).toEqual([409, "E-OPS-028"]);
    await change(p.key, managed(5));
    expect(await both(w)).toEqual([null, 5, 5, false]);
    await ok(await put(1, 5), 200);
    expect(await both(w)).toEqual(["admin", 5, 1, true]);
  });

  it("K2059-API-003 効かない数は書けない：数なし・0・100000 は 422 で欄 quotas が出て案は増えず、DB の app.plan_quotas_ok も偽。1 と 99999 は書ける形。ほかの行の数の範囲は変わらない", async () => {
    const p = await freshPlan("範囲");
    const count = () => t.n("select count(*)::int as n from ops_plan_proposals where plan_id = $1", [p.id]);
    const okOf = async (quotas: unknown) =>
      (await t.row<{ x: boolean }>("select app.plan_quotas_ok($1::jsonb) as x", [JSON.stringify(quotas)]))!.x;
    const before = await count();
    for (const amount of [null, 0, 100_000]) {
      const r = await propose(p.key, managed(amount, "説明"));
      expect(r.status, String(amount)).toBe(422);
      expect(await r.clone().text(), String(amount)).toContain("quotas");
      expect(await okOf(managed(amount, "説明")), String(amount)).toBe(false);
    }
    expect(await count()).toBe(before);
    expect([await okOf(managed(1)), await okOf(managed(99_999))]).toEqual([true, true]);
    expect(await okOf([{ key: "files", label: "ファイルの量", amount: 100_000, unit: "GB", note: "" }])).toBe(true);
  });
});
