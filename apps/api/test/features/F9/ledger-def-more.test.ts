// K-2018「台帳の形」の単体の試験の続き（口と DB・本物の Postgres）：並びの順・表の上限・見え方と要約・役の印と鍵・
//   マネージャーに頼む・足した項目を自分のAI が埋める頼み・種類の表・meta の形・頼みと上限の表の会社の境・前から在る台帳の写し。
// テストの名前の頭の行 ID（K2018-API-… / K2018-DB-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。口の形と土台は ledger-def.harness.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  FILL_KEYS,
  LIMIT_KEYS,
  NOWHERE,
  asInput,
  startKit,
  type Def,
  type FieldOut,
  type FillOut,
  type Kit,
  type Person,
  type StageOut,
} from "./ledger-def.harness.js";
import { isFlat, type Json, type World } from "./settings.harness.js";

let k: Kit;
let A: World;
let B: World;
const TASK_KEYS = ["field", "field_id", "filled", "id", "ledger_id", "ledger_name", "status", "total"];
const asks = (w: World, to: Person): Promise<number> =>
  k.s.n(
    "select count(*) as n from notifications where tenant_id = $1 and member_id = $2 and event_kind_id = 'ledger_def.ask'",
    [w.tenantId, to.id],
  );
const tasks = async (who: Person): Promise<(FillOut & { ledger_name: string; field: Json })[]> =>
  ((await k.s.json(await k.fills(who))).data ?? []) as (FillOut & { ledger_name: string; field: Json })[];
/** 案件の台帳に 1 件を 2 つ置き、項目「確度」（割合）を足して保存する。足した項目と頼みを返す */
async function withFill(w: World, name = "案件"): Promise<{ d: Def; field: FieldOut; fill: FillOut; recs: string[] }> {
  const d0 = await k.deals(w, null, name);
  const recs = [await k.record(w, d0, null, {}), await k.record(w, d0, null, {})];
  const d = await k.defOf(
    await k.save(w, d0.id, { ...asInput(d0), fields: [...asInput(d0).fields, { name: "確度", type: "percent" }] }),
  );
  return { d, field: d.fields.find((x) => x.name === "確度")!, fill: d.fills[0]!, recs };
}

beforeAll(async () => {
  k = await startKit();
  A = await k.world("台帳の形 続き A");
  B = await k.world("台帳の形 続き B");
}, 60_000);
afterAll(async () => {
  await k.s.close();
});

describe("読む形の続き", () => {
  it("K2018-API-017 並びの順：グループは scopes.position → 名前の順・会社の全部の台帳は最後・同じグループの中は作った順。色の無いグループの group.color は gray", async () => {
    const w = await k.world("台帳の形 並び");
    const later = await k.group(w, "あ 後ろのグループ", "blue", 2);
    const first = await k.group(w, "ん 前のグループ", null, 1);
    const wide = await k.defOf(await k.add(w, { name: "会社の全部の台帳" }));
    const l1 = await k.defOf(await k.add(w, { name: "後ろ 1", scope_id: later }));
    const f1 = await k.defOf(await k.add(w, { name: "前 1", scope_id: first }));
    const f2 = await k.defOf(await k.add(w, { name: "前 2", scope_id: first }));
    const { defs } = await k.board(w.admin);
    expect(defs.map((x) => x.id)).toEqual([f1.id, f2.id, l1.id, wide.id]);
    expect(f1.group).toEqual({ id: first, name: "ん 前のグループ", color: "gray" });
  });

  it("K2018-API-027 meta の形：鍵ちょうど 4（ai・can_manage・field_types・limits）。ai は null か { name, stopped } ちょうど（name は字・stopped は boolean）・field_types は 7 行以上でどれも { key, label, has_options } ちょうど（select は has_options true）・limits は 7 つの鍵でどれも正の整数", async () => {
    const { meta } = await k.board(A.admin);
    expect(Object.keys(meta).sort()).toEqual(["ai", "can_manage", "field_types", "limits"]);
    const ai = meta["ai"] as { name: unknown; stopped: unknown } | null;
    if (ai !== null) {
      expect(Object.keys(ai).sort()).toEqual(["name", "stopped"]);
      expect([typeof ai.name, typeof ai.stopped]).toEqual(["string", "boolean"]);
      expect(ai.name, "人の呼び名でなく AI の名前").toMatch(/のAI$/);
    }
    const types = meta["field_types"] as Json[];
    expect(types.length).toBeGreaterThanOrEqual(7);
    expect(types.every((t) => Object.keys(t).sort().join() === "has_options,key,label")).toBe(true);
    expect(types.map((t) => t["key"])).toEqual(
      expect.arrayContaining(["text", "money", "percent", "select", "member", "date", "link"]),
    );
    expect(types.find((t) => t["key"] === "select")!["has_options"]).toBe(true);
    expect(types.find((t) => t["key"] === "text")!["has_options"]).toBe(false);
    const limits = meta["limits"] as Record<string, unknown>;
    expect(Object.keys(limits).sort()).toEqual(LIMIT_KEYS);
    expect(Object.values(limits).every((v) => Number.isInteger(v) && (v as number) > 0)).toBe(true);
  });

  it("K2018-API-026 種類の表：ledger_field_types に行を 1 つ足すと、meta.field_types に position の順で出て、その種類の項目を足せる（200）。行を消すと、その種類の新しい項目は 422（欄 fields）", async () => {
    const w = await k.world("台帳の形 種類");
    const d = await k.deals(w, null);
    const raw = (sql: string) => k.s.f.admin.query(sql);
    await raw("insert into ledger_field_types (key, label, has_options, position) values ('k2018_rating', '評価', false, 9018)");
    try {
      const types = (await k.board(w.admin)).meta["field_types"] as Json[];
      expect(types.at(-1)).toEqual({ key: "k2018_rating", label: "評価", has_options: false });
      const r = await k.save(w, d.id, { ...asInput(d), fields: [{ name: "手ごたえ", type: "k2018_rating" }] });
      expect(r.status).toBe(200);
      expect((await k.defOf(r)).fields.map((x) => x.type)).toEqual(["k2018_rating"]);
    } finally {
      await raw("update ledger_fields set deleted_at = now(), data_type_id = 'text' where data_type_id = 'k2018_rating'");
      await raw("delete from ledger_field_types where key = 'k2018_rating'");
    }
    const now = (await k.find(w.admin, d.id))!;
    const gone = await k.save(w, d.id, { ...asInput(now), fields: [{ name: "手ごたえ 2", type: "k2018_rating" }] });
    expect(gone.status).toBe(422);
    expect(JSON.stringify((await k.s.json(gone)).details)).toContain("fields");
  });
});

describe("表の上限・見え方・要約・役の印", () => {
  it("K2018-API-018 表の上限：会社の行で 段階 3・項目 3・選び肢 2・要約 1 にした会社は、ちょうどの数は 200。1 つ超えると 409 E-LDG-003 で details の limit が stages・fields・options・summary_parts、max がその値。形も version も変わらない", async () => {
    const w = await k.world("台帳の形 表の上限");
    for (const [key, value] of [["stages", 3], ["fields", 3], ["options", 2], ["summary_parts", 1]] as const)
      await k.limit(w, key, value);
    const d = await k.defOf(await k.add(w, { name: "上限の台帳" }));
    const st = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `段 ${i + 1}`, color_key: "gray" }));
    const fl = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `項目 ${i + 1}`, type: "text" }));
    const part = (label: string) => ({ label, calc: "count", field_id: null, stage_ids: [], month_field_id: null });
    const sel = (n: number) => [
      { name: "出どころ", type: "select", options: Array.from({ length: n }, (_, i) => `選び肢 ${i + 1}`) },
    ];
    const fit = await k.save(w, d.id, { version: 1, stages: st(3), fields: fl(3), summary: [part("全部")] });
    expect(fit.status).toBe(200);
    expect((await k.save(w, d.id, { version: 2, stages: st(3), fields: sel(2) })).status).toBe(200);
    const over: [string, unknown, number][] = [
      ["stages", { version: 3, stages: st(4), fields: [] }, 3],
      ["fields", { version: 3, stages: [], fields: fl(4) }, 3],
      ["options", { version: 3, stages: [], fields: sel(3) }, 2],
      ["summary_parts", { version: 3, stages: [], fields: [], summary: [part("一"), part("二")] }, 1],
    ];
    for (const [limit, body, max] of over) {
      const r = await k.save(w, d.id, body);
      const b = await k.s.json(r);
      expect([r.status, b["code"]], limit).toEqual([409, "E-LDG-003"]);
      expect(b.details, limit).toMatchObject({ limit, max });
    }
    const same = (await k.find(w.admin, d.id))!;
    expect([same.version, same.stages.length, same.fields.length]).toEqual([3, 3, 1]);
  });

  it("K2018-API-019 見え方と要約：layouts・list_columns・summary を渡して保存すると渡した形で答える。渡さない保存では変わらない。使っている項目を消すと list_columns から外れてその項目の要約も外れ、消した段階は要約の stage_ids から外れる（空になった要約は外れる）", async () => {
    const w = await k.world("台帳の形 見え方");
    const d = await k.deals(w, null);
    const [title, amount, source] = d.fields as [FieldOut, FieldOut, FieldOut];
    const [ask, offer, won] = d.stages as [StageOut, StageOut, StageOut];
    const summary = [
      { label: "見込みの合計", calc: "sum", field_id: amount.id, stage_ids: [ask.id, offer.id], month_field_id: null },
      { label: "受注の数", calc: "count", field_id: null, stage_ids: [won.id], month_field_id: null },
      { label: "提案中", calc: "count", field_id: null, stage_ids: [offer.id, won.id], month_field_id: null },
    ];
    const set = await k.defOf(
      await k.save(w, d.id, { ...asInput(d), layouts: ["list", "board"], list_columns: [amount.id, title.id], summary }),
    );
    expect([set.layouts, set.list_columns, set.summary]).toEqual([["list", "board"], [amount.id, title.id], summary]);
    const kept = await k.defOf(await k.save(w, d.id, { ...asInput(set), name: "名前だけ変える" }));
    expect([kept.layouts, kept.list_columns, kept.summary]).toEqual([["list", "board"], [amount.id, title.id], summary]);
    const cut = await k.defOf(
      await k.save(w, d.id, {
        ...asInput(kept),
        stages: asInput(kept).stages.filter((x) => x.id !== won.id),
        fields: asInput(kept).fields.filter((x) => x.id !== amount.id),
      }),
    );
    expect(cut.list_columns).toEqual([title.id]);
    expect(cut.summary).toEqual([{ ...summary[2]!, stage_ids: [offer.id] }]);
    expect(cut.fields.map((x) => x.id)).toEqual([title.id, source.id]);
    expect((await k.find(w.admin, d.id))!.summary).toEqual(cut.summary);
  });

  it("K2018-API-020 役の印と鍵：role を付けて足すと、答えの項目に key（f_ ＋ 8 桁の 16 進）と role が出る。同じ role が 2 つ・種類の合わない role（金額の項目に owner）・知らない role は 422（欄 fields）で台帳は増えない", async () => {
    const w = await k.world("台帳の形 役");
    const d = await k.defOf(
      await k.add(w, {
        name: "役の台帳",
        fields: [
          { name: "案件名", type: "text", role: "title" },
          { name: "顧客", type: "text", role: "sub" },
          { name: "金額", type: "money", role: "amount" },
          { name: "担当", type: "member", role: "owner" },
          { name: "メモ", type: "text" },
        ],
      }),
    );
    expect(d.fields.map((x) => x.role)).toEqual(["title", "sub", "amount", "owner", null]);
    expect(d.fields.every((x) => /^f_[0-9a-f]{8}$/.test(x.key))).toBe(true);
    expect(new Set(d.fields.map((x) => x.key)).size).toBe(5);
    const bad: [string, unknown[]][] = [
      ["同じ role が 2 つ", [{ name: "a", type: "text", role: "title" }, { name: "b", type: "text", role: "title" }]],
      ["種類の合わない role", [{ name: "金額", type: "money", role: "owner" }]],
      ["知らない role", [{ name: "a", type: "text", role: "hero" }]],
    ];
    for (const [label, fields] of bad) {
      const r = await k.add(w, { name: `だめな台帳 ${label}`, fields });
      expect(r.status, label).toBe(422);
      expect(JSON.stringify((await k.s.json(r)).details), label).toContain("fields");
    }
    expect((await k.board(w.admin)).defs.length).toBe(1);
  });
});

describe("マネージャーに頼む", () => {
  it("K2018-API-021 頼む：権限の無い人が頼むと 200・asked 2。書ける 2 人の notifications に ledger_def.ask が 1 行ずつ（channel_id inapp・payload は from_member_id と from_name ちょうど）・本人と、抜けた書ける人には書かない・証跡 ledger_def.ask が 1 つ", async () => {
    const w = await k.world("台帳の形 頼む");
    const second = await k.s.f.person(w.tenantId, w.rootScope, { name: "書ける人 2", ticketAbility: "edit" });
    const left = await k.s.f.person(w.tenantId, w.rootScope, { name: "抜けた書ける人", ticketAbility: "edit" });
    await k.allow(w, second);
    await k.allow(w, left);
    await k.s.f.admin.query("update members set deleted_at = now() where id = $1", [left.id]);
    const r = await k.ask(w.member);
    expect(r.status).toBe(200);
    expect((await k.s.json(r)).data).toEqual({ asked: 2 });
    expect([await asks(w, w.admin), await asks(w, second), await asks(w, w.member), await asks(w, left)]).toEqual([
      1, 1, 0, 0,
    ]);
    const row = (
      await k.s.f.admin.query<{ channel_id: string; payload: Record<string, unknown> }>(
        "select channel_id, payload from notifications where tenant_id = $1 and member_id = $2 and event_kind_id = 'ledger_def.ask'",
        [w.tenantId, w.admin.id],
      )
    ).rows[0]!;
    expect(row.channel_id).toBe("inapp");
    expect(Object.keys(row.payload).sort()).toEqual(["from_member_id", "from_name"]);
    expect(row.payload["from_member_id"]).toBe(w.member.id);
    expect(
      await k.s.n("select count(*) as n from audit_events where tenant_id = $1 and action = 'ledger_def.ask'", [w.tenantId]),
    ).toBe(1);
  });

  it("K2018-API-022 頼むの揺れと断り：同じ日に押し直すと 200・asked 0 で行は増えない。書ける人が 0 人の会社・書ける人が本人だけの会社は 409 E-LDG-004 で行は増えない。ログインなしは 401", async () => {
    const w = await k.world("台帳の形 頼み直す");
    expect((await k.s.json(await k.ask(w.member))).data).toEqual({ asked: 1 });
    const again = await k.ask(w.member);
    expect([again.status, (await k.s.json(again)).data]).toEqual([200, { asked: 0 }]);
    expect(await asks(w, w.admin)).toBe(1);
    const none = await k.s.world("台帳の形 頼める人が居ない");
    const r0 = await k.ask(none.member);
    expect([r0.status, await k.codeOf(r0)]).toEqual([409, "E-LDG-004"]);
    const self = await k.ask(w.admin);
    expect([self.status, await k.codeOf(self)]).toEqual([409, "E-LDG-004"]);
    expect(
      await k.s.n("select count(*) as n from notifications where tenant_id = $1 and event_kind_id = 'ledger_def.ask'", [
        none.tenantId,
      ]),
    ).toBe(0);
    expect((await k.ask(null)).status).toBe(401);
  });
});

describe("足した項目を自分のAI が埋める", () => {
  it("K2018-API-023 頼みが出来る：1 件が 2 つ在る台帳に項目を足して保存すると、足した項目ごとに fills に 1 行（鍵ちょうど 6・status waiting・total 2・filled 0・DB の member_id は保存した人）。1 件が 0 の台帳に項目を足す・項目を足さない保存では増えない", async () => {
    const { d, field, fill } = await withFill(A, "頼みが出来る台帳");
    expect(d.fills.length).toBe(1);
    expect(Object.keys(fill).sort()).toEqual(FILL_KEYS);
    expect(fill).toMatchObject({ ledger_id: d.id, field_id: field.id, status: "waiting", total: 2, filled: 0 });
    expect(await k.s.one("select member_id as id from ledger_field_fills where id = $1", [fill.id])).toBe(A.admin.id);
    const renamed = await k.defOf(await k.save(A, d.id, { ...asInput(d), name: "足さない保存" }));
    expect(renamed.fills.map((x) => x.id)).toEqual([fill.id]);
    const empty = await k.deals(A, null, "1 件が 0 の台帳");
    const added = await k.defOf(
      await k.save(A, empty.id, { ...asInput(empty), fields: [...asInput(empty).fields, { name: "確度", type: "percent" }] }),
    );
    expect(added.fills).toEqual([]);
  });

  it("K2018-API-024 埋めた値を届ける：頼んだ人の listLedgerFills に出る（鍵ちょうど 8・field に id・key・name・type・options）。reportLedgerFill で、空の 1 件にだけ値が入り filled は 1・人が入れた値はそのまま。done を付けると status done で、一覧と台帳の fills から消える・証跡 ledger_def.fill", async () => {
    const w = await k.world("台帳の形 埋める");
    const { d, field, fill, recs } = await withFill(w);
    const [empty, human] = recs as [string, string];
    await k.s.f.admin.query("update ledger_records set data = jsonb_build_object($2::text, 80) where id = $1", [
      human,
      field.key,
    ]);
    const mine = await tasks(w.admin);
    expect(mine.map((x) => x.id)).toEqual([fill.id]);
    expect(Object.keys(mine[0]!).sort()).toEqual(TASK_KEYS);
    expect(mine[0]!.ledger_name).toBe("案件");
    expect(mine[0]!.field).toEqual({ id: field.id, key: field.key, name: "確度", type: "percent", options: null });
    expect(await tasks(w.member)).toEqual([]);
    const r = await k.report(w.admin, fill.id, {
      values: [
        { record_id: empty, value: 40 },
        { record_id: human, value: 10 },
      ],
    });
    expect(r.status).toBe(200);
    const after = (await k.s.json(r)).data as FillOut;
    expect(Object.keys(after).sort()).toEqual(FILL_KEYS);
    expect(after).toMatchObject({ id: fill.id, status: "waiting", total: 2, filled: 1 });
    expect([(await k.dataOf(empty))[field.key], (await k.dataOf(human))[field.key]]).toEqual([40, 80]);
    const done = (await k.s.json(await k.report(w.admin, fill.id, { values: [], done: true }))).data as FillOut;
    expect(done).toMatchObject({ status: "done", filled: 1 });
    expect(await tasks(w.admin)).toEqual([]);
    expect((await k.find(w.admin, d.id))!.fills).toEqual([]);
    expect(await k.audits(w, "ledger_def.fill", d.id)).toBeGreaterThanOrEqual(1);
  });

  it("K2018-API-025 届けるの守り：ほかの人・別の会社の人・無い id は 404（欄も details も付けない）／種類に合わない値（割合に 140）・別の台帳の 1 件は 422（欄 values）で何も書かない／済んだ頼みは 409 E-LDG-005／項目を消すと頼みは台帳の fills から消え、届けると 404", async () => {
    const w = await k.world("台帳の形 届ける守り");
    const { d, field, fill, recs } = await withFill(w);
    const good = { values: [{ record_id: recs[0]!, value: 40 }] };
    const hidden: [string, Response][] = [
      ["ほかの人", await k.report(w.member, fill.id, good)],
      ["別の会社", await k.report(B.admin, fill.id, good)],
      ["無い id", await k.report(w.admin, NOWHERE, good)],
    ];
    for (const [label, r] of hidden) {
      expect(r.status, label).toBe(404);
      expect(isFlat(await k.s.json(r)), label).toBe(true);
    }
    const otherLedger = await k.deals(w, null, "別の台帳");
    const stray = await k.record(w, otherLedger, null, {});
    const bad: [string, unknown][] = [
      ["割合に 140", { values: [{ record_id: recs[0]!, value: 40 }, { record_id: recs[1]!, value: 140 }] }],
      ["別の台帳の 1 件", { values: [{ record_id: stray, value: 40 }] }],
    ];
    for (const [label, body] of bad) {
      const r = await k.report(w.admin, fill.id, body);
      expect(r.status, label).toBe(422);
      expect(JSON.stringify((await k.s.json(r)).details), label).toContain("values");
    }
    expect((await k.dataOf(recs[0]!))[field.key]).toBeUndefined();
    expect(await k.s.n("select filled as n from ledger_field_fills where id = $1", [fill.id])).toBe(0);
    const second = await withFill(w, "済ませる台帳");
    expect((await k.report(w.admin, second.fill.id, { values: [], done: true })).status).toBe(200);
    const late = await k.report(w.admin, second.fill.id, { values: [], done: true });
    expect([late.status, await k.codeOf(late)]).toEqual([409, "E-LDG-005"]);
    const cut = await k.defOf(
      await k.save(w, d.id, { ...asInput(d), fields: asInput(d).fields.filter((x) => x.id !== field.id) }),
    );
    expect(cut.fills).toEqual([]);
    expect((await k.report(w.admin, fill.id, good)).status).toBe(404);
  });
});

describe("DB の決まりの続き", () => {
  it("K2018-DB-003 頼みと上限の表の会社の境：アプリの役（RLS が効く接続）で別の会社として読むと、会社 A の頼み（ledger_field_fills）と上限（ledger_limits）の行は 1 行も見えず、直の insert は弾かれる。app.ledger_fill_report は not_found を返して値を書かない", async () => {
    const w = await k.world("台帳の形 頼みの境");
    await k.limit(w, "stages", 7);
    const { fill, recs, field } = await withFill(w);
    const { withTenant } = await import("@kaname/db/context");
    const ctx = { tenantId: B.tenantId, userId: B.admin.id, role: "member" as const, stepUpAt: null };
    const got = await withTenant(k.s.f.pool, ctx, async (cl) => {
      const n = async (sql: string, p: unknown[]) => Number((await cl.query<{ n: string }>(sql, p)).rows[0]!.n);
      const fills = await n("select count(*) as n from ledger_field_fills where id = $1", [fill.id]);
      const limits = await n("select count(*) as n from ledger_limits where tenant_id = $1", [w.tenantId]);
      const rep = (
        await cl.query<{ v: { error?: string } }>("select app.ledger_fill_report($1, $2::jsonb, false) as v", [
          fill.id,
          JSON.stringify([{ record_id: recs[0], value: 40 }]),
        ])
      ).rows[0]!.v;
      return { fills, limits, error: rep.error };
    });
    expect(got).toEqual({ fills: 0, limits: 0, error: "not_found" });
    await expect(
      withTenant(k.s.f.pool, ctx, (cl) =>
        cl.query("insert into ledger_limits (tenant_id, key, value) values ($1, 'ledgers', 999)", [B.tenantId]),
      ),
    ).rejects.toThrow();
    expect((await k.dataOf(recs[0]!))[field.key]).toBeUndefined();
  });

  it("K2018-DB-004 前から在る台帳の写し：json_schema にだけ段階と項目（字の並び）が在る台帳を置いて app.ledger_def_adopt_json() を呼ぶと、段階（色 gray）と項目（種類 text）の行が字の並びの順で出来る。もう一度呼んでも、その台帳の行は増えない", async () => {
    const w = await k.world("台帳の形 写し");
    const id = await k.s.one(
      `insert into ledger_definitions (tenant_id, scope_id, name, json_schema)
       values ($1, $2, '前から在る台帳', '{"stages":["問い合わせ","受注","受注"],"fields":["案件名","金額"]}'::jsonb) returning id`,
      [w.tenantId, w.rootScope],
    );
    const adopt = () => k.s.f.admin.query("select app.ledger_def_adopt_json()");
    await adopt();
    const got = (await k.find(w.admin, id))!;
    expect(got.stages.map((x) => [x.name, x.color_key, x.position])).toEqual([
      ["問い合わせ", "gray", 1],
      ["受注", "gray", 2],
    ]);
    expect(got.fields.map((x) => [x.name, x.type, x.position])).toEqual([
      ["案件名", "text", 1],
      ["金額", "text", 2],
    ]);
    await adopt();
    const again = (await k.find(w.admin, id))!;
    expect([again.stages.length, again.fields.length]).toEqual([2, 2]);
  });
});
