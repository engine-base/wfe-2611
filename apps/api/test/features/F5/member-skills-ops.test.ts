// K-2021「運営がスキルを作る・版を出す・プランで配る（配る側の最小の口）」の単体の試験
//   （本物の DB・本物の入口・偽のログイン（本人確認の取り直しの秒）・土台 apps/api/test/features/F12/ops-plans.harness.ts）。
// テストの名前の頭の行 ID（K2021-OPS-…）は 11_tickets/K-2021.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2021.py で作る。4 つとも auth は ops・権限 ops:distribute）:
//   listOpsSkills    GET  /api/v1/ops/skills               200 { data: OpsSkillRow[] }（作った順）
//   createOpsSkill   POST /api/v1/ops/skills               体 { key, name, summary, does, out, service?, change_reason }  201 { data: OpsSkillRow }（下書き・版 1）
//   releaseOpsSkill  POST /api/v1/ops/skills/:id/versions  体 { name?, summary, does, out, service?, change_reason }      201 { data: OpsSkillRow }（版 +1）
//   dealOpsSkill     PUT  /api/v1/ops/skills/:id/plans     体 { plan_ids: uuid[], change_reason }                          200 { data: OpsSkillRow, meta: { added, removed } }
//   OpsSkillRow の鍵はちょうど 12：id・key・name・state・version・summary・does・out・service・plan_ids・places・last_released_at
//   state：draft（まだ 1 回も配っていない）・live（配るプランが 1 つ以上）・stopped（配った後に配るプランを 0 にした）
//   書く 3 つは本人確認の取り直し（15 分）が要る。断り：401／403／404／409 E-SKILL-004（同じ key）／409 E-SKILL-005（今の版と同じ中身）／422／503
//   配る＝配るプランの会社に tenant_distributions の行（version_in_use は null＝いつも今の版・enabled は true）を足し、外れた会社の行を消した印にする。
//   運営の記録は skill.create・skill.release・skill.deal（ops_audit_events・相手は distributions の行）
// この試験が作ったプラン・配るもの・配りの行は afterAll で消す（共用の DB・G-10）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { OPS_TENANT, STEP, startOpsPlans, type OpsPlans } from "../F12/ops-plans.harness.js";
import type { Ws } from "../F12/ops-ws.harness.js";

type Json = Record<string, unknown>;
const PATH = "/ops/skills";
const ROW_KEYS = [
  "does",
  "id",
  "key",
  "last_released_at",
  "name",
  "out",
  "places",
  "plan_ids",
  "service",
  "state",
  "summary",
  "version",
];
const TAG = randomUUID().slice(0, 8).replace(/-/g, "");
const STEPPED = { stepUpAgoSec: STEP };

let t: OpsPlans;
let dealer: Person; // 配るものを持つ運営の人
let noCap: Person; // 配るものを持たない運営の人
let planA: string; // この試験だけのプラン 2 つ（ほかの試験の会社を巻き込まない）
let planB: string;
let seq = 0;

const bodyOf = (o: Json = {}): Json => ({
  key: `k2021_${TAG}_${++seq}`,
  name: "メールを送る",
  summary: "チケットの中身からメールを書き、承認されたら送る",
  does: "チケットの中身と相手とのやりとりから、メールの下書きを作ります。",
  out: "approval",
  change_reason: `${TAG} スキルを足す`,
  ...o,
});
const create = (who: Person | null, body: unknown, o = STEPPED) => t.act(who, "POST", PATH, body, o);
const release = (who: Person | null, id: string, body: unknown, o = STEPPED) =>
  t.act(who, "POST", `${PATH}/${id}/versions`, body, o);
const deal = (who: Person | null, id: string, body: unknown, o = STEPPED) =>
  t.act(who, "PUT", `${PATH}/${id}/plans`, body, o);
const fieldsOf = (j: Json): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const made = async (o: Json = {}): Promise<Json> => {
  const r = await create(dealer, bodyOf(o));
  expect(r.status, await r.clone().text()).toBe(201);
  return (await t.json(r)).data as Json;
};
const dealtTo = async (id: string, plans: string[]): Promise<{ data: Json; meta: Json }> => {
  const r = await deal(dealer, id, { plan_ids: plans, change_reason: `${TAG} 配る` });
  expect(r.status, await r.clone().text()).toBe(200);
  const j = await t.json(r);
  return { data: j.data as Json, meta: j.meta as Json };
};
/** 会社を作り、この試験のプランに乗せる */
const wsOn = async (label: string, plan: string): Promise<Ws> => {
  const w = await t.ws(label);
  await t.f.admin.query("update subscriptions set plan_id = $1 where tenant_id = $2", [plan, w.tenantId]);
  return w;
};
/** 会社への配りの行（消していない物） */
const tdRows = (tenantId: string, skillId: string) =>
  t.f.admin
    .query<{ version_in_use: number | null; enabled: boolean | null }>(
      "select version_in_use, enabled from tenant_distributions where tenant_id = $1 and distribution_id = $2 and deleted_at is null",
      [tenantId, skillId],
    )
    .then((r) => r.rows);
const opsAudits = (action: string, id: string) =>
  t.n("select count(*) as n from ops_audit_events where action = $1 and target_id = $2", [action, id]);
/** 会社の人が自分のスキルの一覧を読む */
const mySkills = async (who: Person): Promise<Json[]> => {
  const r = await t.call(who, "GET", "/me/skills");
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await t.json(r)).data as Json[]) ?? [];
};

beforeAll(async () => {
  t = await startOpsPlans("k2021", ["member-skills"]);
  dealer = await t.ops("配る高本", ["distribute"]);
  noCap = await t.ops("問い合わせの湊", ["inquiry"]);
  const plan = async (label: string): Promise<string> =>
    (await t.row<{ id: string }>(
      "insert into plans (tenant_id, key, name, price_monthly, limits) values ($1, $2, $3, 0, '{}'::jsonb) returning id",
      [OPS_TENANT, `k2021-${TAG}-${label}`, `K2021 ${label} ${TAG}`],
    ))!.id;
  planA = await plan("a");
  planB = await plan("b");
}, 60_000);

afterAll(async () => {
  if (!t) return;
  const mine = (
    await t.f.admin.query<{ id: string }>("select id from distributions where tenant_id = $1 and key like $2", [
      OPS_TENANT,
      `k2021_${TAG}_%`,
    ])
  ).rows.map((r) => r.id);
  if (mine.length) {
    await t.f.admin.query("delete from member_skill_runs where distribution_id = any($1::uuid[])", [mine]);
    await t.f.admin.query("delete from member_skill_uses where distribution_id = any($1::uuid[])", [mine]);
    await t.f.admin.query("delete from tenant_distributions where distribution_id = any($1::uuid[])", [mine]);
    await t.f.admin.query("delete from distribution_versions where distribution_id = any($1::uuid[])", [mine]);
    await t.f.admin.query("delete from distributions where id = any($1::uuid[])", [mine]);
  }
  await t.f.admin.query("delete from subscriptions where plan_id = any($1::uuid[])", [[planA, planB]]);
  await t.f.admin.query("delete from plans where id = any($1::uuid[])", [[planA, planB]]);
  await t.close();
});

describe("K-2021 運営がスキルを作る・版を出す（createOpsSkill・releaseOpsSkill・listOpsSkills）", () => {
  it("K2021-OPS-001 スキルを作る：201・鍵はちょうど 12・state は draft・version 1・plan_ids は []・places 0・service は null・DB に配るもの（kind_id は skill）と版 1 の中身・運営の記録 skill.create が 1・一覧に出る", async () => {
    const body = bodyOf();
    const r = await create(dealer, body);
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await t.json(r)).data as Json;
    expect(Object.keys(d).sort()).toEqual(ROW_KEYS);
    expect([d["key"], d["name"], d["state"], d["version"], d["plan_ids"], d["places"], d["service"]]).toEqual([
      body["key"],
      "メールを送る",
      "draft",
      1,
      [],
      0,
      null,
    ]);
    expect([d["summary"], d["does"], d["out"]]).toEqual([body["summary"], body["does"], "approval"]);
    const row = await t.row<{ kind_id: string; current_version: number; snapshot: Json }>(
      `select d.kind_id, d.current_version, v.snapshot from distributions d
         join distribution_versions v on v.distribution_id = d.id and v.version = 1 where d.id = $1`,
      [d["id"]],
    );
    expect([row!.kind_id, row!.current_version]).toEqual(["skill", 1]);
    expect(row!.snapshot).toEqual({ summary: body["summary"], does: body["does"], out: "approval" });
    expect(await opsAudits("skill.create", String(d["id"]))).toBe(1);
    const list = await t.act(dealer, "GET", PATH);
    expect(list.status).toBe(200);
    const mine = ((await t.json(list)).data as Json[]).find((x) => x["id"] === d["id"]);
    expect(mine).toEqual(d);
  });

  it("K2021-OPS-002 ログイン情報が要るスキルを作る：service は { name, credential_name } のまま返り、版の中身にも同じ形で残る", async () => {
    // 全角の括弧は、どの口でも入口の表記ゆらぎの決まり（NFKC）で半角にそろう
    const sent = { name: "X（旧 Twitter）", credential_name: "X_LOGIN" };
    const service = { name: "X(旧 Twitter)", credential_name: "X_LOGIN" };
    const d = await made({ name: "X に投稿する", service: sent });
    expect(d["service"]).toEqual(service);
    const v = await t.row<{ snapshot: Json }>(
      "select snapshot from distribution_versions where distribution_id = $1 and version = 1",
      [d["id"]],
    );
    expect(v!.snapshot["service"]).toEqual(service);
  });

  it("K2021-OPS-003 入力の形：key が決まりの外・name が無い・summary が空・does が無い・out が決まりの外・service.credential_name が小文字・change_reason が空白だけ・知らない欄 はどれも 422（details に欄）・配るものは増えない", async () => {
    const before = await t.n("select count(*) as n from distributions where tenant_id = $1 and key like $2", [
      OPS_TENANT,
      `k2021_${TAG}_%`,
    ]);
    const bad: [Json, string][] = [
      [bodyOf({ key: "Bad-Key" }), "key"],
      [bodyOf({ name: undefined }), "name"],
      [bodyOf({ summary: "" }), "summary"],
      [bodyOf({ does: undefined }), "does"],
      [bodyOf({ out: "public" }), "out"],
      [bodyOf({ service: { name: "X", credential_name: "x_login" } }), "service"],
      [bodyOf({ change_reason: "   " }), "change_reason"],
      [bodyOf({ plan_ids: [planA] }), "plan_ids"],
    ];
    for (const [body, field] of bad) {
      const r = await create(dealer, body);
      expect(r.status, `${field} ${await r.clone().text()}`).toBe(422);
      expect(fieldsOf(await t.json(r)).some((f) => f === field || f.startsWith(`${field}.`))).toBe(true);
    }
    expect(
      await t.n("select count(*) as n from distributions where tenant_id = $1 and key like $2", [
        OPS_TENANT,
        `k2021_${TAG}_%`,
      ]),
    ).toBe(before);
  });

  it("K2021-OPS-004 同じ key でもう一度作る：409・E-SKILL-004・体は error と code だけ・配るものは 1 つのまま", async () => {
    const d = await made();
    const r = await create(dealer, bodyOf({ key: d["key"] }));
    expect(r.status, await r.clone().text()).toBe(409);
    const j = await t.json(r);
    expect(Object.keys(j).sort()).toEqual(["code", "error"]);
    expect(j["code"]).toBe("E-SKILL-004");
    expect(await t.n("select count(*) as n from distributions where tenant_id = $1 and key = $2", [OPS_TENANT, d["key"]])).toBe(1);
  });

  it("K2021-OPS-005 人：ログインなしは 401・配るものを持たない運営の人は 403・会社の人は 403（4 つの口とも）・本人確認を取り直していない書く口は 403・配るものは増えない", async () => {
    const d = await made();
    const w = await wsOn("人を見る会社", planA);
    const body = bodyOf();
    const dealBody = { plan_ids: [planA], change_reason: `${TAG} 配る` };
    const relBody = { summary: "直した", does: "直した中身", out: "none", change_reason: `${TAG} 直す` };
    for (const who of [null, noCap, w.admin]) {
      const want = who === null ? 401 : 403;
      expect((await t.act(who, "GET", PATH, undefined, STEPPED)).status, "一覧").toBe(want);
      expect((await create(who, body)).status, "作る").toBe(want);
      expect((await release(who, String(d["id"]), relBody)).status, "版").toBe(want);
      expect((await deal(who, String(d["id"]), dealBody)).status, "配る").toBe(want);
    }
    expect((await create(dealer, body, {})).status, "取り直しなしで作る").toBe(403);
    expect((await release(dealer, String(d["id"]), relBody, {})).status, "取り直しなしで版").toBe(403);
    expect((await deal(dealer, String(d["id"]), dealBody, {})).status, "取り直しなしで配る").toBe(403);
    expect(await t.n("select count(*) as n from distributions where tenant_id = $1 and key = $2", [OPS_TENANT, body["key"]])).toBe(0);
    expect(await tdRows(w.tenantId, String(d["id"]))).toEqual([]);
    expect(
      await t.n("select current_version as n from distributions where id = $1", [d["id"]]),
    ).toBe(1);
  });

  it("K2021-OPS-006 新しい版を出す：201・version が 2・中身と name が新しい物・last_released_at が入る・版 1 の行は残る・運営の記録 skill.release が 1／今の版と同じ中身は 409 E-SKILL-005 で版は増えない", async () => {
    const d = await made();
    const id = String(d["id"]);
    const next = { name: "メールを書いて送る", summary: "直した説明", does: "直した中身", out: "none", change_reason: `${TAG} 直す` };
    const r = await release(dealer, id, next);
    expect(r.status, await r.clone().text()).toBe(201);
    const row = (await t.json(r)).data as Json;
    expect(Object.keys(row).sort()).toEqual(ROW_KEYS);
    expect([row["version"], row["name"], row["summary"], row["does"], row["out"]]).toEqual([
      2,
      "メールを書いて送る",
      "直した説明",
      "直した中身",
      "none",
    ]);
    expect(Number.isNaN(Date.parse(String(row["last_released_at"])))).toBe(false);
    expect(await t.n("select count(*) as n from distribution_versions where distribution_id = $1", [id])).toBe(2);
    expect(await opsAudits("skill.release", id)).toBe(1);
    const same = await release(dealer, id, next);
    expect(same.status, await same.clone().text()).toBe(409);
    expect((await t.json(same))["code"]).toBe("E-SKILL-005");
    expect(await t.n("select count(*) as n from distribution_versions where distribution_id = $1", [id])).toBe(2);
  });

  it("K2021-OPS-007 指す物がスキルでない：無い id・消したスキル・ひな形の配るもの（kind_id が skill でない）に版を出す・配る はどれも 404・体は error と code だけ／:id が uuid でないは 422", async () => {
    const gone = await made();
    await t.f.admin.query("update distributions set deleted_at = now() where id = $1", [gone["id"]]);
    const template = await t.row<{ id: string }>(
      "select id from distributions where tenant_id = $1 and key = 'kind' and deleted_at is null",
      [OPS_TENANT],
    );
    const relBody = { summary: "直した", does: "直した中身", out: "none", change_reason: `${TAG} 直す` };
    const dealBody = { plan_ids: [planA], change_reason: `${TAG} 配る` };
    for (const id of [randomUUID(), String(gone["id"]), template!.id]) {
      for (const r of [await release(dealer, id, relBody), await deal(dealer, id, dealBody)]) {
        expect(r.status, `${id} ${await r.clone().text()}`).toBe(404);
        expect(Object.keys(await t.json(r)).sort()).toEqual(["code", "error"]);
      }
    }
    expect((await release(dealer, "not-a-uuid", relBody)).status).toBe(422);
    expect((await deal(dealer, "not-a-uuid", dealBody)).status).toBe(422);
  });
});

describe("K-2021 運営がスキルをプランで配る（dealOpsSkill）", () => {
  it("K2021-OPS-008 プラン A に配る：200・state は live・plan_ids は [A]・places と meta.added はプラン A の会社の数・その会社に配りの行（version_in_use は null・enabled は true）・プラン B の会社と運営の会社には行が無い・会社の人の一覧に出る／出ない・運営の記録 skill.deal が 1", async () => {
    const a1 = await wsOn("配る A1", planA);
    const a2 = await wsOn("配る A2", planA);
    const b1 = await wsOn("配る B1", planB);
    const d = await made();
    const id = String(d["id"]);
    const { data, meta } = await dealtTo(id, [planA]);
    const onA = await t.n(
      `select count(*) as n from tenants x where x.deleted_at is null and x.half_made_at is null
          and x.id <> app.ops_tenant_id() and app.tenant_plan_id(x.id) = $1`,
      [planA],
    );
    expect(onA).toBeGreaterThanOrEqual(2);
    expect([data["state"], data["plan_ids"], data["places"]]).toEqual(["live", [planA], onA]);
    expect(meta).toEqual({ added: onA, removed: 0 });
    for (const w of [a1, a2]) expect(await tdRows(w.tenantId, id)).toEqual([{ version_in_use: null, enabled: true }]);
    expect(await tdRows(b1.tenantId, id)).toEqual([]);
    expect(await tdRows(OPS_TENANT, id)).toEqual([]);
    expect((await mySkills(a1.admin)).map((s) => s["id"])).toContain(id);
    expect((await mySkills(b1.admin)).map((s) => s["id"])).not.toContain(id);
    expect(await opsAudits("skill.deal", id)).toBe(1);
  });

  it("K2021-OPS-009 配った後に新しい版を出す：会社の人の一覧の version・summary・does が、会社が何もしなくても新しい版になる", async () => {
    const w = await wsOn("版を受ける会社", planA);
    const d = await made();
    const id = String(d["id"]);
    await dealtTo(id, [planA]);
    const r = await release(dealer, id, { summary: "版 2 の説明", does: "版 2 の中身", out: "none", change_reason: `${TAG} 直す` });
    expect(r.status, await r.clone().text()).toBe(201);
    const mine = (await mySkills(w.admin)).find((s) => s["id"] === id)!;
    expect([mine["version"], mine["summary"], mine["does"], mine["out"]]).toEqual([2, "版 2 の説明", "版 2 の中身", "none"]);
  });

  it("K2021-OPS-010 配るプランを替える・外す：A → B にすると A の会社の行は消した印・B の会社に行（meta は added と removed の数）／[] にすると state は stopped・places 0・会社の人の一覧から消える／1 人ずつの「使う」の行は消さない", async () => {
    const a = await wsOn("替える A", planA);
    const b = await wsOn("替える B", planB);
    const d = await made();
    const id = String(d["id"]);
    await dealtTo(id, [planA]);
    const set = await t.call(a.admin, "PATCH", `/me/skills/${id}`, { use: true });
    expect(set.status, await set.clone().text()).toBe(200);
    const moved = await dealtTo(id, [planB]);
    expect(moved.data["plan_ids"]).toEqual([planB]);
    expect(Number(moved.meta["added"])).toBeGreaterThanOrEqual(1);
    expect(Number(moved.meta["removed"])).toBeGreaterThanOrEqual(1);
    expect(await tdRows(a.tenantId, id)).toEqual([]);
    expect(await tdRows(b.tenantId, id)).toEqual([{ version_in_use: null, enabled: true }]);
    expect((await mySkills(a.admin)).map((s) => s["id"])).not.toContain(id);
    const stopped = await dealtTo(id, []);
    expect([stopped.data["state"], stopped.data["plan_ids"], stopped.data["places"]]).toEqual(["stopped", [], 0]);
    expect((await mySkills(b.admin)).map((s) => s["id"])).not.toContain(id);
    expect(
      await t.n("select count(*) as n from member_skill_uses where tenant_id = $1 and distribution_id = $2", [a.tenantId, id]),
    ).toBe(1);
  });

  it("K2021-OPS-011 もう一度同じプランで配る（配り直し）：前からの会社の行は 1 つのまま・管理者が全員に使わせないにした値（enabled false）は変わらない・後からそのプランに替えた会社にだけ行が足される（meta.added は 1・removed は 0）", async () => {
    const first = await wsOn("前からの会社", planA);
    const late = await wsOn("後から替える会社", planB);
    const d = await made();
    const id = String(d["id"]);
    await dealtTo(id, [planA]);
    const offed = await t.call(first.admin, "PATCH", `/workspace/skills/${id}`, { off: true });
    expect(offed.status, await offed.clone().text()).toBe(200);
    expect(await tdRows(late.tenantId, id)).toEqual([]);
    await t.f.admin.query("update subscriptions set plan_id = $1 where tenant_id = $2", [planA, late.tenantId]);
    expect((await mySkills(late.admin)).map((s) => s["id"])).not.toContain(id);
    const again = await dealtTo(id, [planA]);
    expect(again.meta).toEqual({ added: 1, removed: 0 });
    expect(await tdRows(first.tenantId, id)).toEqual([{ version_in_use: null, enabled: false }]);
    expect(await tdRows(late.tenantId, id)).toEqual([{ version_in_use: null, enabled: true }]);
    expect((await mySkills(late.admin)).map((s) => s["id"])).toContain(id);
  });

  it("K2021-OPS-012 配る口の入力の形と失敗：plan_ids が無い・並びでない・uuid でない値・運営のプランに無い id・change_reason が無い は 422（details に欄）で何も変わらない／運営の記録を書く所で DB が落ちると 503 E-PAGE-003 で配りの行も plan_ids も前のまま", async () => {
    const w = await wsOn("形を見る会社", planA);
    const d = await made();
    const id = String(d["id"]);
    const reason = `${TAG} 配る`;
    const bad: [Json, string][] = [
      [{ change_reason: reason }, "plan_ids"],
      [{ plan_ids: planA, change_reason: reason }, "plan_ids"],
      [{ plan_ids: ["abc"], change_reason: reason }, "plan_ids"],
      [{ plan_ids: [randomUUID()], change_reason: reason }, "plan_ids"],
      [{ plan_ids: [planA] }, "change_reason"],
    ];
    for (const [body, field] of bad) {
      const r = await deal(dealer, id, body);
      expect(r.status, `${JSON.stringify(body)} ${await r.clone().text()}`).toBe(422);
      expect(fieldsOf(await t.json(r)).some((f) => f === field || f.startsWith(`${field}.`))).toBe(true);
    }
    expect(await tdRows(w.tenantId, id)).toEqual([]);
    const restore = await t.breakWrites("ops_audit_events", `NEW.action = 'skill.deal' and NEW.target_id = '${id}'`);
    try {
      const r = await deal(dealer, id, { plan_ids: [planA], change_reason: reason });
      expect(r.status, await r.clone().text()).toBe(503);
      expect((await t.json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await restore();
    }
    expect(await tdRows(w.tenantId, id)).toEqual([]);
    const row = await t.row<{ plan_ids: string[] | null }>("select plan_ids from distributions where id = $1", [id]);
    expect(row!.plan_ids ?? []).toEqual([]);
  });
});
