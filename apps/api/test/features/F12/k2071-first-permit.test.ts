// K-2071「運営の画面の不具合 2 件」の口と DB の試験（本物の DB・本物の入口・偽のログイン・土台 ops-plans.harness.ts）。
//   1. 動かし方の行がまだ無い会社にも、運営が一覧から最初の許可を出せて、会社は「運営マネージド」を選べるようになる
//   2. 人数の上限なしのプランが在っても、会社のプランの一覧・プランを変える・招待の人数の止め・元の数へ戻す案・記録が正しく動く
//   行 ID（K2071-…）は 11_tickets/K-2071.md の表と 1 対 1。
//   足したプランは全部の会社の一覧に出るので、案・版・契約・頼みの行ごと afterAll で消す（共用の DB・G-10）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import { HISTORY, OPS_TENANT, PLANS_PATH, PROPOSALS, STEP, startOpsPlans, type OpsPlans } from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsPlans["ws"]>>;
interface Unlimited {
  key: string;
  id: string;
  name: string;
}
const ROUTES = "/llm-routes";
const TAG = randomUUID().slice(0, 8);
let t: OpsPlans;
let money: Person;
let proposer: Person;
let decider: Person;
let seq = 0;
const tenants: string[] = [];

beforeAll(async () => {
  t = await startOpsPlans("k2071", [
    "ops-llm",
    "llm-routes",
    "plans",
    "ops-plans-read",
    "ops-plans-add",
    "ops-plans-write",
    "ops-plans-decide",
  ]);
});
// 書く口の上限は 1 人に 1 分あたりの回数で決まるので、試験ごとに新しい運営の人で呼ぶ（ops-llm.test.ts と同じ）
beforeEach(async () => {
  seq += 1;
  money = await t.ops(`お金の木村${seq}`, ["money"]);
  proposer = await t.ops(`足す佐野${seq}`, ["plan_propose"]);
  decider = await t.ops(`決める高本${seq}`, ["plan_decide"]);
});
afterAll(async () => {
  if (!t) return;
  const q = (sql: string, ids: string[]) => t.f.admin.query(sql, [ids]);
  await q("delete from llm_routes where tenant_id = any($1::uuid[])", tenants);
  const mine = await t.f.admin.query<{ id: string }>("select id from plans where tenant_id = $1 and name like $2", [
    OPS_TENANT,
    `%${TAG}`,
  ]);
  const plans = mine.rows.map((r) => r.id);
  await q(
    "delete from plan_change_requests where from_plan_id = any($1::uuid[]) or to_plan_id = any($1::uuid[])",
    plans,
  );
  await q("delete from subscriptions where plan_id = any($1::uuid[])", plans);
  await q("delete from plan_versions where plan_id = any($1::uuid[])", plans);
  await q("delete from ops_plan_proposals where plan_id = any($1::uuid[])", plans);
  await q("delete from plans where id = any($1::uuid[])", plans);
  await t.close();
});

const ws = async (label: string, plan: "free" | "team" = "team"): Promise<Ws> => {
  const w = await t.ws(label, { plan });
  tenants.push(w.tenantId);
  return w;
};
const ok = async (r: Response, status = 200): Promise<Row> => {
  expect(r.status, await r.clone().text()).toBe(status);
  return (await t.json(r)) as Row;
};
const companyOf = async (w: Ws): Promise<Row | undefined> => {
  const d = (await ok(await t.act(money, "GET", "/ops/llm")))["data"] as Row;
  return (d["companies"] as Row[]).find((c) => c["tenant_id"] === w.tenantId);
};
const permit = (w: Ws, allowed: boolean) =>
  t.act(money, "PUT", `/ops/workspaces/${w.tenantId}/llm_permit`, { allowed });
const managedOf = async (w: Ws): Promise<Row | undefined> => {
  const d = (await ok(await t.act(w.admin, "GET", ROUTES)))["data"] as Row;
  return (d["routes"] as Row[]).find((r) => r["key"] === "managed");
};
const chooseManaged = (w: Ws) => t.act(w.admin, "PUT", ROUTES, { default_route: "managed", offline_route: "wait" });

const decide = (id: string) =>
  t.act(decider, "POST", `${PROPOSALS}/${id}/decide`, { notice_body: "プランが変わります" }, { stepUpAgoSec: STEP });
/** 人数の上限なしのプランを足して、別の人が決める（値段 8,000 円） */
const unlimited = async (): Promise<Unlimited> => {
  const name = `上限なし${seq}${TAG}`;
  const body = {
    name,
    price_monthly: 8000,
    member_limit: null,
    trial_days: 0,
    base_plan_key: "team",
    quotas: [],
    notify_percent: null,
    reason: `${t.run} 人数で止めないプランを足す`,
  };
  const row = (await ok(await t.act(proposer, "POST", PLANS_PATH, body), 201))["data"] as Row;
  await ok(await decide(String(row["id"])));
  const key = String(row["plan_key"]);
  const p = await t.row<{ id: string }>("select id from plans where tenant_id = $1 and key = $2", [OPS_TENANT, key]);
  return { key, id: p!.id, name };
};
const change = (p: Unlimited, o: Row = {}) => ({
  plan_key: p.key,
  price_monthly: 8000,
  member_limit: null,
  existing_policy: "keep",
  reason: `${t.run} 人数を見直す`,
  ...o,
});
const payloadOf = async (action: string, id: string): Promise<Row> =>
  (await t.row<{ payload: Row }>("select payload from ops_audit_events where action = $1 and target_id = $2", [
    action,
    id,
  ]))!.payload;

describe("K-2071 最初の許可", () => {
  it("K2071-API-001 動かし方を一度も保存していない会社：運営の一覧に「不要」で出る（動かし方・使用量・許可の日は空）→ 許可する → 許可で出て、会社は運営マネージドを選んで保存できる", async () => {
    const w = await ws("まだ選んでいない会社");
    expect(await t.n("select count(*)::int as n from llm_routes where tenant_id = $1", [w.tenantId])).toBe(0);
    expect(await companyOf(w)).toMatchObject({
      name: w.name,
      plan_key: "team",
      status: "unneeded",
      route: null,
      route_closed: null,
      provider: null,
      allowed_on: null,
      used_man: null,
      reached: false,
    });
    expect((await managedOf(w))?.["selectable"]).toBe(false);
    const refused = await t.json(await chooseManaged(w));
    expect(refused["code"]).toBe("E-LLM-005");

    await ok(await permit(w, true));
    expect(await companyOf(w)).toMatchObject({ status: "allowed", used_man: 0 });
    expect((await managedOf(w))?.["selectable"]).toBe(true);
    await ok(await chooseManaged(w));
    expect(await companyOf(w)).toMatchObject({ status: "allowed", route: "managed", route_closed: "wait" });
  });

  it("K2071-API-002 動かし方を保存した会社も「不要」から許可できる。運営マネージドを選んだ後に止めると「申請あり」、選んでいない会社を止めると「不要」に戻る", async () => {
    const w = await ws("選んだ会社");
    await ok(await t.act(w.admin, "PUT", ROUTES, { default_route: "bridge", offline_route: "byok" }));
    expect((await companyOf(w))?.["status"]).toBe("unneeded");
    await ok(await permit(w, true));
    await ok(await permit(w, false));
    expect((await companyOf(w))?.["status"]).toBe("unneeded");
    await ok(await permit(w, true));
    await ok(await chooseManaged(w));
    await ok(await permit(w, false));
    expect((await companyOf(w))?.["status"]).toBe("requested");
  });

  it("K2071-API-003 一覧の相手：1 社は 1 行だけ。消した会社・作りかけの会社・運営の会社は、行が無くても出ない", async () => {
    const [live, gone, half] = [await ws("生きた会社"), await ws("消した会社"), await ws("作りかけの会社")];
    await t.f.admin.query("update tenants set deleted_at = now() where id = $1", [gone.tenantId]);
    await t.f.admin.query("update tenants set half_made_at = now() where id = $1", [half.tenantId]);
    const d = (await ok(await t.act(money, "GET", "/ops/llm")))["data"] as Row;
    const count = (id: string) => (d["companies"] as Row[]).filter((c) => c["tenant_id"] === id).length;
    expect([live.tenantId, gone.tenantId, half.tenantId, OPS_TENANT].map(count)).toEqual([1, 0, 0, 0]);
  });
});

describe("K-2071 人数の上限なしのプラン", () => {
  it("K2071-API-004 上限なしのプランを足しても、ほかの会社のプランの一覧は読める：その行は member_limit が null・選べる。ほかの行の上限は数のまま", async () => {
    const p = await unlimited();
    const w = await ws("ほかの会社");
    const j = await ok(await t.act(w.admin, "GET", "/workspace/plans"));
    const rows = j["data"] as Row[];
    const one = rows.find((x) => x["plan_key"] === p.key);
    expect(one).toMatchObject({ name: p.name, member_limit: null, current: false, can_choose: true });
    expect(rows.find((x) => x["plan_key"] === "team")?.["member_limit"]).toBe(10);
    expect((j["meta"] as Row)["member_limit"]).toBe(10);
  });

  it("K2071-API-005 上限なしのプランへ変えた会社：変えられて、いまのプランの上限も null。変える前は止まった人数の招待が、変えた後は止まらない", async () => {
    const p = await unlimited();
    const w = await ws("増える会社", "free");
    const seats = (adding: number) =>
      withTenant(t.f.pool, { tenantId: w.tenantId, userId: w.admin.id, role: "member", stepUpAt: null }, async (cl) => {
        await cl.query("select app.seat_check($1::int, '{}')", [adding]);
        return "通る";
      }).catch((e: unknown) => (e as { hint?: string }).hint);
    expect(await seats(100)).toBe("E-PLAN-003");
    await ok(await t.act(w.admin, "POST", "/workspace/plan", { plan_key: p.key }, { stepUpAgoSec: STEP }));
    const j = await ok(await t.act(w.admin, "GET", "/workspace/plans"));
    expect((j["data"] as Row[]).find((x) => x["current"] === true)).toMatchObject({
      plan_key: p.key,
      member_limit: null,
    });
    expect((j["meta"] as Row)["member_limit"]).toBeNull();
    expect(await seats(100)).toBe("通る");
  });

  it("K2071-API-006 上限なしにした後の案：上限なしのままは 409 E-OPS-020。元の数へ戻す案は 201 で、記録と値段の記録の前の人数は null（0 でない）。決めると数に戻る", async () => {
    const p = await unlimited();
    // 前の形：プランの行に、版 1 より古い数だけが残っている
    await t.f.admin.query("update plans set limits = limits || '{\"members\": 10}'::jsonb where id = $1", [p.id]);
    const same = await t.act(proposer, "POST", PROPOSALS, change(p));
    expect([same.status, (await t.json(same))["code"]]).toEqual([409, "E-OPS-020"]);

    const row = (await ok(await t.act(proposer, "POST", PROPOSALS, change(p, { member_limit: 10 })), 201))[
      "data"
    ] as Row;
    const id = String(row["id"]);
    expect((row["before"] as Row)["member_limit"]).toBeNull();
    expect((await payloadOf("plan.propose", id))["members"]).toEqual({ from: null, to: 10 });
    await ok(await t.act(proposer, "POST", `${PROPOSALS}/${id}/submit`, {}));
    await ok(await decide(id));
    expect((await payloadOf("plan.decide", id))["members"]).toEqual({ from: null, to: 10 });
    const history = (await ok(await t.act(proposer, "GET", `${HISTORY}?plan_key=${p.key}`)))["data"] as Row[];
    expect(history.find((h) => h["action"] === "plan.propose")?.["members"]).toEqual({ from: null, to: 10 });
    const w = await ws("戻した後の会社");
    const rows = (await ok(await t.act(w.admin, "GET", "/workspace/plans")))["data"] as Row[];
    expect(rows.find((x) => x["plan_key"] === p.key)?.["member_limit"]).toBe(10);
  });
});
