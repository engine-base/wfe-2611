// K-2020 会社モデルを読む口・いまの定義をテンプレとして保存する口の試験（本物の DB・偽の画面のログイン。土台 F10/me.harness.ts）。
//   行 ID（K2020-API-001〜013・017〜026）は 11_tickets/K-2020.md の表と 1 対 1。
//   getCompanyModel            GET  /company-model            → 200 { data: { workspace, version, layers, parts, changed, versions, templates } }
//   saveCompanyModelTemplate   POST /company-model/templates  → 200 { data: { id, name, source, is_base, version_no, saved_at } }
//     どちらも管理者だけ（ほかの役は 403 FORBIDDEN）・文が落ちたら 503 E-PAGE-003。読む口は何も書かない。
//   版の記録は表 app.company_model_changes（定義の表に書いた時に trigger が残す）。変更が在った日本時間の日ごとに 1 つの版。
//   土台の会社（h.world()）の人：管理者 2（高本 聖斗・二人目の管理者）・メンバー 1（鈴木 一郎）・止めた人 1。グループは 営業（いちばん上）と 受託開発（子）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "./me.harness.js";

const h = setupMe("company-model.ts");
type Obj = Record<string, unknown>;
type Co = { tenantId: string; eg: string };

const PATH = "/company-model";
const SAVE = "/company-model/templates";
const read = (p: P) => h.call(p, "GET", PATH);
const save = (p: P) => h.call(p, "POST", SAVE);
/** 口の振る舞いを読み、2 つの口の上限を上げる（上限の行だけが下げる） */
async function up(): Promise<MeWorld> {
  await h.ready();
  h.limits["getCompanyModel"] = 10_000;
  h.limits["saveCompanyModelTemplate"] = 10_000;
  return h.world();
}
async function model(p: P): Promise<Obj> {
  const r = await read(p);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as Obj;
}
async function saved(p: P): Promise<Obj> {
  const r = await save(p);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as Obj;
}
const parts = (d: Obj) => d["parts"] as Record<string, Obj>;
const versions = (d: Obj) => d["versions"] as Obj[];
const id = async (sql: string, p: unknown[]): Promise<string> => (await h.one<{ id: string }>(sql, p)).id;
const tenantName = async (tenantId: string) =>
  (await h.one<{ name: string }>("select name from tenants where id = $1", [tenantId])).name;

/** 土台を作る時に trigger が残した記録を消す（版の数をこの試験の行だけで決める） */
const clean = (c: Co) => h.f.admin.query("delete from app.company_model_changes where tenant_id = $1", [c.tenantId]);
interface ChangeOpts {
  target?: string;
  name?: string | null;
  by?: string | null;
  at?: string;
}
/** 変更の記録を 1 行（on＝日本時間の日 YYYY-MM-DD） */
const change = (c: Co, part: string, on: string, o: ChangeOpts = {}) =>
  id(
    `insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on, changed_at, changed_by)
     values ($1, $2, $3, $4, $5::date, coalesce($6::timestamptz, now()), $7) returning id`,
    [c.tenantId, part, o.target ?? randomUUID(), o.name ?? null, on, o.at ?? null, o.by ?? null],
  );
const changeRows = (c: Co) =>
  h.rows<{ part: string; name: string | null; target_id: string }>(
    `select part, name, target_id from app.company_model_changes
     where tenant_id = $1 and changed_on = (now() at time zone 'Asia/Tokyo')::date order by part, name`,
    [c.tenantId],
  );
const templateCount = (tenantId: string) =>
  h.num("select count(*) as n from app.company_model_templates where tenant_id = $1", [tenantId]);
const saveAudits = (tenantId: string) =>
  h.rows<{ target_id: string }>(
    "select target_id from audit_events where tenant_id = $1 and action = 'company_model.template_save'",
    [tenantId],
  );

/** 単位（件） */
const unit = (c: Co, key = "ken") =>
  id("insert into units (tenant_id, scope_id, key, label, symbol) values ($1, $2, $3, '件数', '件') returning id", [
    c.tenantId,
    c.eg,
    key,
  ]);
interface GoalOpts {
  scope?: string;
  parent?: string | null;
  target?: number | null;
  unit?: string | null;
  start?: string | null;
  ended?: boolean;
  deleted?: boolean;
}
const goal = (c: Co, o: GoalOpts = {}) =>
  id(
    `insert into goals (tenant_id, scope_id, parent_id, target_value, unit_id, period_start, ended_at, deleted_at)
     values ($1, $2, $3, $4, $5, $6, case when $7 then now() - interval '1 day' end, case when $8 then now() end) returning id`,
    [
      c.tenantId,
      o.scope ?? c.eg,
      o.parent ?? null,
      o.target ?? null,
      o.unit ?? null,
      o.start ?? null,
      o.ended ?? false,
      o.deleted ?? false,
    ],
  );
/** 目標の版の記録を 1 行（trigger が今日の変更の記録を残す） */
const goalVersion = (c: Co, goalId: string, version: number, name: string | null) =>
  id(
    `insert into goal_versions (tenant_id, goal_id, version, name, changed_at) values ($1, $2, $3, $4, now()) returning id`,
    [c.tenantId, goalId, version, name],
  );
const allocation = (c: Co, goalId: string, member: P) =>
  id(
    `insert into goal_allocations (tenant_id, goal_id, assignee_member_id, allocated_value) values ($1, $2, $3, 1) returning id`,
    [c.tenantId, goalId, member.id],
  );
interface LedgerOpts {
  scope?: string;
  name?: string | null;
  deleted?: boolean;
}
const ledger = (c: Co, o: LedgerOpts = {}) =>
  id(
    `insert into ledger_definitions (tenant_id, scope_id, version, name, deleted_at)
     values ($1, $2, 1, $3, case when $4 then now() end) returning id`,
    [c.tenantId, o.scope ?? c.eg, o.name === undefined ? "案件" : o.name, o.deleted ?? false],
  );
const stage = (c: Co, def: string, key: string, orderNo: number, deleted = false) =>
  id(
    `insert into ledger_stages (tenant_id, definition_id, key, label, order_no, deleted_at)
     values ($1, $2, $3, $3, $4, case when $5 then now() end) returning id`,
    [c.tenantId, def, key, orderNo, deleted],
  );
const record = (c: Co, def: string, stageId: string, deleted = false) =>
  id(
    `insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, seq_no, deleted_at)
     values ($1, $2, $3, $4, (select coalesce(max(seq_no), 0) + 1 from ledger_records where definition_id = $3),
             case when $5 then now() end) returning id`,
    [c.tenantId, c.eg, def, stageId, deleted],
  );
const layer = (c: Co, key: string, label: string, orderNo: number) =>
  id("insert into layers (tenant_id, key, label, order_no) values ($1, $2, $3, $4) returning id", [
    c.tenantId,
    key,
    label,
    orderNo,
  ]);
interface PageOpts {
  scope?: string;
  personal?: boolean;
  state?: "draft" | "published" | "archived";
  form?: "procedure" | "rule" | "summary" | "blank";
  deleted?: boolean;
}
const page = (c: Co, owner: P, title: string, o: PageOpts = {}) =>
  id(
    `insert into knowledge_pages (tenant_id, scope_id, is_personal, title, owner_member_id, state, form, archived_at, deleted_at)
     values ($1, $2, $3, $4, $5, $6, $7, case when $6 = 'archived' then now() end, case when $8 then now() end) returning id`,
    [
      c.tenantId,
      o.scope ?? c.eg,
      o.personal ?? false,
      title,
      owner.id,
      o.state ?? "published",
      o.form ?? "rule",
      o.deleted ?? false,
    ],
  );
interface MemoryOpts {
  scope?: string;
  owner?: P | null;
  source?: string | null;
  deleted?: boolean;
}
const memory = (c: Co, title: string, o: MemoryOpts = {}) =>
  id(
    `insert into memories (tenant_id, scope_id, kind_id, owner_member_id, title, body, source_type_id, deleted_at)
     values ($1, $2, 'preference', $3, $4, $4, $5, case when $6 then now() end) returning id`,
    [c.tenantId, o.scope ?? c.eg, o.owner?.id ?? null, title, o.source ?? null, o.deleted ?? false],
  );
/** その人の自分の AI の行（無ければ 1 行足す） */
const clone = (c: Co, owner: P) =>
  h.f.admin.query(
    `insert into clones (tenant_id, owner_member_id, persona, created_by)
     select $1, $2, null, $2 where not exists (select 1 from clones where owner_member_id = $2 and deleted_at is null)`,
    [c.tenantId, owner.id],
  );
const names = (rows: unknown) => (rows as { name: string }[]).map((x) => x.name);

describe("K-2020 会社モデルを読む（getCompanyModel）", () => {
  it("K2020-API-001 管理者が読む：目標・台帳の形・層・人・決まりのページの今が 1 つの答えで返る", async () => {
    const w = await up();
    const u = await unit(w);
    const top = await goal(w, { target: 10, unit: u, start: "2026-10-01" });
    await goalVersion(w, top, 1, "受注");
    const child = await goal(w, { parent: top, target: 4, unit: u });
    await goalVersion(w, child, 1, "受注（営業）");
    await allocation(w, child, w.member);
    const def = await ledger(w, { name: "案件" });
    const s1 = await stage(w, def, "lead", 1);
    await stage(w, def, "proposal", 2);
    await stage(w, def, "won", 3);
    await record(w, def, s1);
    await record(w, def, s1);
    await layer(w, "k2020-company", "会社", 1);
    await layer(w, "k2020-group", "グループ", 2);
    await h.make(w, "invited", "田中 美咲", { status: "invited" });
    await page(w, w.admin, "外に出るものは承認を通す");
    await page(w, w.admin, "初回は値引きしない", { personal: true });

    const d = await model(w.admin);
    expect(d["workspace"]).toEqual({ name: await tenantName(w.tenantId) });
    const p = parts(d);
    expect(p["goal"]).toEqual({
      count: 2,
      depth: 2,
      unallocated: 0,
      top: [{ id: top, name: "受注", target_value: "10", unit: "件", progress_pct: null }],
    });
    expect(p["ledger"]).toEqual({
      count: 1,
      rows: [
        {
          id: def,
          name: "案件",
          stages: 3,
          records: 2,
          by_stage: [
            { label: "lead", count: 2 },
            { label: "proposal", count: 0 },
            { label: "won", count: 0 },
          ],
        },
      ],
    });
    const org = p["org"]!;
    expect(org["members"]).toBe(3);
    expect(org["invited"]).toBe(1);
    expect(org["admins"]).toEqual(["高本 聖斗", "二人目の管理者"]);
    expect(org["others"]).toEqual([
      { name: "鈴木 一郎", invited: false },
      { name: "田中 美咲", invited: true },
    ]);
    expect(org["others_more"]).toBe(0);
    const rule = p["rule"]!;
    expect([rule["count"], rule["company"], rule["group"], rule["personal"]]).toEqual([2, 1, 0, 1]);
    expect((rule["top"] as Obj[]).map((x) => [x["title"], x["place"]]).sort()).toEqual(
      [
        ["外に出るものは承認を通す", "company"],
        ["初回は値引きしない", "personal"],
      ].sort(),
    );
    const mine = (d["layers"] as Obj[]).filter((x) => x["label"] === "会社" || x["label"] === "グループ");
    expect(mine.map((x) => [x["label"], x["order_no"]])).toEqual([
      ["会社", 1],
      ["グループ", 2],
    ]);
  });

  it("K2020-API-002 何も無い会社：鍵はちょうど 7 つと 5 つ・版は 0・並びは空・数は 0", async () => {
    const w = await up();
    await clean(w);
    const d = await model(w.admin);
    expect(Object.keys(d).sort()).toEqual([
      "changed",
      "layers",
      "parts",
      "templates",
      "version",
      "versions",
      "workspace",
    ]);
    expect(Object.keys(parts(d)).sort()).toEqual(["goal", "ledger", "memory", "org", "rule"]);
    expect(d["version"]).toEqual({ no: 0, changed_on: null });
    expect(d["changed"]).toEqual({});
    expect(d["versions"]).toEqual([]);
    expect(d["templates"]).toEqual([]);
    expect(parts(d)["goal"]).toEqual({ count: 0, depth: 0, unallocated: 0, top: [] });
    expect(parts(d)["ledger"]).toEqual({ count: 0, rows: [] });
    expect(parts(d)["rule"]).toEqual({ count: 0, company: 0, group: 0, personal: 0, top: [] });
    expect(parts(d)["memory"]).toEqual({
      count: 0,
      company: 0,
      group: 0,
      personal: 0,
      ai: 0,
      pending: 0,
      recent: [],
    });
  });

  it("K2020-API-003 版の履歴：変更が在った日ごとに 1 つの版・新しい順・札ごとの数と名前・変えた人", async () => {
    const w = await up();
    await clean(w);
    await change(w, "goal", "2026-12-04", { name: "受注" });
    await change(w, "goal", "2026-12-08", { name: "今期の売上", by: w.admin.id });
    await change(w, "duty", "2026-12-10", { name: "発注ナビの案件を探す", by: w.admin.id });
    await change(w, "memory", "2026-12-10", { by: w.admin2.id });
    await change(w, "memory", "2026-12-10", { by: w.admin.id });

    const d = await model(w.admin);
    const vs = versions(d);
    expect(vs.map((x) => [x["no"], x["date"]])).toEqual([
      [3, "2026-12-10"],
      [2, "2026-12-08"],
      [1, "2026-12-04"],
    ]);
    expect(vs[0]!["changes"]).toEqual([
      { part: "duty", count: 1, names: ["発注ナビの案件を探す"] },
      { part: "memory", count: 2, names: [] },
    ]);
    const by = [
      { id: w.admin2.id, name: "二人目の管理者" },
      { id: w.admin.id, name: "高本 聖斗" },
    ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    expect(vs[0]!["by"]).toEqual(by);
    expect(vs[1]!["changes"]).toEqual([{ part: "goal", count: 1, names: ["今期の売上"] }]);
    expect(vs[1]!["by"]).toEqual([{ id: w.admin.id, name: "高本 聖斗" }]);
    expect(vs[2]!["by"]).toEqual([]);
    expect(d["version"]).toEqual({ no: 3, changed_on: "2026-12-10" });
    expect(d["changed"]).toEqual({
      goal: { no: 2, count: 1 },
      duty: { no: 3, count: 1 },
      memory: { no: 3, count: 2 },
    });
  });

  it("K2020-API-004 並びの揺れ：同じ日の変更は 1 行にまとまり、名前は直した時刻・id の順で決まり、読み直しても同じ", async () => {
    const w = await up();
    await clean(w);
    const [small, large] = [randomUUID(), randomUUID()].sort() as [string, string];
    const same = "2026-12-01T03:00:00Z";
    await change(w, "goal", "2026-12-01", { target: large, name: "後の id", at: same });
    await change(w, "goal", "2026-12-01", { target: small, name: "前の id", at: same });
    await change(w, "goal", "2026-12-01", { name: "いちばん早い", at: "2026-12-01T01:00:00Z" });
    const first = versions(await model(w.admin));
    const second = versions(await model(w.admin));
    expect(second).toEqual(first);
    expect(first.length).toBe(1);
    expect(first[0]!["changes"]).toEqual([{ part: "goal", count: 3, names: ["いちばん早い", "前の id"] }]);
  });

  it("K2020-API-005 消した物・終わった物・公開していない物・社内でない人は数に入らない。履歴には消した目標の記録が残る", async () => {
    const w = await up();
    await clean(w);
    const live = await goal(w);
    await goalVersion(w, live, 1, "生きている目標");
    const gone = await goal(w, { deleted: true });
    await change(w, "goal", "2020-01-01", { target: gone, name: "消した目標" });
    await goal(w, { ended: true });
    const def = await ledger(w, { name: "案件" });
    await ledger(w, { name: "消した台帳", deleted: true });
    const s = await stage(w, def, "lead", 1);
    await stage(w, def, "gone", 2, true);
    await record(w, def, s);
    await record(w, def, s, true);
    await page(w, w.admin, "公開した決まり");
    await page(w, w.admin, "下書きの決まり", { state: "draft" });
    await page(w, w.admin, "しまった決まり", { state: "archived" });
    await page(w, w.admin, "手順のページ", { form: "procedure" });
    await page(w, w.admin, "消した決まり", { deleted: true });
    await memory(w, "消した記憶", { deleted: true });
    await h.make(w, "left", "抜けた人", { status: "left" });
    await h.make(w, "guest", "ゲストの人", { role: "requester" });

    const d = await model(w.admin);
    const p = parts(d);
    expect(p["goal"]!["count"]).toBe(1);
    expect((p["goal"]!["top"] as Obj[]).map((x) => x["id"])).toEqual([live]);
    expect(p["ledger"]).toEqual({
      count: 1,
      rows: [{ id: def, name: "案件", stages: 1, records: 1, by_stage: [{ label: "lead", count: 1 }] }],
    });
    expect(p["rule"]!["count"]).toBe(1);
    expect((p["rule"]!["top"] as Obj[]).map((x) => x["title"])).toEqual(["公開した決まり"]);
    expect(p["memory"]!["count"]).toBe(0);
    // 土台の人：管理者 2・メンバー 1（止めた人・抜けた人・ゲストは数えない）
    expect(p["org"]!["members"]).toBe(3);
    expect(p["org"]!["invited"]).toBe(0);
    expect(names(p["org"]!["others"])).toEqual(["鈴木 一郎"]);
    expect(p["org"]!["admins"]).not.toContain("止めた人");
    // 履歴は後から変えない：消した目標の記録は、記録した時の名前で残る
    const old = versions(d).find((x) => x["date"] === "2020-01-01")!;
    expect(old["no"]).toBe(1);
    expect(old["changes"]).toEqual([{ part: "goal", count: 1, names: ["消した目標"] }]);
  });

  it("K2020-API-006 並びの上限：目標 3・人 5・自分の AI 5・版の履歴 100・名前 2（数は全部の数）", async () => {
    const w = await up();
    await clean(w);
    const tops: string[] = [];
    for (const start of ["2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"])
      tops.push(await goal(w, { start }));
    await clone(w, w.member);
    for (let i = 1; i <= 5; i += 1) await clone(w, await h.make(w, `m${i}`, `足した人 ${i}`));
    await clean(w);
    await h.f.admin.query(
      `insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on)
       select $1, 'goal', gen_random_uuid(), '版 ' || n, date '2020-01-01' + n from generate_series(1, 100) n`,
      [w.tenantId],
    );
    for (const name of ["一", "二", "三"]) await change(w, "ledger", "2021-06-01", { name });

    const d = await model(w.admin);
    const g = parts(d)["goal"]!;
    expect(g["count"]).toBe(4);
    expect((g["top"] as Obj[]).map((x) => x["id"])).toEqual(tops.slice(0, 3));
    const org = parts(d)["org"]!;
    expect((org["others"] as Obj[]).length).toBe(5);
    expect(org["others_more"]).toBe(1);
    const owners = await h.num(
      `select count(*) as n from clones c
       join tenant_memberships tm on tm.member_id = c.owner_member_id and tm.status = 'active' and tm.role <> 'requester'
       where c.tenant_id = $1 and c.deleted_at is null`,
      [w.tenantId],
    );
    expect(owners).toBeGreaterThanOrEqual(6);
    expect((org["ais"] as string[]).length).toBe(5);
    expect(org["ais_more"]).toBe(owners - 5);
    const vs = versions(d);
    expect(vs.length).toBe(100);
    expect(vs[0]!["no"]).toBe(101);
    expect(vs[99]!["no"]).toBe(2);
    expect((d["version"] as Obj)["no"]).toBe(101);
    const top = vs[0]!["changes"] as Obj[];
    expect(top.length).toBe(1);
    expect(top[0]!["count"]).toBe(3);
    expect((top[0]!["names"] as string[]).length).toBe(2);
  });

  it("K2020-API-007 守り：別の会社の目標・台帳の形・人・決まり・記憶・変更の記録・テンプレは、数にも並びにも混ざらない", async () => {
    const w = await up();
    await clean(w);
    const o = w.other;
    const og = await goal(o);
    await goalVersion(o, og, 1, "別の会社の目標");
    const od = await ledger(o, { name: "別の会社の台帳" });
    const op = await page(o, w.outsider, "別の会社の決まり");
    await memory(o, "別の会社の記憶");
    const oc = await change(o, "duty", "2026-12-01", { name: "別の会社のくり返し" });
    const ot = await saved(w.outsider);
    const mine = await goal(w);
    await change(w, "goal", "2026-12-02", { target: mine, name: "自分の会社の目標" });

    const r = await read(w.admin);
    expect(r.status).toBe(200);
    const text = await r.clone().text();
    for (const x of [
      og,
      od,
      op,
      oc,
      String(ot["id"]),
      "別の会社の目標",
      "別の会社の台帳",
      "別の会社の決まり",
      "別の会社の記憶",
      "別の会社のくり返し",
      "別の会社の管理者",
    ])
      expect(text).not.toContain(x);
    const d = (await h.json(r)).data as Obj;
    expect(parts(d)["goal"]!["count"]).toBe(1);
    expect(parts(d)["ledger"]!["count"]).toBe(0);
    expect(parts(d)["rule"]!["count"]).toBe(0);
    expect(parts(d)["memory"]!["count"]).toBe(0);
    expect((d["version"] as Obj)["no"]).toBe(1);
    expect(d["templates"]).toEqual([]);

    const theirs = await model(w.outsider);
    expect(parts(theirs)["goal"]!["count"]).toBe(1);
    expect(parts(theirs)["ledger"]!["count"]).toBe(1);
    expect(parts(theirs)["org"]!["admins"]).toEqual(["別の会社の管理者"]);
    expect((theirs["templates"] as Obj[]).map((x) => x["id"])).toEqual([ot["id"]]);
    expect(JSON.stringify(theirs)).not.toContain("自分の会社の目標");
  });

  it("K2020-API-008 管理者の席がいちばん上のグループ：子のグループの目標と台帳の形も数える", async () => {
    const w = await up();
    await goal(w, { scope: w.jd });
    const def = await ledger(w, { scope: w.jd, name: "請求" });
    const p = parts(await model(w.admin));
    expect(p["goal"]!["count"]).toBe(1);
    expect(p["ledger"]!["count"]).toBe(1);
    expect((p["ledger"]!["rows"] as Obj[]).map((x) => x["id"])).toEqual([def]);
  });

  it("K2020-API-017 管理者の席が子のグループ：根のグループの目標・台帳の形・人も数える（会社の全部）", async () => {
    const w = await up();
    await goal(w, { scope: w.eg });
    const def = await ledger(w, { scope: w.eg, name: "案件" });
    const seated = await h.make(w, "seated", "席が子の管理者", { role: "admin", scope: w.jd });
    const fromRoot = parts(await model(w.admin));
    const fromChild = parts(await model(seated));
    expect(fromChild["goal"]!["count"]).toBe(1);
    expect((fromChild["ledger"]!["rows"] as Obj[]).map((x) => x["id"])).toEqual([def]);
    expect(fromChild["org"]!["members"]).toBe(fromRoot["org"]!["members"]);
    expect(fromChild["org"]!["admins"]).toEqual(fromRoot["org"]!["admins"]);
    expect(fromChild).toEqual(fromRoot);
  });

  it("K2020-API-009 管理者でない人は 403 FORBIDDEN（会社の名前も数も返さない）・ログインなしは 401", async () => {
    const w = await up();
    await goal(w);
    const mgr = await h.make(w, "mgr", "佐藤 花子", { role: "manager", groupRole: "manager" });
    const viewer = await h.make(w, "viewer", "山口 見る", { role: "viewer", groupRole: "viewer" });
    const name = await tenantName(w.tenantId);
    for (const p of [w.member, mgr, viewer]) {
      const r = await read(p);
      expect(r.status).toBe(403);
      const j = await h.json(r);
      expect(j.error).toBe("forbidden");
      expect(j.code).toBe("FORBIDDEN");
      expect(j.data).toBeUndefined();
      expect(await r.clone().text()).not.toContain(name);
    }
    const anon = await h.call(w.admin, "GET", PATH, { headers: { authorization: "" } });
    expect(anon.status).toBe(401);
  });

  it("K2020-API-010 役割を変えた直後：管理者をメンバーに下げると読むのも保存するのも 403・メンバーを管理者に上げると入り直さず 200", async () => {
    const w = await up();
    expect((await read(w.admin2)).status).toBe(200);
    await h.f.admin.query("update tenant_memberships set role = 'member' where member_id = $1", [w.admin2.id]);
    expect((await read(w.admin2)).status).toBe(403);
    expect((await save(w.admin2)).status).toBe(403);
    expect(await templateCount(w.tenantId)).toBe(0);
    expect((await read(w.member)).status).toBe(403);
    await h.f.admin.query("update tenant_memberships set role = 'admin' where member_id = $1", [w.member.id]);
    expect((await read(w.member)).status).toBe(200);
  });

  it("K2020-API-011 失敗：読む文の接続が落ちたら 503・E-PAGE-003（数を返さない）。直った後は 200", async () => {
    const w = await up();
    await goal(w);
    await h.breakPool(["getCompanyModel"], async () => {
      const r = await read(w.admin);
      expect(r.status).toBe(503);
      const j = await h.json(r);
      expect(j.code).toBe("E-PAGE-003");
      expect(j.data).toBeUndefined();
    });
    expect((await read(w.admin)).status).toBe(200);
  });

  it("K2020-API-012 上限：1 分あたりの上限を超えた 3 回目は 429・retry_after_sec が付く", async () => {
    const w = await up();
    const me = await h.make(w, "counter", "数える管理者", { role: "admin" });
    h.limits["getCompanyModel"] = 2;
    try {
      expect((await read(me)).status).toBe(200);
      expect((await read(me)).status).toBe(200);
      const r = await read(me);
      expect(r.status).toBe(429);
      const after = (await h.json(r))["retry_after_sec"];
      expect(Number.isInteger(after)).toBe(true);
      expect(after as number).toBeGreaterThanOrEqual(1);
    } finally {
      h.limits["getCompanyModel"] = 10_000;
    }
  });

  it("K2020-API-013 読むだけ：読む前と後で、証跡・変更の記録・テンプレの行の数と、目標・台帳の形の updated_at が変わらない", async () => {
    const w = await up();
    const g = await goal(w);
    await goalVersion(w, g, 1, "受注");
    const def = await ledger(w);
    const snap = async () => ({
      audits: await h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]),
      changes: await h.num("select count(*) as n from app.company_model_changes where tenant_id = $1", [w.tenantId]),
      templates: await templateCount(w.tenantId),
      stamps: await h.rows(
        `select 'goal' as t, updated_at from goals where id = $1
         union all select 'ledger', updated_at from ledger_definitions where id = $2 order by 1`,
        [g, def],
      ),
    });
    const before = await snap();
    await model(w.admin);
    await model(w.admin);
    expect(await snap()).toEqual(before);
  });

  it("K2020-API-018 版の番号：同じ日に同じ物を何回直しても 1 行・日が替わると 1 つ増え、前の版の番号は変わらない", async () => {
    const w = await up();
    await clean(w);
    await change(w, "goal", "2020-01-01", { name: "受注" });
    await change(w, "goal", "2020-01-02", { name: "売上" });
    const def = await ledger(w, { name: "案件" });
    await h.f.admin.query("update ledger_definitions set version = 2 where id = $1", [def]);
    await h.f.admin.query("update ledger_definitions set version = 3 where id = $1", [def]);

    const d1 = await model(w.admin);
    const v1 = versions(d1);
    expect((d1["version"] as Obj)["no"]).toBe(3);
    expect(v1.map((x) => x["no"])).toEqual([3, 2, 1]);
    expect(v1[0]!["changes"]).toEqual([{ part: "ledger", count: 1, names: ["案件"] }]);
    expect(v1.slice(1).map((x) => [x["no"], x["date"]])).toEqual([
      [2, "2020-01-02"],
      [1, "2020-01-01"],
    ]);

    await change(w, "rule", "2999-01-01", { name: "明日の決まり" });
    const d2 = await model(w.admin);
    const v2 = versions(d2);
    expect((d2["version"] as Obj)["no"]).toBe(4);
    expect(v2.map((x) => x["no"])).toEqual([4, 3, 2, 1]);
    expect(v2.slice(1)).toEqual(v1);
  });

  it("K2020-API-019 定義の表に書くと、今日の変更の記録が札ごとに 1 行残る（下書き・自分の置き場・スキルでない配りは残さない）", async () => {
    const w = await up();
    await clean(w);
    const g = await goal(w);
    await goalVersion(w, g, 1, "受注");
    const def = await ledger(w, { name: "案件" });
    await h.f.admin.query("update ledger_definitions set version = 2 where id = $1", [def]);
    const ly = await layer(w, "k2020-mark", "部", 9);
    const draft = await page(w, w.admin, "あとで公開する決まり", { state: "draft" });
    await page(w, w.admin, "下書きのままの決まり", { state: "draft" });
    await h.f.admin.query("update knowledge_pages set state = 'published' where id = $1", [draft]);
    await page(w, w.admin, "自分の置き場の決まり", { personal: true });
    const mem = await memory(w, "京蟻は税込を先に", { owner: w.admin });
    const dist = async (kind: string, key: string, name: string) => {
      const d = await id(
        "insert into distributions (kind_id, key, name, current_version) values ($1, $2, $3, 1) returning id",
        [kind, key, name],
      );
      const td = await id(
        "insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled) values ($1, $2, 1, true) returning id",
        [w.tenantId, d],
      );
      return { d, td };
    };
    const skill = await dist("skill", `k2020-skill-${randomUUID()}`, "メールを送る");
    const other = await dist("kind", `k2020-kind-${randomUUID()}`, "種別のひな形");
    await clean(w);
    await h.f.admin.query("update tenant_distributions set enabled = false where id = any($1::uuid[])", [
      [skill.td, other.td],
    ]);
    // 上の clean の前に書いた分をもう一度（同じ日・同じ物は 1 行に重なる）
    await goalVersion(w, g, 2, "受注（改訂）");
    await h.f.admin.query("update ledger_definitions set version = 3 where id = $1", [def]);
    await h.f.admin.query("update layers set label = '本部' where id = $1", [ly]);
    await h.f.admin.query("update knowledge_pages set title = '公開した決まり', current_version = 1 where id = $1", [
      draft,
    ]);
    await h.f.admin.query("update knowledge_pages set title = '下書きの直し' where title = '下書きのままの決まり'");
    await h.f.admin.query("update knowledge_pages set title = '自分の置き場の直し' where title = '自分の置き場の決まり'");
    const mem2 = await memory(w, "請求書は内訳の行を付ける", { owner: w.admin });

    expect(await changeRows(w)).toEqual(
      [
        { part: "goal", name: "受注（改訂）", target_id: g },
        { part: "ledger", name: "案件", target_id: def },
        { part: "memory", name: null, target_id: mem2 },
        { part: "org", name: "本部", target_id: ly },
        { part: "rule", name: "公開した決まり", target_id: draft },
        { part: "staff", name: "メールを送る", target_id: skill.d },
      ].sort((a, b) => (a.part < b.part ? -1 : a.part > b.part ? 1 : 0)),
    );
    expect(mem).not.toBe(mem2);
    const trg = await h.num(
      `select count(*) as n from pg_trigger t
       where t.tgname = 'company_model_repeat_mark' and t.tgrelid = to_regclass('app.ticket_repeat_rules') and not t.tgisinternal`,
      [],
    );
    expect(trg).toBe(1);
  });

  it("K2020-API-020 守り：記憶は分けて数え、ほかの人の記憶の題と、ほかの人の自分の置き場の決まりは出さない", async () => {
    const w = await up();
    await memory(w, "会社の記憶");
    await memory(w, "グループの記憶", { scope: w.jd });
    await memory(w, "管理者の覚え書き", { owner: w.admin });
    await memory(w, "鈴木の覚え書き", { owner: w.member });
    await memory(w, "鈴木の AI が覚えた事", { owner: w.member, source: "conversation" });
    const waiting = await memory(w, "確認待ちの元", { deleted: true });
    await h.f.admin.query("insert into memory_proposals (tenant_id, scope_id, memory_id) values ($1, $2, $3)", [
      w.tenantId,
      w.eg,
      waiting,
    ]);
    await page(w, w.member, "鈴木の自分の決まり", { personal: true });

    const r = await read(w.admin);
    expect(r.status).toBe(200);
    const text = await r.clone().text();
    for (const x of ["鈴木の覚え書き", "鈴木の AI が覚えた事", "鈴木の自分の決まり"]) expect(text).not.toContain(x);
    const p = parts((await h.json(r)).data as Obj);
    const m = p["memory"]!;
    expect([m["company"], m["group"], m["personal"], m["ai"], m["pending"], m["count"]]).toEqual([1, 1, 2, 1, 1, 6]);
    expect((m["recent"] as string[]).length).toBe(2);
    for (const t of m["recent"] as string[]) expect(["会社の記憶", "グループの記憶", "管理者の覚え書き"]).toContain(t);
    expect(p["rule"]!["count"]).toBe(0);
    expect(p["rule"]!["personal"]).toBe(0);
  });
});

describe("K-2020 いまの定義をテンプレとして保存する（saveCompanyModelTemplate）", () => {
  it("K2020-API-021 管理者が保存する：今の版の写しが 1 行残り、読む口のテンプレに出る・証跡 1 行", async () => {
    const w = await up();
    await clean(w);
    await change(w, "goal", "2026-12-04", { name: "受注" });
    await change(w, "ledger", "2026-12-08", { name: "案件" });
    const t = await saved(w.admin);
    expect(Object.keys(t).sort()).toEqual(["id", "is_base", "name", "saved_at", "source", "version_no"]);
    expect(t["name"]).toBe(`${await tenantName(w.tenantId)} の定義（第 2 版）`);
    expect([t["source"], t["is_base"], t["version_no"]]).toEqual(["company", false, 2]);
    expect(new Date(String(t["saved_at"])).toISOString()).toBe(t["saved_at"]);
    expect((await model(w.admin))["templates"]).toEqual([t]);
    const row = await h.one<{ no: number; by: string }>(
      "select (snapshot->>'version_no')::int as no, created_by as by from app.company_model_templates where id = $1",
      [t["id"]],
    );
    expect(row).toEqual({ no: 2, by: w.admin.id });
    expect(await saveAudits(w.tenantId)).toEqual([{ target_id: String(t["id"]) }]);
  });

  it("K2020-API-022 2 回押し・同時：同じ版の保存は 1 行だけ（同じ id・証跡 1 行）", async () => {
    const w = await up();
    await clean(w);
    await change(w, "goal", "2026-12-04", { name: "受注" });
    const [a, b] = await Promise.all([saved(w.admin), saved(w.admin2)]);
    const c = await saved(w.admin);
    expect(b["id"]).toBe(a["id"]);
    expect(c).toEqual(a);
    expect(await templateCount(w.tenantId)).toBe(1);
    expect((await saveAudits(w.tenantId)).length).toBe(1);
  });

  it("K2020-API-023 版が進んだ後の保存は新しい行（新しい方が先）。版が 0 の会社でも保存できる", async () => {
    const w = await up();
    await clean(w);
    await change(w, "goal", "2026-12-04", { name: "受注" });
    const first = await saved(w.admin);
    await change(w, "goal", "2999-01-01", { name: "明日の目標" });
    const second = await saved(w.admin);
    expect(second["id"]).not.toBe(first["id"]);
    expect([first["version_no"], second["version_no"]]).toEqual([1, 2]);
    expect(((await model(w.admin))["templates"] as Obj[]).map((x) => x["id"])).toEqual([second["id"], first["id"]]);

    await clean(w.other);
    const zero = await saved(w.outsider);
    expect(zero["version_no"]).toBe(0);
    expect(zero["name"]).toBe(`${await tenantName(w.other.tenantId)} の定義`);
  });

  it("K2020-API-024 管理者でない人は 403・ログインなしは 401。行も証跡も増えない", async () => {
    const w = await up();
    const mgr = await h.make(w, "mgr", "佐藤 花子", { role: "manager", groupRole: "manager" });
    const viewer = await h.make(w, "viewer", "山口 見る", { role: "viewer", groupRole: "viewer" });
    for (const p of [w.member, mgr, viewer]) {
      const r = await save(p);
      expect(r.status).toBe(403);
      const j = await h.json(r);
      expect(j.code).toBe("FORBIDDEN");
      expect(j.data).toBeUndefined();
    }
    const anon = await h.call(w.admin, "POST", SAVE, { headers: { authorization: "" } });
    expect(anon.status).toBe(401);
    expect(await templateCount(w.tenantId)).toBe(0);
    expect(await saveAudits(w.tenantId)).toEqual([]);
  });

  it("K2020-API-025 守り：別の会社のテンプレは読めず、自分の保存は別の会社に行を足さない", async () => {
    const w = await up();
    const theirs = await saved(w.outsider);
    const r = await read(w.admin);
    expect(await r.clone().text()).not.toContain(String(theirs["id"]));
    expect(((await h.json(r)).data as Obj)["templates"]).toEqual([]);
    const mine = await saved(w.admin);
    expect(mine["id"]).not.toBe(theirs["id"]);
    expect(await templateCount(w.tenantId)).toBe(1);
    expect(await templateCount(w.other.tenantId)).toBe(1);
    expect(((await model(w.outsider))["templates"] as Obj[]).map((x) => x["id"])).toEqual([theirs["id"]]);
  });

  it("K2020-API-026 失敗：保存する文の接続が落ちたら 503 で行も証跡も残らない。上限を超えた 3 回目は 429", async () => {
    const w = await up();
    await h.breakPool(["saveCompanyModelTemplate"], async () => {
      const r = await save(w.admin);
      expect(r.status).toBe(503);
      const j = await h.json(r);
      expect(j.code).toBe("E-PAGE-003");
      expect(j.data).toBeUndefined();
    });
    expect(await templateCount(w.tenantId)).toBe(0);
    expect(await saveAudits(w.tenantId)).toEqual([]);
    expect((await save(w.admin)).status).toBe(200);

    const me = await h.make(w, "counter", "数える管理者", { role: "admin" });
    h.limits["saveCompanyModelTemplate"] = 2;
    try {
      expect((await save(me)).status).toBe(200);
      expect((await save(me)).status).toBe(200);
      const r = await save(me);
      expect(r.status).toBe(429);
      const after = (await h.json(r))["retry_after_sec"];
      expect(Number.isInteger(after)).toBe(true);
      expect(after as number).toBeGreaterThanOrEqual(1);
    } finally {
      h.limits["saveCompanyModelTemplate"] = 10_000;
    }
  });
});
