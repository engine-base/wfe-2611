// K-2020 会社モデルを読む口の試験（本物の DB・偽の画面のログイン。土台 F10/me.harness.ts）。
//   行 ID（K2020-API-001〜013）は 11_tickets/K-2020.md の表と 1 対 1。
//   getCompanyModel  GET /company-model → 200 { data: { workspace, version, layers, parts: { goal, ledger, org, rule }, versions, templates } }
//     管理者だけ（ほかの役は 403 FORBIDDEN）・読むだけ（何も書かない）・読む文が落ちたら 503 E-PAGE-003
//   土台の会社（h.world()）の人：管理者 2（高本 聖斗・二人目の管理者）・メンバー 1（鈴木 一郎）・止めた人 1。グループは 営業（いちばん上）と 受託開発（子）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "./me.harness.js";

const h = setupMe("company-model.ts");
type Obj = Record<string, unknown>;
type Co = { tenantId: string; eg: string };

const read = (p: P) => h.call(p, "GET", "/company-model");
/** 口の振る舞いを読み、この口の上限を上げる（上限の行だけが下げる） */
async function up(): Promise<MeWorld> {
  await h.ready();
  h.limits["getCompanyModel"] = 10_000;
  return h.world();
}
async function model(p: P): Promise<Obj> {
  const r = await read(p);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as Obj;
}
const parts = (d: Obj) => d["parts"] as Record<string, Obj>;
const id = async (sql: string, p: unknown[]): Promise<string> => (await h.one<{ id: string }>(sql, p)).id;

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
/** 目標の版の記録を 1 行（minAgo 分前に直した） */
const goalVersion = (
  c: Co,
  goalId: string,
  version: number,
  name: string | null,
  o: { minAgo?: number; at?: string; by?: string | null } = {},
) =>
  id(
    `insert into goal_versions (tenant_id, goal_id, version, name, changed_at, changed_by)
     values ($1, $2, $3, $4, coalesce($5::timestamptz, now() - make_interval(mins => $6)), $7) returning id`,
    [c.tenantId, goalId, version, name, o.at ?? null, o.minAgo ?? 10, o.by ?? null],
  );
interface LedgerOpts {
  scope?: string;
  name?: string | null;
  version?: number;
  minAgo?: number;
  by?: string | null;
  deleted?: boolean;
}
const ledger = (c: Co, o: LedgerOpts = {}) =>
  id(
    `insert into ledger_definitions (tenant_id, scope_id, version, name, updated_at, updated_by, deleted_at)
     values ($1, $2, $3, $4, now() - make_interval(mins => $5), $6, case when $7 then now() end) returning id`,
    [
      c.tenantId,
      o.scope ?? c.eg,
      o.version ?? 1,
      o.name === undefined ? "案件" : o.name,
      o.minAgo ?? 5,
      o.by ?? null,
      o.deleted ?? false,
    ],
  );
const stage = (c: Co, def: string, key: string, deleted = false) =>
  id(
    `insert into ledger_stages (tenant_id, definition_id, key, label, order_no, deleted_at)
     values ($1, $2, $3, $3, 1, case when $4 then now() end) returning id`,
    [c.tenantId, def, key, deleted],
  );
const record = (c: Co, def: string, stageId: string, deleted = false) =>
  id(
    `insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, deleted_at)
     values ($1, $2, $3, $4, case when $5 then now() end) returning id`,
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
const names = (rows: unknown) => (rows as { name: string }[]).map((x) => x.name);

describe("K-2020 会社モデルを読む（getCompanyModel）", () => {
  it("K2020-API-001 管理者が読む：目標・台帳の形・層・人・決まりのページの今が 1 つの答えで返る", async () => {
    const w = await up();
    const u = await unit(w);
    const top = await goal(w, { target: 10, unit: u, start: "2026-10-01" });
    await goalVersion(w, top, 1, "受注");
    const child = await goal(w, { parent: top, target: 4, unit: u });
    await goalVersion(w, child, 1, "受注（営業）");
    const def = await ledger(w, { name: "案件" });
    const s1 = await stage(w, def, "lead");
    await stage(w, def, "proposal");
    await stage(w, def, "won");
    await record(w, def, s1);
    await record(w, def, s1);
    await layer(w, "k2020-company", "会社", 1);
    await layer(w, "k2020-group", "グループ", 2);
    await h.make(w, "invited", "田中 美咲", { status: "invited" });
    await page(w, w.admin, "外に出るものは承認を通す");
    await page(w, w.admin, "初回は値引きしない", { personal: true });

    const d = await model(w.admin);
    const name = (await h.one<{ name: string }>("select name from tenants where id = $1", [w.tenantId])).name;
    expect(d["workspace"]).toEqual({ name });
    const p = parts(d);
    expect(p["goal"]).toEqual({
      count: 2,
      top_count: 1,
      top: [{ id: top, name: "受注", target_value: "10", unit: "件" }],
    });
    expect(p["ledger"]).toEqual({ count: 1, rows: [{ id: def, name: "案件", stages: 3, records: 2 }] });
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
    const mine = (d["layers"] as Obj[]).filter((x) => String(x["label"]) === "会社" || x["label"] === "グループ");
    expect(mine.map((x) => [x["label"], x["order_no"]])).toEqual([
      ["会社", 1],
      ["グループ", 2],
    ]);
  });

  it("K2020-API-002 何も無い会社：鍵はちょうど 6 つと 4 つ・版は 0・並びは空・テンプレはいつも空", async () => {
    const w = await up();
    const d = await model(w.admin);
    expect(Object.keys(d).sort()).toEqual(["layers", "parts", "templates", "version", "versions", "workspace"]);
    expect(Object.keys(parts(d)).sort()).toEqual(["goal", "ledger", "org", "rule"]);
    expect(d["version"]).toEqual({ no: 0, changed_at: null });
    expect(d["versions"]).toEqual([]);
    expect(d["templates"]).toEqual([]);
    expect(parts(d)["goal"]).toEqual({ count: 0, top_count: 0, top: [] });
    expect(parts(d)["ledger"]).toEqual({ count: 0, rows: [] });
    expect(parts(d)["rule"]).toEqual({ count: 0, company: 0, group: 0, personal: 0, top: [] });
    // 目標と台帳の形を足しても、テンプレは空のまま（置く表がまだ無い・作った行を返さない）
    await ledger(w);
    expect((await model(w.admin))["templates"]).toEqual([]);
  });

  it("K2020-API-003 版の履歴：目標の版の記録と台帳の形の今の版を新しい順に並べ、古い順に 1 から番号を振る", async () => {
    const w = await up();
    const g = await goal(w);
    const v1 = await goalVersion(w, g, 1, "受注", { minAgo: 60, by: w.admin.id });
    const v2 = await goalVersion(w, g, 2, "受注（改訂）", { minAgo: 30, by: null });
    const def = await ledger(w, { name: "案件", version: 4, minAgo: 5, by: w.admin2.id });
    const d = await model(w.admin);
    const vs = d["versions"] as Obj[];
    expect(vs.map((x) => x["id"])).toEqual([def, v2, v1]);
    expect(vs.map((x) => x["no"])).toEqual([3, 2, 1]);
    expect(vs.map((x) => [x["part"], x["name"], x["part_version"]])).toEqual([
      ["ledger", "案件", 4],
      ["goal", "受注（改訂）", 2],
      ["goal", "受注", 1],
    ]);
    expect(vs[0]!["changed_by"]).toEqual({ id: w.admin2.id, name: "二人目の管理者" });
    expect(vs[1]!["changed_by"]).toBeNull();
    expect(vs[2]!["changed_by"]).toEqual({ id: w.admin.id, name: "高本 聖斗" });
    for (const x of vs) expect(new Date(String(x["changed_at"])).toISOString()).toBe(x["changed_at"]);
    expect(d["version"]).toEqual({ no: 3, changed_at: vs[0]!["changed_at"] });
  });

  it("K2020-API-004 並びの揺れ：時刻が同じ版の記録は id の順で番号が決まり、読み直しても同じ並び", async () => {
    const w = await up();
    const g1 = await goal(w);
    const g2 = await goal(w);
    const at = "2026-12-01T03:00:00Z";
    const a = await goalVersion(w, g1, 1, "受注", { at });
    const b = await goalVersion(w, g2, 1, "売上", { at });
    const first = (await model(w.admin))["versions"] as Obj[];
    const second = (await model(w.admin))["versions"] as Obj[];
    expect(first.map((x) => x["id"])).toEqual(second.map((x) => x["id"]));
    const [small, large] = [a, b].sort();
    expect(first.find((x) => x["id"] === small)!["no"]).toBe(1);
    expect(first.find((x) => x["id"] === large)!["no"]).toBe(2);
    expect(first.map((x) => x["id"])).toEqual([large, small]);
  });

  it("K2020-API-005 消した物・終わった物・公開していない物・社内でない人は、数にも並びにも入らない", async () => {
    const w = await up();
    const live = await goal(w);
    await goalVersion(w, live, 1, "生きている目標");
    await goal(w, { deleted: true });
    await goal(w, { ended: true });
    const def = await ledger(w, { name: "案件" });
    await ledger(w, { name: "消した台帳", deleted: true });
    const s = await stage(w, def, "lead");
    await stage(w, def, "gone", true);
    await record(w, def, s);
    await record(w, def, s, true);
    await page(w, w.admin, "公開した決まり");
    await page(w, w.admin, "下書きの決まり", { state: "draft" });
    await page(w, w.admin, "しまった決まり", { state: "archived" });
    await page(w, w.admin, "手順のページ", { form: "procedure" });
    await page(w, w.admin, "消した決まり", { deleted: true });
    await h.make(w, "left", "抜けた人", { status: "left" });
    await h.make(w, "guest", "ゲストの人", { role: "requester" });

    const p = parts(await model(w.admin));
    expect(p["goal"]!["count"]).toBe(1);
    expect(p["goal"]!["top_count"]).toBe(1);
    expect(p["ledger"]).toEqual({ count: 1, rows: [{ id: def, name: "案件", stages: 1, records: 1 }] });
    expect(p["rule"]!["count"]).toBe(1);
    expect((p["rule"]!["top"] as Obj[]).map((x) => x["title"])).toEqual(["公開した決まり"]);
    // 土台の人：管理者 2・メンバー 1（止めた人・抜けた人・ゲストは数えない）
    expect(p["org"]!["members"]).toBe(3);
    expect(p["org"]!["invited"]).toBe(0);
    expect(names(p["org"]!["others"])).toEqual(["鈴木 一郎"]);
    expect(p["org"]!["admins"]).not.toContain("止めた人");
  });

  it("K2020-API-006 並びの上限：いちばん上の目標は 3 件まで・管理者でない人は 5 人まで・版の履歴は 100 行まで（数は全部の数）", async () => {
    const w = await up();
    const tops: string[] = [];
    for (const start of ["2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"])
      tops.push(await goal(w, { start }));
    for (let i = 1; i <= 5; i += 1) await h.make(w, `m${i}`, `足した人 ${i}`);
    await h.one(
      `insert into goal_versions (tenant_id, goal_id, version, name, changed_at)
       select $1, $2, n, '版 ' || n, now() - make_interval(mins => 200 - n) from generate_series(1, 101) n returning id`,
      [w.tenantId, tops[0]],
    );
    const d = await model(w.admin);
    const g = parts(d)["goal"]!;
    expect(g["top_count"]).toBe(4);
    expect((g["top"] as Obj[]).map((x) => x["id"])).toEqual(tops.slice(0, 3));
    const org = parts(d)["org"]!;
    expect((org["others"] as Obj[]).length).toBe(5);
    expect(org["others_more"]).toBe(1);
    const vs = d["versions"] as Obj[];
    expect(vs.length).toBe(100);
    expect(vs[0]!["no"]).toBe(101);
    expect(vs[99]!["no"]).toBe(2);
    expect((d["version"] as Obj)["no"]).toBe(101);
  });

  it("K2020-API-007 守り：別の会社の目標・台帳の形・人・決まりのページ・版の記録は、数にも並びにも混ざらない", async () => {
    const w = await up();
    const o = w.other;
    const og = await goal(o);
    const ov = await goalVersion(o, og, 1, "別の会社の目標");
    const od = await ledger(o, { name: "別の会社の台帳" });
    const op = await page(o, w.outsider, "別の会社の決まり");
    const mine = await goal(w);
    await goalVersion(w, mine, 1, "自分の会社の目標");

    const r = await read(w.admin);
    expect(r.status).toBe(200);
    const text = await r.clone().text();
    for (const x of [og, ov, od, op, "別の会社の目標", "別の会社の台帳", "別の会社の決まり", "別の会社の管理者"])
      expect(text).not.toContain(x);
    const d = (await h.json(r)).data as Obj;
    expect(parts(d)["goal"]!["count"]).toBe(1);
    expect(parts(d)["ledger"]!["count"]).toBe(0);
    expect(parts(d)["rule"]!["count"]).toBe(0);
    expect((d["version"] as Obj)["no"]).toBe(1);

    const theirs = await model(w.outsider);
    expect(parts(theirs)["goal"]!["count"]).toBe(1);
    expect(parts(theirs)["ledger"]).toEqual({ count: 1, rows: [{ id: od, name: "別の会社の台帳", stages: 0, records: 0 }] });
    expect(parts(theirs)["org"]!["admins"]).toEqual(["別の会社の管理者"]);
    expect(JSON.stringify(theirs)).not.toContain("自分の会社の目標");
  });

  it("K2020-API-008 見える範囲：管理者の席がいちばん上のグループなら、子のグループの目標と台帳の形も数える", async () => {
    const w = await up();
    await goal(w, { scope: w.jd });
    const def = await ledger(w, { scope: w.jd, name: "請求" });
    const p = parts(await model(w.admin));
    expect(p["goal"]!["count"]).toBe(1);
    expect(p["ledger"]!["count"]).toBe(1);
    expect((p["ledger"]!["rows"] as Obj[]).map((x) => x["id"])).toEqual([def]);
  });

  it("K2020-API-009 管理者でない人は 403 FORBIDDEN（会社の名前も数も返さない）・ログインなしは 401", async () => {
    const w = await up();
    await goal(w);
    const mgr = await h.make(w, "mgr", "佐藤 花子", { role: "manager", groupRole: "manager" });
    const viewer = await h.make(w, "viewer", "山口 見る", { role: "viewer", groupRole: "viewer" });
    const name = (await h.one<{ name: string }>("select name from tenants where id = $1", [w.tenantId])).name;
    for (const p of [w.member, mgr, viewer]) {
      const r = await read(p);
      expect(r.status).toBe(403);
      const j = await h.json(r);
      expect(j.error).toBe("forbidden");
      expect(j.code).toBe("FORBIDDEN");
      expect(j.data).toBeUndefined();
      expect(await r.clone().text()).not.toContain(name);
    }
    const anon = await h.call(w.admin, "GET", "/company-model", { headers: { authorization: "" } });
    expect(anon.status).toBe(401);
  });

  it("K2020-API-010 役割を変えた直後：管理者をメンバーに下げると 403・メンバーを管理者に上げると入り直さず 200", async () => {
    const w = await up();
    expect((await read(w.admin2)).status).toBe(200);
    await h.f.admin.query("update tenant_memberships set role = 'member' where member_id = $1", [w.admin2.id]);
    expect((await read(w.admin2)).status).toBe(403);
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

  it("K2020-API-013 読むだけ：読む前と後で、証跡の行の数と、目標・台帳の形・版の記録の updated_at が変わらない", async () => {
    const w = await up();
    const g = await goal(w);
    const v = await goalVersion(w, g, 1, "受注");
    const def = await ledger(w);
    const snap = async () => ({
      audits: await h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]),
      stamps: await h.rows(
        `select 'goal' as t, updated_at from goals where id = $1
         union all select 'version', updated_at from goal_versions where id = $2
         union all select 'ledger', updated_at from ledger_definitions where id = $3 order by 1`,
        [g, v, def],
      ),
    });
    const before = await snap();
    await model(w.admin);
    await model(w.admin);
    expect(await snap()).toEqual(before);
  });
});
