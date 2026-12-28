// K-2029「プランごとの上限の行（数に限らない・0 行でもよい・人数の上限も決めなくてよい）と知らせる %・案で名前を変える・おすすめを付け替える」の単体の試験
//   （本物の DB・本物の入口・偽のログイン（取り直しの秒）・土台 ops-plans.harness.ts＝K-987）。
// テストの名前の頭の行 ID（K2029-…）は 11_tickets/K-2029.md の表のマスに 1 対 1 で結ぶ。
// 今ある listOpsPlans・createPlanProposal・updatePlanProposal・proposeOpsPlanAdd・decidePlanProposal・getPlanProposalImpact・listPlanHistory の形を広げ、
//   口を 1 つ足す：recommendOpsPlan（POST /ops/plans/:plan_key/recommend・おすすめは 1 つだけ）。
// 決める行は、この試験が足したプラン（afterAll で消す）で見る。今ある 3 つのプランを決めるのは K2029-API-012 だけ（土台が版と行を元に戻す・G-10）。
// 金額・数・% の値はどれも試験の中だけの見本で、初めの値ではない
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import {
  HISTORY,
  OPS_TENANT,
  PLAN_ROW_KEYS,
  PLANS_PATH,
  PROPOSAL_KEYS,
  PROPOSALS,
  STEP,
  startOpsPlans,
  type OpsPlans,
} from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
interface Fresh {
  key: string;
  id: string;
  name: string;
}

let t: OpsPlans;
let proposer: Person;
let other: Person;
let decider: Person;
let noCap: Person;
const TAG = randomUUID().slice(0, 8);
let seq = 0;

beforeAll(async () => {
  t = await startOpsPlans("k2029", [
    "ops-plans-read",
    "ops-plans-add",
    "ops-plans-decide",
    "ops-plans-write",
    "ops-plans-impact",
    "ops-plans-recommend",
  ]);
  proposer = await t.ops("形の佐野", ["plan_propose"]);
  other = await t.ops("形の南", ["plan_propose"]);
  decider = await t.ops("決める高本", ["plan_decide"]);
  noCap = await t.ops("問い合わせの湊", ["inquiry"]);
});
afterAll(async () => {
  if (!t) return;
  // この試験が足したプランと、それを指す案・版を消す（案は土台より先に消す・プランを指しているため）
  const mine = await t.f.admin.query<{ id: string }>(
    "select id from plans where tenant_id = $1 and limits ? 'base_key' and name like $2",
    [OPS_TENANT, `%${TAG}`],
  );
  const ids = mine.rows.map((r) => r.id);
  if (ids.length) {
    await t.f.admin.query("delete from ops_plan_proposals where plan_id = any($1::uuid[])", [ids]);
    await t.f.admin.query("delete from plan_versions where plan_id = any($1::uuid[])", [ids]);
    await t.f.admin.query("delete from plans where id = any($1::uuid[])", [ids]);
  }
  await t.close();
});

const reason = (s = "上限と知らせを見直す") => `${t.run} ${s}`;
const data = async (r: Response) => (await t.json(r)).data as Row;
const ok = async (r: Response, status: number) => {
  expect(r.status, await r.clone().text()).toBe(status);
  return data(r);
};
const addBody = (o: Row = {}) => ({
  name: `形${++seq}${TAG}`,
  price_monthly: 8000,
  member_limit: 10,
  trial_days: 14,
  base_plan_key: "team",
  reason: reason("新しいプランを足す"),
  ...o,
});
const add = (who: Person | null, body: unknown) => t.act(who, "POST", PLANS_PATH, body);
const create = (who: Person | null, body: unknown) => t.act(who, "POST", PROPOSALS, body);
const patch = (who: Person, id: string, body: unknown) => t.act(who, "PATCH", `${PROPOSALS}/${id}`, body);
const submit = (who: Person, id: string) => t.act(who, "POST", `${PROPOSALS}/${id}/submit`, {});
const decide = (who: Person, id: string) =>
  t.act(who, "POST", `${PROPOSALS}/${id}/decide`, { notice_body: "プランの中身が変わります" }, { stepUpAgoSec: STEP });
const planId = async (key: string) =>
  (await t.row<{ id: string }>("select id from plans where tenant_id = $1 and key = $2", [OPS_TENANT, key]))!.id;
/** 新しいプランを足して決める（値段 8000・人数 10・上限の行 0・知らせる % なし・版 1）。
 *  上限の行と % を送って足すので、元にするチームの今の形（K2029-API-012 が変える）に左右されない。o は足す案の体に重ねる */
const fresh = async (o: Row = {}): Promise<Fresh> => {
  const body = addBody({ quotas: [], notify_percent: null, ...o });
  const row = await ok(await add(proposer, body), 201);
  await ok(await decide(decider, String(row["id"])), 200);
  const key = String(row["plan_key"]);
  return { key, id: await planId(key), name: body.name };
};
/** 変える案の体（値段と人数は足した時のまま＝今と同じ） */
const change = (p: Fresh, o: Row = {}) => ({
  plan_key: p.key,
  price_monthly: 8000,
  member_limit: 10,
  existing_policy: "keep",
  reason: reason(),
  ...o,
});
/** 案を作って回して決める。決めた案の行を返す */
const decided = async (p: Fresh, o: Row) => {
  const row = await ok(await create(proposer, change(p, o)), 201);
  const id = String(row["id"]);
  await ok(await submit(proposer, id), 200);
  await ok(await decide(decider, id), 200);
  return row;
};
const version = (id: string, v: number) =>
  t.row<{ member_limit: number | null; quotas: unknown; notify_percent: number | null; price_monthly: number }>(
    "select member_limit, quotas, notify_percent, price_monthly from plan_versions where plan_id = $1 and version = $2",
    [id, v],
  );
const listed = async (key: string) => {
  const r = await t.act(proposer, "GET", PLANS_PATH);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await t.json(r)).data as Row[]).find((x) => x["plan_key"] === key);
};
const audit = (action: string, id: string) =>
  t.row<{ payload: Row }>("select payload from ops_audit_events where action = $1 and target_id = $2", [action, id]);
const proposalCount = (id: string) =>
  t.n("select count(*)::int as n from ops_plan_proposals where plan_id = $1 and deleted_at is null", [id]);
const shape = async (plan: string, tenant: string | null, plusDays: number) =>
  (await t.row<{ x: Row }>("select app.plan_shape($1, $2, current_date + $3::int) as x", [plan, tenant, plusDays]))!.x;
const recommend = (who: Person | null, key: string, body: unknown = {}) =>
  t.act(who, "POST", `${PLANS_PATH}/${key}/recommend`, body);
/** いまおすすめのプランの鍵（運営の会社のプランのうち limits.recommended が true の物。無ければ null） */
const recommendedKeys = async (): Promise<string[]> =>
  (
    await t.f.admin.query<{ key: string }>(
      "select key from plans where tenant_id = $1 and deleted_at is null and (limits ->> 'recommended')::boolean is true order by key",
      [OPS_TENANT],
    )
  ).rows.map((r) => r.key);
/** おすすめの印を試験の前の形に戻す（今ある 3 つのプランの行を変える行だけが使う・G-10） */
const restoreRecommended = async (keys: readonly string[]) => {
  await t.f.admin.query(
    "update plans set limits = coalesce(limits, '{}'::jsonb) - 'recommended' where tenant_id = $1 and limits ? 'recommended'",
    [OPS_TENANT],
  );
  if (keys.length)
    await t.f.admin.query(
      `update plans set limits = coalesce(limits, '{}'::jsonb) || '{"recommended": true}'::jsonb where tenant_id = $1 and key = any($2::text[])`,
      [OPS_TENANT, [...keys]],
    );
};
const auditCount = (action: string) =>
  t.n("select count(*)::int as n from ops_audit_events where tenant_id = $1 and action = $2", [OPS_TENANT, action]);
const Q2 = [
  { label: "  AI の使用量（月）  ", amount: 100, unit: "万トークン相当", note: "" },
  { label: "追加の分", amount: null, unit: "", note: "使った分だけ請求" },
];
const qOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ label: `行${i + 1}`, amount: i, unit: "", note: "" }));

describe("K-2029 読む", () => {
  it("K2029-API-001 今ある 3 つのプラン：200・1 行は 13 欄。quotas は []・notify_percent は null・人数は今の版の値のまま（数）・facts の先頭は「N 人まで」。recommended は DB の印のまま（真は 1 つまで）・値段を決めるを持たない人には can_recommend が偽。今ある版の行の quotas・notify_percent は null のまま", async () => {
    const r = await t.act(proposer, "GET", PLANS_PATH);
    expect(r.status, await r.clone().text()).toBe(200);
    const rows = ((await t.json(r)).data as Row[]).filter((x) =>
      ["free", "team", "business"].includes(String(x["plan_key"])),
    );
    expect(rows.map((x) => x["plan_key"])).toEqual(["free", "team", "business"]);
    const marked = await recommendedKeys();
    expect(marked.length).toBeLessThanOrEqual(1);
    expect(rows.filter((x) => x["recommended"] === true).map((x) => x["plan_key"])).toEqual(
      marked.filter((k) => ["free", "team", "business"].includes(k)),
    );
    for (const x of rows) {
      expect(Object.keys(x).sort()).toEqual([...PLAN_ROW_KEYS]);
      expect([x["quotas"], x["notify_percent"]]).toEqual([[], null]);
      expect([typeof x["recommended"], x["can_recommend"]]).toEqual(["boolean", false]);
      const id = await planId(String(x["plan_key"]));
      const terms = (await t.row<{ m: number | null }>(
        "select (app.plan_version_terms($1, $2) ->> 'member_limit')::int as m",
        [id, x["version"]],
      ))!.m;
      expect(typeof x["member_limit"]).toBe("number");
      expect(x["member_limit"]).toBe(terms);
      expect((x["facts"] as { label: string; value: string }[])[0]).toEqual({
        label: "人数",
        value: `${String(terms)} 人まで`,
      });
      const filled = await t.n(
        "select count(*)::int as n from plan_versions where plan_id = $1 and (quotas is not null or notify_percent is not null)",
        [id],
      );
      expect(filled).toBe(0);
    }
  });
});

describe("K-2029 案を作る", () => {
  it("K2029-API-002 上限の行 2 つと知らせる % を入れる：201・20 欄。key は q＋16 進 8 字が付き・label の前後の空白が落ち・amount は 100 と null。before は [] と null。記録 plan.propose は行の数と % の前後だけ（行の名前の字は無い）", async () => {
    const p = await fresh();
    const row = await ok(await create(proposer, change(p, { quotas: Q2, notify_percent: 60 })), 201);
    expect(Object.keys(row).sort()).toEqual([...PROPOSAL_KEYS]);
    const changes = row["changes"] as Row;
    const quotas = changes["quotas"] as Row[];
    expect(quotas).toHaveLength(2);
    for (const q of quotas) expect(String(q["key"])).toMatch(/^q[0-9a-f]{8}$/);
    expect(quotas[0]!["key"]).not.toBe(quotas[1]!["key"]);
    expect(quotas.map(({ key: _k, ...rest }) => rest)).toEqual([
      { label: "AI の使用量（月）", amount: 100, unit: "万トークン相当", note: "" },
      { label: "追加の分", amount: null, unit: "", note: "使った分だけ請求" },
    ]);
    expect(changes["notify_percent"]).toBe(60);
    const before = row["before"] as Row;
    expect([before["quotas"], before["notify_percent"], before["member_limit"]]).toEqual([[], null, 10]);
    const a = await audit("plan.propose", String(row["id"]));
    expect(a?.payload["quotas"]).toEqual({ from: 0, to: 2 });
    expect(a?.payload["notify_percent"]).toEqual({ from: null, to: 60 });
    expect(JSON.stringify(a?.payload)).not.toContain("AI の使用量");
    expect(JSON.stringify(a?.payload)).not.toContain("使った分だけ請求");
  });

  it("K2029-API-003 今と同じか：値段・人数が同じでも知らせる % だけ入れれば 201。quotas・notify_percent を省いて値段・人数が同じなら 409 E-OPS-020。今が 0 行のプランに quotas [] でも 409 E-OPS-020。409 は案も記録も増えない", async () => {
    const p = await fresh();
    const audits = () =>
      t.n(
        `select count(*)::int as n from ops_audit_events
          where action = 'plan.propose'
            and target_id::text in (select id::text from ops_plan_proposals where plan_id = $1)`,
        [p.id],
      );
    const before = [await proposalCount(p.id), await audits()];
    const same = await create(proposer, change(p));
    expect([same.status, (await t.json(same))["code"]]).toEqual([409, "E-OPS-020"]);
    const empty = await create(proposer, change(p, { quotas: [] }));
    expect([empty.status, (await t.json(empty))["code"]]).toEqual([409, "E-OPS-020"]);
    expect([await proposalCount(p.id), await audits()]).toEqual(before);
    const row = await ok(await create(proposer, change(p, { notify_percent: 60 })), 201);
    const changes = row["changes"] as Row;
    expect([changes["notify_percent"], "quotas" in changes]).toEqual([60, false]);
    expect(await proposalCount(p.id)).toBe(before[0]! + 1);
  });

  it("K2029-API-004 人数の上限を決めない：member_limit に null を送ると 201。changes は鍵 member_limit を持ち値が null・before.member_limit は 10", async () => {
    const p = await fresh();
    const row = await ok(await create(proposer, change(p, { member_limit: null })), 201);
    const changes = row["changes"] as Row;
    expect(["member_limit" in changes, changes["member_limit"]]).toEqual([true, null]);
    expect((row["before"] as Row)["member_limit"]).toBe(10);
  });

  it("K2029-API-005 形の誤り：quotas が配列でない・21 個・知らない欄・label が空白だけ／41 字・amount が -1／1.5／2000000001／字・unit 21 字・note 201 字・amount が null で note が空・同じ key・同じ label・key が大文字、notify_percent が 0・101・1.5・字、member_limit が 0 は 422 で、答えにその欄の名前が出て、案は増えない", async () => {
    const p = await fresh();
    const q = (o: Row) => [{ label: "行", amount: 1, unit: "", note: "", ...o }];
    const bad: [string, Row][] = [
      ["quotas", { quotas: "なし" }],
      ["quotas", { quotas: { label: "行" } }],
      ["quotas", { quotas: qOf(21) }],
      ["quotas", { quotas: q({ color: "red" }) }],
      ["quotas", { quotas: q({ label: "   " }) }],
      ["quotas", { quotas: q({ label: "あ".repeat(41) }) }],
      ["quotas", { quotas: q({ amount: -1 }) }],
      ["quotas", { quotas: q({ amount: 1.5 }) }],
      ["quotas", { quotas: q({ amount: 2_000_000_001 }) }],
      ["quotas", { quotas: q({ amount: "100" }) }],
      ["quotas", { quotas: q({ unit: "あ".repeat(21) }) }],
      ["quotas", { quotas: q({ note: "あ".repeat(201) }) }],
      ["quotas", { quotas: q({ amount: null, note: "" }) }],
      ["quotas", { quotas: q({ amount: null, note: "   " }) }],
      ["quotas", { quotas: [...q({ key: "same", label: "一" }), ...q({ key: "same", label: "二" })] }],
      ["quotas", { quotas: [...q({ label: "同じ" }), ...q({ label: " 同じ " })] }],
      ["quotas", { quotas: q({ key: "Llm" }) }],
      ["notify_percent", { notify_percent: 0 }],
      ["notify_percent", { notify_percent: 101 }],
      ["notify_percent", { notify_percent: 1.5 }],
      ["notify_percent", { notify_percent: "60" }],
      ["member_limit", { member_limit: 0 }],
    ];
    const before = await proposalCount(p.id);
    for (const [field, o] of bad) {
      const r = await create(proposer, change(p, { price_monthly: 9000, ...o }));
      const text = await r.clone().text();
      expect(r.status, JSON.stringify(o)).toBe(422);
      expect((await t.json(r))["code"], JSON.stringify(o)).toBe("VALIDATION_ERROR");
      expect(text, JSON.stringify(o)).toContain(field);
    }
    expect(await proposalCount(p.id)).toBe(before);
  });

  it("K2051-API-003 もう使わない鍵：超過の値段の行（llm_managed_metered_yen）を送ると 422 で欄 quotas が出て案は増えない。DB の app.plan_quotas_ok も偽。上限の行（llm_managed）は 201", async () => {
    const p = await fresh();
    const q = (key: string) => [{ key, label: "運営のキー", amount: 300, unit: "", note: "" }];
    const before = await proposalCount(p.id);
    const r = await create(proposer, change(p, { quotas: q("llm_managed_metered_yen") }));
    expect(r.status).toBe(422);
    const text = await r.clone().text();
    expect((await t.json(r))["code"]).toBe("VALIDATION_ERROR");
    expect(text).toContain("quotas");
    expect(await proposalCount(p.id)).toBe(before);
    const okOf = async (key: string) =>
      (await t.row<{ x: boolean }>("select app.plan_quotas_ok($1::jsonb) as x", [JSON.stringify(q(key))]))!.x;
    expect([await okOf("llm_managed_metered_yen"), await okOf("llm_managed")]).toEqual([false, true]);
    await ok(await create(proposer, change(p, { quotas: q("llm_managed") })), 201);
  });

  it("K2029-API-006 境の値：quotas 20 個・label 40 字・amount 0 と 2000000000・unit 20 字・note 200 字・notify_percent 1 と 100 は 201 で、送った値のまま入る", async () => {
    const a = await fresh();
    const edge = [
      { key: "edge_a", label: "あ".repeat(40), amount: 0, unit: "い".repeat(20), note: "う".repeat(200) },
      { key: "edge_b", label: "上の境", amount: 2_000_000_000, unit: "", note: "" },
    ];
    const row = await ok(await create(proposer, change(a, { quotas: edge, notify_percent: 1 })), 201);
    const changes = row["changes"] as Row;
    expect([changes["quotas"], changes["notify_percent"]]).toEqual([edge, 1]);
    const b = await fresh();
    const many = await ok(await create(proposer, change(b, { quotas: qOf(20), notify_percent: 100 })), 201);
    const c2 = many["changes"] as Row;
    expect([(c2["quotas"] as Row[]).length, c2["notify_percent"]]).toEqual([20, 100]);
  });
});

describe("K-2029 案を直す", () => {
  it("K2029-API-007 下書きを直す：quotas だけ送ると並びごと置き換わり、知らせる % は前のまま → notify_percent に null を送ると null（鍵は在る）→ 全部を今の版と同じに直すと 409 E-OPS-020 で案は前のまま。空の体は 422", async () => {
    const p = await fresh();
    const row = await ok(await create(proposer, change(p, { quotas: Q2, notify_percent: 60 })), 201);
    const id = String(row["id"]);
    const one = [{ key: "llm_monthly", label: "AI の使用量（月）", amount: 300, unit: "万トークン相当", note: "" }];
    const first = (await ok(await patch(proposer, id, { quotas: one }), 200))["changes"] as Row;
    expect([first["quotas"], first["notify_percent"]]).toEqual([one, 60]);
    const second = (await ok(await patch(proposer, id, { notify_percent: null }), 200))["changes"] as Row;
    expect(["notify_percent" in second, second["notify_percent"], second["quotas"]]).toEqual([true, null, one]);
    const same = await patch(proposer, id, { price_monthly: 8000, member_limit: 10, quotas: [], notify_percent: null });
    expect([same.status, (await t.json(same))["code"]]).toEqual([409, "E-OPS-020"]);
    const kept = (await t.proposalRow(id))?.["changes"] as Row;
    expect([kept["quotas"], kept["notify_percent"]]).toEqual([one, null]);
    expect((await patch(proposer, id, {})).status).toBe(422);
  });

  it("K2029-API-008 直せない人・直せない状態：ほかの人の下書きは 403 FORBIDDEN・待っている案は 409 E-OPS-021。どちらも changes は前のまま", async () => {
    const p = await fresh();
    const row = await ok(await create(proposer, change(p, { quotas: Q2 })), 201);
    const id = String(row["id"]);
    const before = (await t.proposalRow(id))?.["changes"];
    const no = await patch(other, id, { quotas: [] });
    expect([no.status, (await t.json(no))["code"]]).toEqual([403, "FORBIDDEN"]);
    await ok(await submit(proposer, id), 200);
    const late = await patch(proposer, id, { quotas: [] });
    expect([late.status, (await t.json(late))["code"]]).toEqual([409, "E-OPS-021"]);
    expect((await t.proposalRow(id))?.["changes"]).toEqual(before);
  });
});

describe("K-2029 決める", () => {
  it("K2029-API-009 上限の行と知らせる % を決める：200 decided。版 2 の行に案の 2 行・60・人数。一覧のその行は version 2・quotas 2 行・notify_percent 60・facts に上限の行は無い。記録 plan.decide に行の数と % の前後", async () => {
    const p = await fresh();
    const row = await decided(p, { price_monthly: 8500, quotas: Q2, notify_percent: 60 });
    const quotas = (row["changes"] as Row)["quotas"];
    const v = await version(p.id, 2);
    expect([v?.quotas, v?.notify_percent, v?.member_limit, v?.price_monthly]).toEqual([quotas, 60, 10, 8500]);
    const shown = await listed(p.key);
    expect([shown?.["version"], shown?.["quotas"], shown?.["notify_percent"], shown?.["member_limit"]]).toEqual([
      2,
      quotas,
      60,
      10,
    ]);
    const facts = shown?.["facts"] as { label: string; value: string }[];
    expect(facts[0]).toEqual({ label: "人数", value: "10 人まで" });
    expect(facts.map((f) => f.label)).not.toContain("AI の使用量（月）");
    const a = await audit("plan.decide", String(row["id"]));
    expect([a?.payload["quotas"], a?.payload["notify_percent"]]).toEqual([
      { from: 0, to: 2 },
      { from: null, to: 60 },
    ]);
  });

  it("K2029-API-010 人数の上限なしを決める：版 2 の行の member_limit は null。一覧は member_limit null・facts の先頭が「人数：上限なし」。app.plan_terms の member_limit は null", async () => {
    const p = await fresh();
    await decided(p, { member_limit: null });
    expect((await version(p.id, 2))?.member_limit).toBeNull();
    const shown = await listed(p.key);
    expect(shown?.["member_limit"]).toBeNull();
    expect((shown?.["facts"] as { label: string; value: string }[])[0]).toEqual({ label: "人数", value: "上限なし" });
    const terms = (await t.row<{ x: Row }>("select app.plan_terms($1, null, current_date + 1) as x", [p.id]))!.x;
    expect([terms["version"], terms["member_limit"]]).toEqual([2, null]);
  });

  it("K2029-API-011 引き継ぐ：上限の行と知らせる % を決めた後、値段だけを変える案を決めると、版 3 の行の quotas・notify_percent は版 2 と同じ。その案の changes・before に 2 つの鍵は無い", async () => {
    const p = await fresh();
    await decided(p, { quotas: Q2, notify_percent: 60 });
    const v2 = await version(p.id, 2);
    const row = await decided(p, { price_monthly: 9000 });
    const changes = row["changes"] as Row;
    const before = row["before"] as Row;
    expect(["quotas" in changes, "notify_percent" in changes, "quotas" in before, "notify_percent" in before]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    const v3 = await version(p.id, 3);
    expect([v3?.quotas, v3?.notify_percent, v3?.member_limit, v3?.price_monthly]).toEqual([v2?.quotas, 60, 10, 9000]);
  });

  it("K2029-API-012 版が効く会社：いまの顧客は今のまま（keep）で決めると、30 日前から居る会社の app.plan_shape は前の版（quotas []・% null）、決めた後に入る会社（会社 null）は新しい版（1 行・70）", async () => {
    const team = await t.plan("team");
    const w = await t.ws("前から居る会社", { plan: "team", createdDaysAgo: 30 });
    await t.f.admin.query(
      "update ops_plan_proposals set deleted_at = now() where plan_id = $1 and state in ('draft','waiting') and deleted_at is null",
      [team.id],
    );
    const one = [{ key: "llm_monthly", label: "AI の使用量（月）", amount: 100, unit: "万トークン相当", note: "" }];
    const row = await ok(
      await create(proposer, {
        plan_key: "team",
        price_monthly: team.price,
        member_limit: team.members,
        existing_policy: "keep",
        reason: reason(),
        quotas: one,
        notify_percent: 70,
      }),
      201,
    );
    await ok(await submit(proposer, String(row["id"])), 200);
    await ok(await decide(decider, String(row["id"])), 200);
    const old = await shape(team.id, w.tenantId, 1);
    expect([old["version"], old["quotas"], old["notify_percent"]]).toEqual([team.version, [], null]);
    const next = await shape(team.id, null, 1);
    expect([next["version"], next["quotas"], next["notify_percent"]]).toEqual([team.version + 1, one, 70]);
  });

  it("K2029-API-013 知らせを出す側が読むまでの間：知らせる % 60 を決めると app.plan_shape は 60 を返すが、知らせを出す側（本人の設定・app.pc_notify_at・K-1959）は 80 のまま", async () => {
    const p = await fresh();
    await decided(p, { notify_percent: 60 });
    expect((await shape(p.id, null, 1))["notify_percent"]).toBe(60);
    // 設定の行が無い人の既定。プランの % は知らせを出す側にまだ効かない
    const at = await t.row<{ at: number }>("select app.pc_notify_at($1) as at", [randomUUID()]);
    expect(at!.at).toBe(80);
  });
});

describe("K-2029 新しいプランの案", () => {
  it("K2029-API-014 省く＝元にするプランの写し：元のプランは上限の行 2 つ・60 を決めてある。quotas・notify_percent を省いて出すと changes に 2 つの鍵が無く、決めると版 1 の行が元のプランの今の版と同じ", async () => {
    const base = await fresh();
    await decided(base, { quotas: Q2, notify_percent: 60 });
    const baseNow = await version(base.id, 2);
    const row = await ok(await add(proposer, addBody({ base_plan_key: base.key })), 201);
    const changes = row["changes"] as Row;
    expect(["quotas" in changes, "notify_percent" in changes]).toEqual([false, false]);
    await ok(await decide(decider, String(row["id"])), 200);
    const v1 = await version(await planId(String(row["plan_key"])), 1);
    expect([v1?.quotas, v1?.notify_percent]).toEqual([baseNow?.quotas, 60]);
  });

  it("K2029-API-015 何も持たないプラン：member_limit null・quotas []・notify_percent null で出すと 201（changes に 3 つとも鍵が在る）・プランの行の limits に members の鍵が無い。決めると版 1 は 3 つとも null・[]・null、一覧は member_limit null・quotas []・facts の先頭「上限なし」", async () => {
    const base = await fresh();
    await decided(base, { quotas: Q2, notify_percent: 60 });
    const row = await ok(
      await add(proposer, addBody({ base_plan_key: base.key, member_limit: null, quotas: [], notify_percent: null })),
      201,
    );
    const changes = row["changes"] as Row;
    expect([changes["member_limit"], changes["quotas"], changes["notify_percent"]]).toEqual([null, [], null]);
    expect(["member_limit" in changes, "notify_percent" in changes]).toEqual([true, true]);
    const key = String(row["plan_key"]);
    const limits = (await t.row<{ limits: Row }>("select limits from plans where tenant_id = $1 and key = $2", [
      OPS_TENANT,
      key,
    ]))!.limits;
    expect("members" in limits).toBe(false);
    await ok(await decide(decider, String(row["id"])), 200);
    const v1 = await version(await planId(key), 1);
    expect([v1?.member_limit, v1?.quotas, v1?.notify_percent]).toEqual([null, [], null]);
    const shown = await listed(key);
    expect([shown?.["member_limit"], shown?.["quotas"], shown?.["notify_percent"]]).toEqual([null, [], null]);
    expect((shown?.["facts"] as { label: string; value: string }[])[0]).toEqual({ label: "人数", value: "上限なし" });
  });

  it("K2029-API-016 形の誤り：member_limit 0・quotas が配列でない・notify_percent 101・member_limit の鍵が無い は 422 で、プランも案も増えない", async () => {
    const count = () => t.n("select count(*)::int as n from plans where tenant_id = $1", [OPS_TENANT]);
    const before = await count();
    const { member_limit: _m, ...noMembers } = addBody();
    for (const body of [
      addBody({ member_limit: 0 }),
      addBody({ quotas: "なし" }),
      addBody({ notify_percent: 101 }),
      noMembers,
    ]) {
      const r = await add(proposer, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    expect(await count()).toBe(before);
  });
});

describe("K-2029 入口・影響・失敗・守り", () => {
  it("K2029-API-017 入口：ログインなし 401・値段の案を持たない運営の人 403・顧客の管理者 403。どれも案が増えない", async () => {
    const p = await fresh();
    const w = await t.ws("形を変えられない会社");
    const before = await proposalCount(p.id);
    const body = change(p, { quotas: Q2, notify_percent: 60 });
    expect((await create(null, body)).status).toBe(401);
    expect((await create(noCap, body)).status).toBe(403);
    expect((await create(decider, body)).status).toBe(403);
    expect((await create(w.admin, body)).status).toBe(403);
    expect(await proposalCount(p.id)).toBe(before);
  });

  it("K2029-API-018 影響：顧客の居ない新しいプランで、値段は同じ・人数を上限なしにする案は immediate が true・customers が 0", async () => {
    const p = await fresh();
    const row = await ok(await create(proposer, change(p, { member_limit: null })), 201);
    const id = String(row["id"]);
    await ok(await submit(proposer, id), 200);
    const d = await ok(await t.act(decider, "GET", `${PROPOSALS}/${id}/impact`), 200);
    expect([d["immediate"], d["customers"]]).toEqual([true, 0]);
  });

  it("K2029-API-019 関数が使えない：作るは 503 E-PAGE-003 で案が増えない。決めるは 503 E-PAGE-003 で案は待っているのまま・版の行は増えない", async () => {
    const p = await fresh();
    const before = await proposalCount(p.id);
    const restoreCreate = await t.breakFn("app.ops_plan_proposal_create(jsonb)");
    try {
      const r = await create(proposer, change(p, { quotas: Q2 }));
      expect([r.status, (await t.json(r))["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restoreCreate();
    }
    expect(await proposalCount(p.id)).toBe(before);
    const row = await ok(await create(proposer, change(p, { quotas: Q2 })), 201);
    const id = String(row["id"]);
    await ok(await submit(proposer, id), 200);
    const restoreDecide = await t.breakFn("app.ops_plan_decide(uuid, text)");
    try {
      const r = await decide(decider, id);
      expect([r.status, (await t.json(r))["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restoreDecide();
    }
    expect((await t.proposalRow(id))?.["state"]).toBe("waiting");
    expect(await version(p.id, 2)).toBeUndefined();
  });

  it("K2029-API-020 会社の人の文脈：plan_versions の quotas・notify_percent を直に update しても版の行は変わらない（0 行か 42501）。app.plan_version_shape・app.plan_quotas_ok は 42501。app.plan_shape は読める", async () => {
    const p = await fresh();
    await decided(p, { notify_percent: 60 });
    const w = await t.ws("外から書く会社");
    const before = await version(p.id, 2);
    expect(before?.notify_percent).toBe(60);
    const ctx: TenantContext = { tenantId: w.admin.tenantId, userId: w.admin.id, role: "admin", stepUpAt: null };
    const state = async (sql: string, params: unknown[] = []): Promise<string> =>
      withTenant(t.f.pool, ctx, async (cl) => {
        await cl.query("savepoint s");
        try {
          await cl.query(sql, params);
          return "ok";
        } catch (e) {
          await cl.query("rollback to savepoint s");
          return String((e as { code?: unknown }).code);
        }
      });
    const wrote = await state(
      `update plan_versions set notify_percent = 99, quotas = '[{"key":"x","label":"外","amount":1,"unit":"","note":""}]'::jsonb where plan_id = $1`,
      [p.id],
    );
    expect(["ok", "42501"]).toContain(wrote);
    expect(await version(p.id, 2)).toEqual(before);
    expect(await state(`select app.plan_version_shape('${p.id}'::uuid, 2)`)).toBe("42501");
    expect(await state(`select app.plan_quotas_ok('[]'::jsonb)`)).toBe("42501");
    expect(await state(`select app.plan_shape('${p.id}'::uuid, null, current_date)`)).toBe("ok");
  });

  it("K2029-API-021 DB の 2 層目：notify_percent 0・101 の版の行と quotas が配列でない版の行は 23514。app.plan_quotas_ok は null と [] が真、21 行・同じ key・数も説明も無い行・知らない鍵が偽", async () => {
    const p = await fresh();
    const code = async (sql: string, params: unknown[]) => {
      try {
        await t.f.admin.query(sql, params);
        return "ok";
      } catch (e) {
        return String((e as { code?: unknown }).code);
      }
    };
    const ins = "insert into plan_versions (plan_id, version, notify_percent, quotas) values ($1, $2, $3, $4::jsonb)";
    expect(await code(ins, [p.id, 90, 0, null])).toBe("23514");
    expect(await code(ins, [p.id, 91, 101, null])).toBe("23514");
    expect(await code(ins, [p.id, 92, null, JSON.stringify({ label: "行" })])).toBe("23514");
    expect(await t.n("select count(*)::int as n from plan_versions where plan_id = $1 and version >= 90", [p.id])).toBe(
      0,
    );
    const okOf = async (v: unknown) =>
      (await t.row<{ x: boolean }>("select app.plan_quotas_ok($1::jsonb) as x", [
        v === null ? null : JSON.stringify(v),
      ]))!.x;
    const q = (o: Row = {}) => ({ key: "a", label: "行", amount: 1, unit: "", note: "", ...o });
    expect([await okOf(null), await okOf([]), await okOf([q()])]).toEqual([true, true, true]);
    expect([
      await okOf(qOf(21).map((x, i) => ({ key: `k${i}`, ...x }))),
      await okOf([q(), q({ label: "別" })]),
      await okOf([q({ amount: null, note: "" })]),
      await okOf([q({ color: "red" })]),
    ]).toEqual([false, false, false, false]);
  });
});

describe("K-2029 案で名前を変える", () => {
  it("K2029-API-022 名前だけを変える案：201（値段・人数が今と同じでも）。changes.name は前後の空白が落ちた新しい名前・before.name は今の名前・plan_name は今の名前のまま。記録 plan.propose の payload に name の前後。決めるとプランの名前が替わり、一覧のその行の name が新しい名前・版は 1 つ進む", async () => {
    const p = await fresh();
    const next = `改${p.name}`;
    const row = await ok(await create(proposer, change(p, { name: `  ${next}  ` })), 201);
    expect(Object.keys(row).sort()).toEqual([...PROPOSAL_KEYS]);
    expect((row["changes"] as Row)["name"]).toBe(next);
    expect((row["before"] as Row)["name"]).toBe(p.name);
    expect(row["plan_name"]).toBe(p.name);
    const a = await audit("plan.propose", String(row["id"]));
    expect(a?.payload["name"]).toEqual({ from: p.name, to: next });
    const id = String(row["id"]);
    await ok(await submit(proposer, id), 200);
    expect((await listed(p.key))?.["name"]).toBe(p.name);
    await ok(await decide(decider, id), 200);
    const after = await t.row<{ name: string }>("select name from plans where id = $1", [p.id]);
    expect(after?.name).toBe(next);
    const one = await listed(p.key);
    expect([one?.["name"], one?.["version"]]).toEqual([next, 2]);
    const d = await audit("plan.decide", id);
    expect(d?.payload["name"]).toEqual({ from: p.name, to: next });
  });

  it("K2029-API-023 名前の値：空白だけ・41 字・数は 422（details の欄 name）。ほかのプランと同じ名前・決める人を待っている新しいプランの案と同じ名前は 422（details の欄 name）。今と同じ名前で値段も同じなら 409 E-OPS-020。今と同じ名前で値段を変えると 201 で changes に name の鍵が無い。40 字は 201", async () => {
    const p = await fresh();
    const taken = await fresh();
    const before = await proposalCount(p.id);
    const waitingName = `待ち${++seq}${TAG}`;
    await ok(await add(proposer, addBody({ name: waitingName })), 201);
    for (const name of ["   ", "あ".repeat(41), 5, taken.name, waitingName]) {
      const r = await create(proposer, change(p, { name }));
      expect(r.status, `name=${String(name)}`).toBe(422);
      const j = await t.json(r);
      expect(j["code"]).toBe("VALIDATION_ERROR");
      expect((j["details"] as { field: string }[]).map((x) => x.field)).toContain("name");
    }
    const same = await create(proposer, change(p, { name: p.name }));
    expect([same.status, (await t.json(same))["code"]]).toEqual([409, "E-OPS-020"]);
    expect(await proposalCount(p.id)).toBe(before);
    const priced = await ok(await create(proposer, change(p, { name: p.name, price_monthly: 9000 })), 201);
    expect("name" in (priced["changes"] as Row)).toBe(false);
    expect("name" in (priced["before"] as Row)).toBe(false);
    const q = await fresh();
    const long = `${"長".repeat(40 - TAG.length)}${TAG}`;
    expect([...long]).toHaveLength(40);
    const okRow = await ok(await create(proposer, change(q, { name: long })), 201);
    expect((okRow["changes"] as Row)["name"]).toBe(long);
  });

  it("K2029-API-024 直す・決める時のぶつかり：下書きの名前を直すと changes.name が置き換わり、今の名前に戻すと name の鍵が消える（ほかに変えた物が在る案）。名前を変える案が待っている間に、同じ名前のプランが増えたら、決めるは 409 E-OPS-019 で、プランの名前も版も案の状態も変わらない", async () => {
    const p = await fresh();
    const row = await ok(await create(proposer, change(p, { price_monthly: 9000, name: `一${p.name}` })), 201);
    const id = String(row["id"]);
    const second = await ok(await patch(proposer, id, { name: `二${p.name}` }), 200);
    expect((second["changes"] as Row)["name"]).toBe(`二${p.name}`);
    const back = await ok(await patch(proposer, id, { name: p.name }), 200);
    expect("name" in (back["changes"] as Row)).toBe(false);
    expect((back["changes"] as Row)["price_monthly"]).toBe(9000);

    const clash = `衝${++seq}${TAG}`;
    await ok(await patch(proposer, id, { name: clash }), 200);
    await ok(await submit(proposer, id), 200);
    // 案が待っている間に、同じ名前のプランを DB に直に足す（口は同じ名前を断るので、決める時の 2 層目を見るため）
    await t.f.admin.query(
      `insert into plans (tenant_id, key, name, price_monthly, limits)
       values ($1, $2, $3, 0, '{"base_key": "team"}'::jsonb)`,
      [OPS_TENANT, `k${TAG}${seq}`, clash],
    );
    const r = await decide(decider, id);
    expect([r.status, (await t.json(r))["code"]]).toEqual([409, "E-OPS-019"]);
    expect((await t.proposalRow(id))?.["state"]).toBe("waiting");
    expect((await t.row<{ name: string }>("select name from plans where id = $1", [p.id]))?.name).toBe(p.name);
    expect(await version(p.id, 2)).toBeUndefined();
  });
});

describe("K-2029 おすすめを付け替える", () => {
  it("K2029-API-025 おすすめにする：値段を決めるを持つ人が POST /ops/plans/:plan_key/recommend → 200・13 欄・recommended が真・can_recommend が偽。一覧で真はその 1 行だけ（前のおすすめは偽）。値段・人数・版は変わらない。運営の記録 plan.recommend（的は plans・payload は前と後の鍵）が 1 行。プランの記録に action plan.recommend・plan_name の行が出て、plan_key で絞れる（price・members・to_version は null）", async () => {
    const start = await recommendedKeys();
    const p = await fresh();
    try {
      const before = await listed(p.key);
      expect(before?.["recommended"]).toBe(false);
      const r = await recommend(decider, p.key);
      const row = await ok(r, 200);
      expect(Object.keys(row).sort()).toEqual([...PLAN_ROW_KEYS]);
      expect([row["plan_key"], row["recommended"], row["can_recommend"]]).toEqual([p.key, true, false]);
      expect([row["price_monthly"], row["member_limit"], row["version"]]).toEqual([
        before?.["price_monthly"],
        before?.["member_limit"],
        before?.["version"],
      ]);
      expect(await recommendedKeys()).toEqual([p.key]);
      const list = (await t.json(await t.act(decider, "GET", PLANS_PATH))).data as Row[];
      expect(list.filter((x) => x["recommended"] === true).map((x) => x["plan_key"])).toEqual([p.key]);
      // 値段を決めるを持つ人には、おすすめでない行だけ can_recommend が真
      for (const x of list) expect(x["can_recommend"], String(x["plan_key"])).toBe(x["recommended"] !== true);
      const a = await t.row<{ payload: Row; target_type: string }>(
        "select payload, target_type from ops_audit_events where action = 'plan.recommend' and target_id = $1",
        [p.id],
      );
      expect(a?.target_type).toBe("plans");
      expect(a?.payload).toEqual({ from: start[0] ?? null, to: p.key });
      const hist = (await t.json(await t.act(proposer, "GET", `${HISTORY}?plan_key=${p.key}`))).data as Row[];
      const mine = hist.filter((x) => x["action"] === "plan.recommend");
      expect(mine).toHaveLength(1);
      expect([mine[0]!["plan_name"], mine[0]!["price"], mine[0]!["members"], mine[0]!["to_version"]]).toEqual([
        p.name,
        null,
        null,
        null,
      ]);
      const other = (await t.json(await t.act(proposer, "GET", `${HISTORY}?plan_key=business`))).data as Row[];
      expect(other.filter((x) => x["action"] === "plan.recommend" && x["plan_name"] === p.name)).toEqual([]);
    } finally {
      await restoreRecommended(start);
    }
  });

  it("K2029-API-026 入口と揺れ：ログインなし 401・値段を決めるを持たない運営の人 403・顧客の管理者 403・無い鍵 404・まだ決めていない新しいプランの案のプラン 404。どれも印も記録も変わらない。もうおすすめのプランにもう 1 度 → 200 で記録は増えない。本人確認の取り直しは要らない", async () => {
    const start = await recommendedKeys();
    const p = await fresh();
    const w = await t.ws("おすすめを替えられない会社");
    const pending = await ok(await add(proposer, addBody()), 201);
    const pendingKey = String(pending["plan_key"]);
    try {
      const n0 = await auditCount("plan.recommend");
      expect((await recommend(null, p.key)).status).toBe(401);
      expect((await recommend(proposer, p.key)).status).toBe(403);
      expect((await recommend(noCap, p.key)).status).toBe(403);
      expect((await recommend(w.admin, p.key)).status).toBe(403);
      expect((await recommend(decider, `none_${TAG}`)).status).toBe(404);
      expect(pendingKey).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
      expect((await recommend(decider, pendingKey)).status).toBe(404);
      expect(await recommendedKeys()).toEqual(start);
      expect(await auditCount("plan.recommend")).toBe(n0);
      // 取り直しの秒を渡さない（本人確認が古い）ままで通る
      await ok(await recommend(decider, p.key), 200);
      expect(await auditCount("plan.recommend")).toBe(n0 + 1);
      const again = await ok(await recommend(decider, p.key), 200);
      expect(again["recommended"]).toBe(true);
      expect(await auditCount("plan.recommend")).toBe(n0 + 1);
      expect(await recommendedKeys()).toEqual([p.key]);
    } finally {
      await restoreRecommended(start);
    }
  });

  it("K2029-API-027 失敗と守り：関数を呼べなくすると 503 E-PAGE-003 で印も記録も変わらない。同時に 2 つのプランをおすすめにしても、終わった後の印は 1 つだけ。会社の人の文脈で plans の limits を直に update しても印は変わらない（0 行か 42501）・関数 app.ops_plan_recommend は 42501", async () => {
    const start = await recommendedKeys();
    const a = await fresh();
    const b = await fresh();
    try {
      const n0 = await auditCount("plan.recommend");
      const restore = await t.breakFn("app.ops_plan_recommend(text)");
      try {
        const r = await recommend(decider, a.key);
        expect([r.status, (await t.json(r))["code"]]).toEqual([503, "E-PAGE-003"]);
      } finally {
        await restore();
      }
      expect(await recommendedKeys()).toEqual(start);
      expect(await auditCount("plan.recommend")).toBe(n0);

      const both = await Promise.all([recommend(decider, a.key), recommend(decider, b.key)]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      const now = await recommendedKeys();
      expect(now).toHaveLength(1);
      expect([a.key, b.key]).toContain(now[0]);

      const w = await t.ws("外からおすすめを書く会社");
      const ctx: TenantContext = { tenantId: w.admin.tenantId, userId: w.admin.id, role: "admin", stepUpAt: null };
      const state = async (sql: string, params: unknown[] = []): Promise<string> =>
        withTenant(t.f.pool, ctx, async (cl) => {
          await cl.query("savepoint s");
          try {
            await cl.query(sql, params);
            return "ok";
          } catch (e) {
            await cl.query("rollback to savepoint s");
            return String((e as { code?: unknown }).code);
          }
        });
      const other = now[0] === a.key ? b : a;
      const wrote = await state(
        `update plans set limits = coalesce(limits, '{}'::jsonb) || '{"recommended": true}'::jsonb where id = $1`,
        [other.id],
      );
      expect(["ok", "42501"]).toContain(wrote);
      expect(await recommendedKeys()).toEqual(now);
      expect(await state(`select app.ops_plan_recommend('${other.key}')`)).toBe("42501");
      expect(await recommendedKeys()).toEqual(now);
    } finally {
      await restoreRecommended(start);
    }
  });
});
