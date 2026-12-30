// K-2026 運営の開示資料：口 4 本（getOpsDisclosure・GET /api/v1/ops/disclosure／publishOpsDisclosure・POST /api/v1/ops/disclosure/versions／
//   revertOpsDisclosure・POST /api/v1/ops/disclosure/versions/:id/revert／addOpsSubprocessor・POST /api/v1/ops/disclosure/subprocessors）と
//   DB の関数（20261228202600_ops_disclosure_base.sql）と、設計から作った中身のファイル（content.generated.json）。
//   版の中身は設計から機械で作る（下絵 v2-ops-disclosure・D-085）。下書きの行は DB に無く、作り直した中身が公開中と違う時に読む口が先頭に足す。
//   テストの名前の頭の行 ID（K2026-API-…）は 11_tickets/K-2026.md の行の表に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   版・サブプロセッサ・設定の行（運営の会社の disclosure_versions・subprocessors・disclosure_settings）は共用の DB の物なので、
//   beforeAll で写しを取って消し、afterAll で元に戻す（G-10）。運営の記録（ops_audit_events）は追記専用なので消さず、前の数との差で数える。
//   土台は ops-act.harness.ts（K-969：会社・人・運営の人・関数を呼べなくする）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import { startOpsAct, type OpsAct } from "./ops-act.harness.js";
import { OPS_TENANT } from "./ops-ws.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsAct["ws"]>>;
interface Item {
  key: string;
  label: string;
}
interface Section {
  key: string;
  title: string;
  items: Item[];
}
interface Static {
  generated_at: string;
  sections: Section[];
}

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
const readJson = <T>(...p: string[]): T => JSON.parse(readFileSync(join(ROOT, ...p), "utf8")) as T;
const generated = (): Static =>
  readJson<Static>("apps", "api", "src", "features", "F12", "ops-disclosure", "content.generated.json");

const PATH = "/ops/disclosure";
const VERSIONS = "/ops/disclosure/versions";
const SUBS = "/ops/disclosure/subprocessors";
const DATA_KEYS = ["can_edit", "dpa", "dpa_max_bytes", "has_diff", "notice_days", "subprocessors", "today", "versions"];
const VERSION_KEYS = [
  "content_hash",
  "generated_at",
  "id",
  "noticed_at",
  "released_at",
  "released_by_name",
  "reverted_from",
  "state",
  "summary",
  "version",
];
const SUB_KEYS = ["announced_at", "data_kinds", "effective_from", "id", "name", "purpose", "region"];
const NIL = "00000000-0000-4000-8000-00000000dead";
const TODAY_SQL = "(now() at time zone 'Asia/Tokyo')::date";
const FIRST_SUMMARY = "設計から作った最初の版";
const NOTICE_LIKE = "開示資料を第%";

let t: OpsAct;
let ops: Person;
let ops2: Person;
let reader: Person;
let a: Ws;
let b: Ws;
let saved: Record<string, unknown[]> = {};
let startedAt = "";
let opsNo = 0;
const TABLES = ["disclosure_versions", "subprocessors", "dpa_templates"] as const;

beforeAll(async () => {
  t = await startOpsAct("k2026", ["ops-disclosure", "notices-read"]);
  startedAt = (await t.row<{ now: string }>("select now()::text as now"))!.now;
  ops2 = await t.ops("知らせる佐野", ["notice"]);
  reader = await t.ops("受付", ["inquiry"]);
  a = await t.ws("開示 A");
  b = await t.ws("開示 B");
  for (const table of TABLES)
    saved = {
      ...saved,
      [table]: (await t.f.admin.query(`select to_jsonb(x) as j from ${table} x`)).rows.map((r) => r.j),
    };
  await reset();
});
// 書く口の上限に当たらないよう、試験ごとに新しい運営の人で呼ぶ（K-1517 の試験と同じ）
beforeEach(async () => {
  ops = await t.ops(`知らせる高本${++opsNo}`, ["notice"]);
});
afterAll(async () => {
  if (!t) return;
  await reset();
  await t.f.admin.query(
    "delete from notices where tenant_id = $1 and created_at >= $2::timestamptz and title like $3",
    [OPS_TENANT, startedAt, NOTICE_LIKE],
  );
  for (const table of TABLES)
    for (const j of saved[table] ?? [])
      await t.f.admin.query(`insert into ${table} select * from jsonb_populate_record(null::${table}, $1::jsonb)`, [
        JSON.stringify(j),
      ]);
  await t.close();
});

/** 版とサブプロセッサを 0 行に戻す（設定の行は消さない） */
async function reset(): Promise<void> {
  for (const table of TABLES) await t.f.admin.query(`delete from ${table} where tenant_id = $1`, [OPS_TENANT]);
}
type Call = { r: Response; j: Row & { data?: unknown; code?: unknown; details?: unknown; detail?: unknown } };
const call = async (who: Person | null, method: string, path: string, body?: unknown): Promise<Call> => {
  const r = await t.act(who, method, path, body);
  return { r, j: (await t.json(r)) as Call["j"] };
};
const get = (who: Person | null = ops) => call(who, "GET", PATH);
const data = async (who: Person = ops): Promise<Row> => (await get(who)).j.data as Row;
const versions = async (): Promise<Row[]> => (await data())["versions"] as Row[];
const draftOf = (d: Row): Row | undefined => (d["versions"] as Row[]).find((v) => v["state"] === "draft");
const shape = (rows: Row[]) => rows.map((v) => [v["state"], v["version"]]);
const publish = (body: unknown, who: Person | null = ops) => call(who, "POST", VERSIONS, body);
const revert = (id: string, who: Person | null = ops) => call(who, "POST", `${VERSIONS}/${id}/revert`, {});
const addSub = (body: unknown, who: Person | null = ops) => call(who, "POST", SUBS, body);

/** いまの下書き（設計から作り直した中身）を出す。出した後の答えを返す */
async function publishNow(who: Person = ops): Promise<Row> {
  const draft = draftOf(await data(who));
  expect(draft, "出せる差分が在る").toBeTruthy();
  const p = await publish({ content_hash: draft!["content_hash"] }, who);
  expect(p.r.status, JSON.stringify(p.j)).toBe(200);
  return p.j.data as Row;
}
const liveOf = (d: Row): Row => (d["versions"] as Row[]).find((v) => v["state"] === "live")!;
const day = async (plus: number): Promise<string> =>
  (await t.row<{ d: string }>(`select (${TODAY_SQL} + $1::int)::text as d`, [plus]))!.d;
const sub = (name: string, effective_from: string, more: Row = {}) => ({
  name,
  purpose: "カード決済",
  region: "米国",
  data_kinds: ["請求先・カードの参照"],
  effective_from,
  ...more,
});
/** サブプロセッサを 1 つ足して差分を作り、出す（2 つ目より後の版の準備）。有効になる日は十分に先 */
async function releaseWith(name: string): Promise<Row> {
  const x = await addSub(sub(name, await day(400)));
  expect(x.r.status, JSON.stringify(x.j)).toBe(200);
  return publishNow();
}
const audits = (action: string) => t.n("select count(*) as n from ops_audit_events where action = $1", [action]);
const noticeCount = () =>
  t.n("select count(*) as n from notices where tenant_id = $1 and created_at >= $2::timestamptz and title like $3", [
    OPS_TENANT,
    startedAt,
    NOTICE_LIKE,
  ]);
const versionRows = () => t.n("select count(*) as n from disclosure_versions where tenant_id = $1", [OPS_TENANT]);
const subRows = () => t.n("select count(*) as n from subprocessors where tenant_id = $1", [OPS_TENANT]);
const noticesOf = async (who: Person): Promise<Row[]> => {
  const r = await t.act(who, "GET", "/notices");
  return ((await t.json(r)).data as Row[]) ?? [];
};
const near = (iso: unknown): boolean => Math.abs(Date.parse(String(iso)) - Date.now()) < 60_000;
const memberCtx = (p: Person): TenantContext => ({
  tenantId: p.tenantId,
  userId: p.id,
  role: "member",
  stepUpAt: null,
});
const opsCtx = (p: Person): TenantContext => ({ tenantId: null, userId: p.id, role: "ops", stepUpAt: null });
/** 運営の文脈で DB の関数を直に呼ぶ（設計が変わった時の中身を渡すため。口は content.generated.json を渡す） */
const asOps = async (p: Person, sql: string, params: unknown[]): Promise<Row> =>
  withTenant(t.f.pool, opsCtx(p), async (cl) => (await cl.query(sql, params)).rows[0].j as Row);
const readWith = (s: Static): Promise<Row> =>
  asOps(ops, "select app.ops_disclosure($1::jsonb) as j", [JSON.stringify(s)]);

describe("K-2026 読む", () => {
  it("K2026-API-001 まだ何も出していない：200・no-store・8 欄（dpa の 2 欄は K-2063）・versions は第 1 版の下書きだけ（id null・「設計から作った最初の版」）・has_diff true・subprocessors []・notice_days は設定の値・today は日本の暦の今日", async () => {
    await reset();
    const { r, j } = await get();
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(DATA_KEYS);
    const rows = d["versions"] as Row[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(VERSION_KEYS);
    expect(rows[0]).toMatchObject({
      id: null,
      version: 1,
      state: "draft",
      summary: FIRST_SUMMARY,
      released_at: null,
      noticed_at: null,
      released_by_name: null,
      reverted_from: null,
    });
    expect(String(rows[0]!["content_hash"])).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.parse(String(rows[0]!["generated_at"]))).toBe(Date.parse(generated().generated_at));
    expect([d["has_diff"], d["subprocessors"], d["today"]]).toEqual([true, [], await day(0)]);
    const days = await t.n("select notice_days as n from disclosure_settings where tenant_id = $1", [OPS_TENANT]);
    expect(d["notice_days"]).toBe(days);
    expect(await versionRows()).toBe(0);
  });

  it("K2026-API-002 直せるか：notice を持つ人は can_edit true・持たない運営の人も 200 で can_edit false", async () => {
    expect((await data())["can_edit"]).toBe(true);
    const { r, j } = await get(reader);
    expect(r.status).toBe(200);
    expect((j.data as Row)["can_edit"]).toBe(false);
  });

  it("K2026-API-003 入口：ログインなしは 4 本とも 401・会社の管理者は 4 本とも 403・行もお知らせも増えない", async () => {
    await reset();
    const before = [await versionRows(), await subRows(), await noticeCount()];
    const future = await day(400);
    for (const [who, status] of [
      [null, 401],
      [a.admin, 403],
    ] as const) {
      expect((await get(who)).r.status).toBe(status);
      expect((await publish({ content_hash: "0".repeat(64) }, who)).r.status).toBe(status);
      expect((await revert(NIL, who)).r.status).toBe(status);
      expect((await addSub(sub("入口の会社", future), who)).r.status).toBe(status);
    }
    expect([await versionRows(), await subRows(), await noticeCount()]).toEqual(before);
  });

  it("K2026-API-004 できること：notice を持たない運営の人は書く 3 本が 403 FORBIDDEN・行も記録もお知らせも増えない", async () => {
    await reset();
    const first = liveOf(await publishNow());
    const hash = draftOf((await addSub(sub("Stripe", await day(400)))).j.data as Row)!["content_hash"];
    const before = [await versionRows(), await subRows(), await noticeCount(), await audits("disclosure.publish")];
    const x = [
      await publish({ content_hash: hash }, reader),
      await revert(String(first["id"]), reader),
      await addSub(sub("持たない会社", await day(400)), reader),
    ];
    expect(x.map((y) => [y.r.status, y.j.code])).toEqual(Array(3).fill([403, "FORBIDDEN"]));
    expect([await versionRows(), await subRows(), await noticeCount(), await audits("disclosure.publish")]).toEqual(
      before,
    );
  });

  it("K2026-API-006 設計から作ったファイル：節は「できる操作」「送るもの・送らないもの」の順・できる操作の鍵は flow.json の今の行為（行為も画面も deferred に無い物）と同じ・字は行為の字で始まる・送るものの鍵は依存の境界と同じ", () => {
    const g = generated();
    expect(g.sections.map((s) => [s.key, s.title])).toEqual([
      ["operations", "できる操作"],
      ["boundaries", "送るもの・送らないもの"],
    ]);
    expect(Number.isNaN(Date.parse(g.generated_at))).toBe(false);
    const flow = readJson<{
      blueprint: Record<string, { id: string; human: string; screen: string; choke_points?: string[] }>;
      deferred: Record<string, string>;
    }>("05_flow", "flow.json");
    const acts = Object.values(flow.blueprint).filter((x) => !(x.id in flow.deferred) && !(x.screen in flow.deferred));
    const opsItems = g.sections[0]!.items;
    expect(opsItems.map((i) => i.key).sort()).toEqual(acts.map((x) => x.id).sort());
    expect(opsItems.length).toBeGreaterThan(0);
    for (const x of acts) {
      const label = opsItems.find((i) => i.key === x.id)!.label;
      const gates = x.choke_points ?? [];
      expect(label, x.id).toBe(gates.length ? `${x.human}（関門 ${gates.join("・")}）` : x.human);
    }
    const dep = readJson<{ boundaries: { id: string; concern: string; vendor: string }[] }>(
      "03_architecture",
      "dependency-boundaries.json",
    );
    expect(g.sections[1]!.items).toEqual(
      dep.boundaries.map((x) => ({ key: x.id, label: `${x.concern}：${x.vendor}` })),
    );
  });

  it("K2026-API-026 関数が使えない：読む・出す・戻す・足すのどれも 503 E-PAGE-003・版の字を返さない・行もお知らせも記録も増えない", async () => {
    await reset();
    const first = liveOf(await publishNow());
    await releaseWith("Stripe");
    const hash = draftOf((await addSub(sub("Resend", await day(400)))).j.data as Row)!["content_hash"];
    const before = [await versionRows(), await subRows(), await noticeCount(), await audits("disclosure.publish")];
    const cases: [string, () => Promise<Call>][] = [
      ["app.ops_disclosure(jsonb)", () => get()],
      ["app.ops_disclosure_publish(jsonb, text)", () => publish({ content_hash: hash })],
      ["app.ops_disclosure_revert(jsonb, uuid)", () => revert(String(first["id"]))],
      ["app.ops_subprocessor_add(jsonb, jsonb)", () => addSub(sub("落ちる会社", "2030-01-01"))],
    ];
    for (const [fn, run] of cases) {
      const restore = await t.breakFn(fn);
      try {
        const { r, j } = await run();
        expect([r.status, j.code], fn).toEqual([503, "E-PAGE-003"]);
        expect(JSON.stringify(j), fn).not.toContain("Stripe");
      } finally {
        await restore();
      }
    }
    expect([await versionRows(), await subRows(), await noticeCount(), await audits("disclosure.publish")]).toEqual(
      before,
    );
  });
});

describe("K-2026 出す", () => {
  it("K2026-API-005 最初の版を出す：200・versions は [live 1] だけ・has_diff false・released_at と noticed_at が今・出した人の名前・DB の中身は設計の節＋サブプロセッサの節・content_hash は中身の sha256", async () => {
    await reset();
    const d = await publishNow();
    expect(Object.keys(d).sort()).toEqual(DATA_KEYS);
    const rows = d["versions"] as Row[];
    expect(shape(rows)).toEqual([["live", 1]]);
    expect(d["has_diff"]).toBe(false);
    const top = rows[0]!;
    expect(top["summary"]).toBe(FIRST_SUMMARY);
    expect([near(top["released_at"]), near(top["noticed_at"])]).toEqual([true, true]);
    expect(String(top["released_by_name"])).toContain("知らせる高本");
    const db = await t.row<{ content: { sections: Section[] }; content_hash: string; h: string; pdf_ref: unknown }>(
      "select content, content_hash, encode(sha256(convert_to(content::text, 'UTF8')), 'hex') as h, pdf_ref from disclosure_versions where id = $1",
      [top["id"]],
    );
    const g = generated();
    expect(db!.content.sections.slice(0, g.sections.length)).toEqual(g.sections);
    expect(db!.content.sections.at(-1)).toEqual({ key: "subprocessors", title: "サブプロセッサ", items: [] });
    expect([db!.content_hash, db!.pdf_ref]).toEqual([db!.h, null]);
    expect(top["content_hash"]).toBe(db!.h);
  });

  it("K2026-API-007 差分が無い：出した直後に同じ中身をもう一度出すと 409 E-DISC-003・版もお知らせも増えない", async () => {
    await reset();
    const live = liveOf(await publishNow());
    const before = [await versionRows(), await noticeCount()];
    const { r, j } = await publish({ content_hash: live["content_hash"] });
    expect([r.status, j.code]).toEqual([409, "E-DISC-003"]);
    expect([await versionRows(), await noticeCount()]).toEqual(before);
  });

  it("K2026-API-008 見ていた間に中身が変わった：読んだ時の content_hash で出すと 409 E-DISC-004・版もお知らせも増えず、足した行は知らせていないまま", async () => {
    await reset();
    await publishNow();
    await addSub(sub("Stripe", await day(400)));
    const seen = draftOf(await data())!["content_hash"];
    expect((await addSub(sub("Resend", await day(400)), ops2)).r.status).toBe(200);
    const before = [await versionRows(), await noticeCount()];
    const { r, j } = await publish({ content_hash: seen });
    expect([r.status, j.code]).toEqual([409, "E-DISC-004"]);
    expect([await versionRows(), await noticeCount()]).toEqual(before);
    expect(await t.n("select count(*) as n from subprocessors where announced_at is not null")).toBe(0);
  });

  it("K2026-API-009 体の形：content_hash が無い・空・63 字・大文字・数・知らない欄は 422 VALIDATION_ERROR・版は増えない", async () => {
    await reset();
    const bad: unknown[] = [
      {},
      { content_hash: "" },
      { content_hash: "a".repeat(63) },
      { content_hash: "A".repeat(64) },
      { content_hash: 1 },
      { content_hash: "a".repeat(64), extra: 1 },
    ];
    for (const body of bad) {
      const { r, j } = await publish(body);
      expect([r.status, j.code], JSON.stringify(body).slice(0, 80)).toEqual([422, "VALIDATION_ERROR"]);
    }
    expect(await versionRows()).toBe(0);
  });

  it("K2026-API-010 設計が変わった（DB の関数に別の中身を渡す）：下書きの行が先頭に出て、何が変わったかは節ごとの差（2 件を追加／名前つきで 1 件／直した・外した／長い字は件数）・生成は渡した generated_at・同じ中身なら下書きは出ない", async () => {
    await reset();
    const base: Static = {
      generated_at: "2026-12-01T00:00:00Z",
      sections: [
        {
          key: "operations",
          title: "できる操作",
          items: [
            { key: "A01", label: "チケットを作る" },
            { key: "A02", label: "チケットを直す" },
          ],
        },
        { key: "boundaries", title: "送るもの・送らないもの", items: [{ key: "B1", label: "DB：PostgreSQL" }] },
      ],
    };
    const first = draftOf(await readWith(base))!;
    const out = await asOps(ops, "select app.ops_disclosure_publish($1::jsonb, $2) as j", [
      JSON.stringify(base),
      first["content_hash"],
    ]);
    expect(shape((out["data"] as Row)["versions"] as Row[])).toEqual([["live", 1]]);
    const same = await readWith({ ...base, generated_at: "2026-12-05T00:00:00Z" });
    expect([same["has_diff"], shape(same["versions"] as Row[])]).toEqual([false, [["live", 1]]]);

    const withOps = (items: Item[], more: Partial<Static> = {}): Static => ({
      generated_at: "2026-12-26T02:40:00Z",
      sections: [{ ...base.sections[0]!, items }, base.sections[1]!],
      ...more,
    });
    const pay = { key: "A90", label: "決済を始める" };
    const cases: [Static, string][] = [
      [withOps([...base.sections[0]!.items, pay, { key: "A91", label: "決済を取り消す" }]), "できる操作に 2 件を追加"],
      [withOps([...base.sections[0]!.items, pay]), "できる操作に 決済を始める を追加"],
      [withOps([...base.sections[0]!.items, { key: "A92", label: "あ".repeat(31) }]), "できる操作に 1 件を追加"],
      [
        {
          generated_at: "2026-12-26T02:40:00Z",
          sections: [
            {
              ...base.sections[0]!,
              items: [base.sections[0]!.items[0]!, { key: "A02", label: "チケットを直す・戻す" }],
            },
            { ...base.sections[1]!, items: [] },
          ],
        },
        "できる操作の 1 件を直した・送るもの・送らないものから DB：PostgreSQL を外した",
      ],
    ];
    for (const [s, summary] of cases) {
      const d = await readWith(s);
      const draft = draftOf(d)!;
      expect([d["has_diff"], draft["version"], draft["id"], draft["summary"]], summary).toEqual([
        true,
        2,
        null,
        summary,
      ]);
      expect(Date.parse(String(draft["generated_at"]))).toBe(Date.parse(s.generated_at));
      expect(shape(d["versions"] as Row[])).toEqual([
        ["draft", 2],
        ["live", 1],
      ]);
    }
    expect(await versionRows()).toBe(1);
  });

  it("K2026-API-011 全社に届く：2 つの別の会社の人のお知らせの一覧に、題「開示資料を第 N 版に更新しました」・本文が何が変わったかのお知らせが 1 つずつ・行は release・published・全社向け", async () => {
    await reset();
    await publishNow();
    const live = liveOf(await releaseWith("Stripe"));
    const v = await t.row<{ notice_id: string }>("select notice_id from disclosure_versions where id = $1", [
      live["id"],
    ]);
    for (const who of [a.admin, b.admin]) {
      const hit = (await noticesOf(who)).filter((n) => n["id"] === v!.notice_id);
      expect(hit).toHaveLength(1);
      expect([hit[0]!["title"], hit[0]!["body"]]).toEqual([
        "開示資料を第 2 版に更新しました",
        "サブプロセッサに Stripe を追加",
      ]);
    }
    const n = await t.row<{ kind_id: string; state: string; plans: unknown; tenants: unknown }>(
      "select kind_id, state, target_plan_ids as plans, target_tenant_ids as tenants from notices where id = $1",
      [v!.notice_id],
    );
    expect([n!.kind_id, n!.state, n!.plans, n!.tenants]).toEqual(["release", "published", null, null]);
  });

  it("K2026-API-012 記録と鈴：出すと運営の記録に disclosure.publish が 1 行（対象は disclosure_versions・payload は content_hash・notice_id・version）・お知らせは 1 つ・会社の人の鈴は増えない", async () => {
    await reset();
    const bells = () =>
      t.n("select count(*) as n from notifications where tenant_id = any($1::uuid[])", [[a.tenantId, b.tenantId]]);
    const before = [await audits("disclosure.publish"), await bells(), await noticeCount()];
    const live = liveOf(await publishNow());
    expect([await audits("disclosure.publish"), await bells(), await noticeCount()]).toEqual([
      before[0]! + 1,
      before[1],
      before[2]! + 1,
    ]);
    const ev = await t.row<{ target_type: string; payload: Row }>(
      "select target_type, payload from ops_audit_events where action = 'disclosure.publish' and target_id = $1",
      [live["id"]],
    );
    expect(ev!.target_type).toBe("disclosure_versions");
    expect(Object.keys(ev!.payload).sort()).toEqual(["content_hash", "notice_id", "version"]);
  });

  it("K2026-API-013 2 つ目を出す（サブプロセッサを足した差分）：下書きは「サブプロセッサに Stripe を追加」・出すと [live 2, old 1]・足した行の announced_at が今・中身の最後の節に Stripe", async () => {
    await reset();
    await publishNow();
    const added = (await addSub(sub("Stripe", await day(400)))).j.data as Row;
    expect([added["has_diff"], draftOf(added)!["version"], draftOf(added)!["summary"]]).toEqual([
      true,
      2,
      "サブプロセッサに Stripe を追加",
    ]);
    expect(near(draftOf(added)!["generated_at"])).toBe(true);
    const d = await publishNow();
    expect(shape(d["versions"] as Row[])).toEqual([
      ["live", 2],
      ["old", 1],
    ]);
    expect(d["has_diff"]).toBe(false);
    const row = (d["subprocessors"] as Row[]).find((s) => s["name"] === "Stripe")!;
    expect(near(row["announced_at"])).toBe(true);
    const db = await t.row<{ items: Item[] }>(
      "select content->'sections'->-1->'items' as items from disclosure_versions where id = $1",
      [liveOf(d)["id"]],
    );
    expect(db!.items.map((i) => i.label)).toEqual(["Stripe"]);
  });

  it("K2026-API-014 同時に 2 本：200 と 409 E-DISC-003 が 1 つずつ・お知らせは 1 つ・版は 1 行だけ増える", async () => {
    await reset();
    const hash = draftOf(await data())!["content_hash"];
    const before = [await noticeCount(), await versionRows()];
    const [x, y] = await Promise.all([publish({ content_hash: hash }), publish({ content_hash: hash }, ops2)]);
    expect([x.r.status, y.r.status].sort()).toEqual([200, 409]);
    expect([x.j.code, y.j.code].filter(Boolean)).toEqual(["E-DISC-003"]);
    expect([await noticeCount(), await versionRows()]).toEqual([before[0]! + 1, before[1]! + 1]);
  });

  it("K2026-API-027 途中で落ちる：版の行を書く所で落ちると 503 E-PAGE-003・お知らせも記録も増えず、足した行は知らせていないまま（会社の人の一覧にも出ない）", async () => {
    await reset();
    await publishNow();
    await addSub(sub("Stripe", await day(400)));
    const hash = draftOf(await data())!["content_hash"];
    const before = [await noticeCount(), await audits("disclosure.publish"), await versionRows()];
    const seen = (await noticesOf(a.admin)).length;
    const restore = await t.breakWrites("disclosure_versions", { tenant_id: OPS_TENANT });
    try {
      const { r, j } = await publish({ content_hash: hash });
      expect([r.status, j.code]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restore();
    }
    expect([await noticeCount(), await audits("disclosure.publish"), await versionRows()]).toEqual(before);
    expect((await noticesOf(a.admin)).length).toBe(seen);
    expect(await t.n("select count(*) as n from subprocessors where announced_at is not null")).toBe(0);
  });

  it("K2026-API-029 止めている会社には届けない：止めた会社の人の一覧には出ず、止めていない会社には出る", async () => {
    await reset();
    const stopped = await t.ws("開示 止めた会社");
    await t.f.admin.query(
      `update tenants set stopped_at = now(), stop_on = ${TODAY_SQL}, stop_reason_key = 'unpaid' where id = $1`,
      [stopped.tenantId],
    );
    const live = liveOf(await publishNow());
    const v = await t.row<{ notice_id: string }>("select notice_id from disclosure_versions where id = $1", [
      live["id"],
    ]);
    const seen = async (who: Person) => (await noticesOf(who)).some((n) => n["id"] === v!.notice_id);
    expect([await seen(a.admin), await seen(stopped.admin)]).toEqual([true, false]);
  });
});

describe("K-2026 前の版に戻す", () => {
  it("K2026-API-015 戻す：200・[draft 4, live 3（第 1 版の中身に戻した・reverted_from 1）, old 2, old 1]・版 3 の中身とハッシュは版 1 と同じ・お知らせ＋1（本文「第 1 版の中身に戻しました」）・記録 disclosure.revert＋1・足してあった行の announced_at は変わらない", async () => {
    await reset();
    const first = liveOf(await publishNow());
    const second = await releaseWith("Stripe");
    const announced = (second["subprocessors"] as Row[])[0]!["announced_at"];
    const before = [await noticeCount(), await audits("disclosure.revert")];
    const { r, j } = await revert(String(first["id"]));
    expect(r.status, JSON.stringify(j)).toBe(200);
    const d = j.data as Row;
    const rows = d["versions"] as Row[];
    expect(shape(rows)).toEqual([
      ["draft", 4],
      ["live", 3],
      ["old", 2],
      ["old", 1],
    ]);
    expect([d["has_diff"], rows[0]!["summary"]]).toEqual([true, "サブプロセッサに Stripe を追加"]);
    expect([rows[1]!["summary"], rows[1]!["reverted_from"], rows[1]!["content_hash"]]).toEqual([
      "第 1 版の中身に戻した",
      1,
      first["content_hash"],
    ]);
    expect([near(rows[1]!["released_at"]), near(rows[1]!["noticed_at"])]).toEqual([true, true]);
    const same = await t.n(
      "select count(*) as n from disclosure_versions x join disclosure_versions y on y.content = x.content and y.content_hash = x.content_hash where x.id = $1 and y.id = $2",
      [rows[1]!["id"], first["id"]],
    );
    expect(same).toBe(1);
    expect([await noticeCount(), await audits("disclosure.revert")]).toEqual([before[0]! + 1, before[1]! + 1]);
    const n = await t.row<{ title: string; body: string }>(
      "select n.title, n.body from notices n join disclosure_versions d on d.notice_id = n.id where d.id = $1",
      [rows[1]!["id"]],
    );
    expect([n!.title, n!.body]).toEqual(["開示資料を第 3 版に更新しました", "第 1 版の中身に戻しました"]);
    expect((d["subprocessors"] as Row[])[0]!["announced_at"]).toBe(announced);
    // 戻した後の下書き（設計の今の中身）はそのまま出せる
    expect(shape((await publishNow())["versions"] as Row[]).slice(0, 2)).toEqual([
      ["live", 4],
      ["old", 3],
    ]);
  });

  it("K2026-API-016 戻せない：公開中の版は 409 E-DISC-005・戻した直後に同じ前の版へは 409 E-DISC-003・uuid でない id は 422・無い id と消した版は 404 NOT_FOUND（欄なし）・版もお知らせも増えない", async () => {
    await reset();
    const first = liveOf(await publishNow());
    const second = liveOf(await releaseWith("Stripe"));
    const live = await revert(String(second["id"]));
    expect([live.r.status, live.j.code]).toEqual([409, "E-DISC-005"]);
    expect((await revert(String(first["id"]))).r.status).toBe(200);
    const before = [await versionRows(), await noticeCount()];
    const again = await revert(String(first["id"]));
    expect([again.r.status, again.j.code]).toEqual([409, "E-DISC-003"]);
    expect((await revert("not-a-uuid")).r.status).toBe(422);
    await t.f.admin.query("update disclosure_versions set deleted_at = now() where id = $1", [second["id"]]);
    for (const x of [await revert(NIL), await revert(String(second["id"]))]) {
      expect([x.r.status, x.j.code]).toEqual([404, "NOT_FOUND"]);
      expect(x.j.details).toBeUndefined();
    }
    expect([await versionRows(), await noticeCount()]).toEqual(before);
  });

  it("K2026-API-017 同時に 2 本戻す：200 と 409 E-DISC-003 が 1 つずつ・お知らせは 1 つ・版は 1 行だけ増える", async () => {
    await reset();
    const first = liveOf(await publishNow());
    await releaseWith("Stripe");
    const before = [await noticeCount(), await versionRows()];
    const id = String(first["id"]);
    const [x, y] = await Promise.all([revert(id), revert(id, ops2)]);
    expect([x.r.status, y.r.status].sort()).toEqual([200, 409]);
    expect([x.j.code, y.j.code].filter(Boolean)).toEqual(["E-DISC-003"]);
    expect([await noticeCount(), await versionRows()]).toEqual([before[0]! + 1, before[1]! + 1]);
  });
});

describe("K-2026 サブプロセッサ", () => {
  it("K2026-API-018 最初の版を出す前：過去の日でも 200・5 欄が送った値・announced_at null・お知らせは増えない・記録 subprocessor.add＋1（payload は name と effective_from）・下書きは第 1 版のまま", async () => {
    await reset();
    const before = [await noticeCount(), await audits("subprocessor.add")];
    const body = sub("Supabase", "2026-07-01", { purpose: "DB・認証・ストレージ", region: "東京" });
    const { r, j } = await addSub(body);
    expect(r.status, JSON.stringify(j)).toBe(200);
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(DATA_KEYS);
    const rows = d["subprocessors"] as Row[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(SUB_KEYS);
    expect(rows[0]).toMatchObject({ ...body, announced_at: null });
    expect([await noticeCount(), await audits("subprocessor.add")]).toEqual([before[0], before[1]! + 1]);
    expect([draftOf(d)!["version"], draftOf(d)!["summary"]]).toEqual([1, FIRST_SUMMARY]);
    const ev = await t.row<{ payload: Row }>(
      "select payload from ops_audit_events where action = 'subprocessor.add' and target_id = $1",
      [rows[0]!["id"]],
    );
    expect(ev!.payload).toEqual({ name: "Supabase", effective_from: "2026-07-01" });
    // 最初の版を出すと、この行も知らせた事になる
    const after = await publishNow();
    expect(near((after["subprocessors"] as Row[])[0]!["announced_at"])).toBe(true);
  });

  it("K2026-API-019 足す時の日の境：公開中の版が在る時、今日＋設定の日数は 200（お知らせはまだ出ない）・1 日足りないと 409 E-DISC-006 で何も増えない", async () => {
    await reset();
    await publishNow();
    const days = Number((await data())["notice_days"]);
    const before = [await subRows(), await noticeCount()];
    const short = await addSub(sub("29 日の会社", await day(days - 1)));
    expect([short.r.status, short.j.code]).toEqual([409, "E-DISC-006"]);
    expect([await subRows(), await noticeCount()]).toEqual(before);
    const ok = await addSub(sub("30 日の会社", await day(days)));
    expect(ok.r.status, JSON.stringify(ok.j)).toBe(200);
    expect(((ok.j.data as Row)["subprocessors"] as Row[])[0]!["announced_at"]).toBeNull();
    expect([await subRows(), await noticeCount()]).toEqual([before[0]! + 1, before[1]]);
  });

  it("K2026-API-020 出す時の日の境：足した後に日が過ぎて日数が足りなくなった行が在ると、出す口は 409 E-DISC-006（detail.names にその名前）で何も出ない。同じ名前で日を入れ直すと行は増えずに日だけ替わり、出せる", async () => {
    await reset();
    await publishNow();
    const days = Number((await data())["notice_days"]);
    expect((await addSub(sub("Stripe", await day(days)))).r.status).toBe(200);
    await t.f.admin.query("update subprocessors set effective_from = $1 where tenant_id = $2", [
      await day(days - 1),
      OPS_TENANT,
    ]);
    const before = [await versionRows(), await noticeCount()];
    const blocked = await publish({ content_hash: draftOf(await data())!["content_hash"] });
    expect([blocked.r.status, blocked.j.code, blocked.j.detail]).toEqual([409, "E-DISC-006", { names: ["Stripe"] }]);
    expect([await versionRows(), await noticeCount()]).toEqual(before);
    const later = await day(days + 10);
    const again = await addSub(sub(" ｓｔｒｉｐｅ ", later, { purpose: "カード決済（直した）" }));
    expect(again.r.status, JSON.stringify(again.j)).toBe(200);
    const rows = (again.j.data as Row)["subprocessors"] as Row[];
    expect(rows.map((s) => [s["effective_from"], s["purpose"], s["announced_at"]])).toEqual([
      [later, "カード決済（直した）", null],
    ]);
    expect(await subRows()).toBe(1);
    expect(shape((await publishNow())["versions"] as Row[])).toEqual([
      ["live", 2],
      ["old", 1],
    ]);
  });

  it("K2026-API-021 同じ名前（もう知らせた行）：全角・大文字・前後の空白が違うだけの名前は 409 E-DISC-007・行は 1 つのまま", async () => {
    await reset();
    await addSub(sub("Stripe", "2026-07-01"));
    await publishNow();
    for (const name of ["stripe", "  STRIPE ", "Ｓｔｒｉｐｅ"]) {
      const { r, j } = await addSub(sub(name, await day(400)));
      expect([r.status, j.code], name).toEqual([409, "E-DISC-007"]);
    }
    expect(await subRows()).toBe(1);
  });

  it("K2026-API-022 形の誤り：5 つの欄（無い・空・長すぎ）・data_kinds（0 個・21 個・空の字・並びでない）・日の形・知らない欄は 422・行は増えない", async () => {
    await reset();
    const ok = sub("形の会社", "2026-07-01");
    const without = (k: string): Row => Object.fromEntries(Object.entries(ok).filter(([key]) => key !== k));
    const bad: unknown[] = [
      ...["name", "purpose", "region", "data_kinds", "effective_from"].map(without),
      { ...ok, name: "" },
      { ...ok, name: "あ".repeat(101) },
      { ...ok, purpose: "" },
      { ...ok, purpose: "あ".repeat(201) },
      { ...ok, region: "" },
      { ...ok, region: "あ".repeat(51) },
      { ...ok, data_kinds: [] },
      { ...ok, data_kinds: Array(21).fill("x") },
      { ...ok, data_kinds: [""] },
      { ...ok, data_kinds: "請求先" },
      { ...ok, effective_from: "2027/01/15" },
      { ...ok, effective_from: "" },
      { ...ok, extra: 1 },
    ];
    for (const body of bad) {
      const { r, j } = await addSub(body);
      expect([r.status, j.code], JSON.stringify(body).slice(0, 80)).toEqual([422, "VALIDATION_ERROR"]);
    }
    expect(await subRows()).toBe(0);
  });

  it("K2026-API-023 無い日：2027-02-30 は 422・details の欄が effective_from・行は増えない", async () => {
    await reset();
    const { r, j } = await addSub(sub("無い日の会社", "2027-02-30"));
    expect([r.status, j.code]).toEqual([422, "VALIDATION_ERROR"]);
    expect(JSON.stringify(j.details)).toContain("effective_from");
    expect(await subRows()).toBe(0);
  });

  it("K2026-API-024 並び：足した順（有効になる日・名前の順ではない）", async () => {
    await reset();
    for (const [name, from] of [
      ["Vercel", "2026-09-01"],
      ["Resend", "2026-07-01"],
      ["Railway", "2026-08-01"],
    ] as const)
      expect((await addSub(sub(name, from))).r.status).toBe(200);
    expect(((await data())["subprocessors"] as Row[]).map((s) => s["name"])).toEqual(["Vercel", "Resend", "Railway"]);
  });

  it("K2026-API-025 同じ名前を同時に 2 本足す：どちらも 200（後の 1 本は入れ直し）・行は 1 つだけ", async () => {
    await reset();
    const [x, y] = await Promise.all([
      addSub(sub("Cloudflare", "2026-07-01")),
      addSub(sub("cloudflare", "2026-07-02"), ops2),
    ]);
    expect([x.r.status, y.r.status]).toEqual([200, 200]);
    expect(await subRows()).toBe(1);
  });

  it("K2026-API-030 何日前に知らせるか：設定の行 notice_days を 10 にすると、読む口の notice_days が 10 になり、今日＋10 日は足せて今日＋9 日は 409 E-DISC-006", async () => {
    await reset();
    await publishNow();
    const was = await t.n("select notice_days as n from disclosure_settings where tenant_id = $1", [OPS_TENANT]);
    await t.f.admin.query("update disclosure_settings set notice_days = 10 where tenant_id = $1", [OPS_TENANT]);
    try {
      expect((await data())["notice_days"]).toBe(10);
      const short = await addSub(sub("9 日の会社", await day(9)));
      expect([short.r.status, short.j.code]).toEqual([409, "E-DISC-006"]);
      expect((await addSub(sub("10 日の会社", await day(10)))).r.status).toBe(200);
    } finally {
      await t.f.admin.query("update disclosure_settings set notice_days = $1 where tenant_id = $2", [was, OPS_TENANT]);
    }
  });
});

describe("K-2026 守り（DB）", () => {
  it("K2026-API-028 会社の人の文脈：3 つの表の select は 0 行・insert は 42501・運営の文脈でない接続から 4 つの関数は 42501", async () => {
    await reset();
    await addSub(sub("守りの会社", "2026-07-01"));
    await publishNow();
    const ctx = memberCtx(a.admin);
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
    const count = (table: string) =>
      withTenant(t.f.pool, ctx, async (cl) => Number((await cl.query(`select count(*) as n from ${table}`)).rows[0].n));
    expect([
      await count("disclosure_versions"),
      await count("subprocessors"),
      await count("disclosure_settings"),
    ]).toEqual([0, 0, 0]);
    expect(await state("insert into disclosure_versions (tenant_id, version) values ($1, 99)", [OPS_TENANT])).toBe(
      "42501",
    );
    expect(await state("insert into subprocessors (tenant_id, name) values ($1, '外から')", [OPS_TENANT])).toBe(
      "42501",
    );
    expect(await state("insert into disclosure_settings (tenant_id, notice_days) values ($1, 1)", [OPS_TENANT])).toBe(
      "42501",
    );
    const s = JSON.stringify({ generated_at: "2026-12-01T00:00:00Z", sections: [] });
    for (const [sql, params] of [
      ["select app.ops_disclosure($1::jsonb)", [s]],
      ["select app.ops_disclosure_publish($1::jsonb, $2)", [s, "0".repeat(64)]],
      ["select app.ops_disclosure_revert($1::jsonb, $2::uuid)", [s, NIL]],
      ["select app.ops_subprocessor_add($1::jsonb, $2::jsonb)", [s, JSON.stringify({ name: "外" })]],
    ] as const)
      expect(await state(sql, [...params]), sql).toBe("42501");
  });
});
