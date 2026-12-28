// K-2026 運営の開示資料：口 5 本（getOpsDisclosure・GET /api/v1/ops/disclosure／putOpsDisclosureDraft・PUT /api/v1/ops/disclosure/draft／
//   publishOpsDisclosure・POST /api/v1/ops/disclosure/versions/:id/publish／revertOpsDisclosure・POST …/versions/:id/revert／
//   addOpsSubprocessor・POST /api/v1/ops/disclosure/subprocessors）と DB の関数 5 つ（20261227202600_ops_disclosure_base.sql）。
//   テストの名前の頭の行 ID（K2026-API-…）は 11_tickets/K-2026.md の行の表に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   版とサブプロセッサの行（運営の会社の disclosure_versions・subprocessors）は共用の DB の物なので、beforeAll で写しを取って消し、afterAll で元に戻す（G-10）。
//   運営の記録（ops_audit_events）は追記専用なので消さず、前の数との差で数える。この回が出したお知らせ（notices）は afterAll で消す。
//   土台は ops-act.harness.ts（K-969：会社・人・運営の人・本人確認の取り直し・関数を呼べなくする）
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { Person } from "../fixture.js";
import { STEP, startOpsAct, type OpsAct } from "./ops-act.harness.js";
import { OPS_TENANT } from "./ops-ws.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsAct["ws"]>>;
const PATH = "/ops/disclosure";
const DRAFT = "/ops/disclosure/draft";
const SUBS = "/ops/disclosure/subprocessors";
const DATA_KEYS = ["can_edit", "draft", "subprocessors", "today", "versions"];
const VERSION_KEYS = [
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

let t: OpsAct;
let ops: Person;
let ops2: Person;
let reader: Person;
let a: Ws;
let b: Ws;
let savedVersions: unknown[] = [];
let savedSubs: unknown[] = [];
let startedAt = "";
let opsNo = 0;

beforeAll(async () => {
  t = await startOpsAct("k2026", ["ops-disclosure", "notices-read"]);
  startedAt = (await t.row<{ now: string }>("select now()::text as now"))!.now;
  ops2 = await t.ops("知らせる佐野", ["notice"]);
  reader = await t.ops("受付", ["inquiry"]);
  a = await t.ws("開示 A");
  b = await t.ws("開示 B");
  savedVersions = (await t.f.admin.query("select to_jsonb(d) as j from disclosure_versions d")).rows.map((r) => r.j);
  savedSubs = (await t.f.admin.query("select to_jsonb(s) as j from subprocessors s")).rows.map((r) => r.j);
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
    "delete from notices where tenant_id = $1 and created_at >= $2::timestamptz and (title like '開示資料を第%' or title like 'サブプロセッサを足します%')",
    [OPS_TENANT, startedAt],
  );
  for (const j of savedVersions)
    await t.f.admin.query(
      "insert into disclosure_versions select * from jsonb_populate_record(null::disclosure_versions, $1::jsonb)",
      [JSON.stringify(j)],
    );
  for (const j of savedSubs)
    await t.f.admin.query(
      "insert into subprocessors select * from jsonb_populate_record(null::subprocessors, $1::jsonb)",
      [JSON.stringify(j)],
    );
  await t.close();
});

/** 版とサブプロセッサを 0 行に戻す */
async function reset(): Promise<void> {
  await t.f.admin.query("delete from disclosure_versions where tenant_id = $1", [OPS_TENANT]);
  await t.f.admin.query("delete from subprocessors where tenant_id = $1", [OPS_TENANT]);
}
type Call = { r: Response; j: Row & { data?: unknown; code?: unknown; details?: unknown; detail?: unknown } };
const call = async (
  who: Person | null,
  method: string,
  path: string,
  body?: unknown,
  step: number | null = null,
): Promise<Call> => {
  const r = await t.act(who, method, path, body, step === null ? {} : { stepUpAgoSec: step });
  return { r, j: (await t.json(r)) as Call["j"] };
};
const get = (who: Person | null = ops) => call(who, "GET", PATH);
const data = async (who: Person = ops): Promise<Row> => (await get(who)).j.data as Row;
const versions = async (): Promise<Row[]> => (await data())["versions"] as Row[];
const draftOf = async (): Promise<Row | null> => (await data())["draft"] as Row | null;
const putDraft = (body: unknown, who: Person | null = ops) => call(who, "PUT", DRAFT, body);
const publish = (id: string, body: unknown, o: { who?: Person | null; step?: number | null } = {}) =>
  call(o.who === undefined ? ops : o.who, "POST", `${PATH}/versions/${id}/publish`, body, o.step === undefined ? STEP : o.step);
const revert = (id: string, o: { who?: Person | null; step?: number | null } = {}) =>
  call(o.who === undefined ? ops : o.who, "POST", `${PATH}/versions/${id}/revert`, {}, o.step === undefined ? STEP : o.step);
const addSub = (body: unknown, o: { who?: Person | null; step?: number | null } = {}) =>
  call(o.who === undefined ? ops : o.who, "POST", SUBS, body, o.step === undefined ? STEP : o.step);

/** 下書きを入れて出す（準備）。出した版の id を返す */
async function release(summary: string, body: string): Promise<string> {
  const d = await putDraft({ summary, body, rev: 0 });
  expect(d.r.status, JSON.stringify(d.j)).toBe(200);
  const draft = (d.j.data as Row)["draft"] as Row;
  const p = await publish(String(draft["id"]), { rev: draft["rev"] });
  expect(p.r.status, JSON.stringify(p.j)).toBe(200);
  return String(draft["id"]);
}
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
const audits = (action: string) => t.n("select count(*) as n from ops_audit_events where action = $1", [action]);
const noticeCount = () =>
  t.n(
    "select count(*) as n from notices where tenant_id = $1 and created_at >= $2::timestamptz and (title like '開示資料を第%' or title like 'サブプロセッサを足します%')",
    [OPS_TENANT, startedAt],
  );
const versionRows = () => t.n("select count(*) as n from disclosure_versions where tenant_id = $1", [OPS_TENANT]);
const subRows = () => t.n("select count(*) as n from subprocessors where tenant_id = $1", [OPS_TENANT]);
const noticesOf = async (who: Person): Promise<Row[]> => {
  const r = await t.act(who, "GET", "/notices");
  return ((await t.json(r)).data as Row[]) ?? [];
};
const near = (iso: unknown): boolean => Math.abs(Date.parse(String(iso)) - Date.now()) < 60_000;
const sha = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");
const ctxOf = (p: Person, role: TenantContext["role"] = "member"): TenantContext => ({
  tenantId: p.tenantId,
  userId: p.id,
  role,
  stepUpAt: null,
});

describe("K-2026 読む", () => {
  it("K2026-API-001 版もサブプロセッサも無い：200・no-store・5 欄・versions []・draft null・subprocessors []・today は日本の暦の今日", async () => {
    await reset();
    const { r, j } = await get();
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(DATA_KEYS);
    expect([d["versions"], d["draft"], d["subprocessors"]]).toEqual([[], null, []]);
    expect(d["today"]).toBe(await day(0));
  });

  it("K2026-API-002 直せるか：notice を持つ人は can_edit true・持たない運営の人も 200 で can_edit false", async () => {
    expect((await data())["can_edit"]).toBe(true);
    const { r, j } = await get(reader);
    expect(r.status).toBe(200);
    expect((j.data as Row)["can_edit"]).toBe(false);
  });

  it("K2026-API-003 入口：ログインなしは 5 本とも 401・会社の管理者は 5 本とも 403・行もお知らせも増えない", async () => {
    await reset();
    const before = [await versionRows(), await subRows(), await noticeCount()];
    const future = await day(40);
    for (const [who, status] of [
      [null, 401],
      [a.admin, 403],
    ] as const) {
      expect((await get(who)).r.status).toBe(status);
      expect((await putDraft({ summary: "入口", body: "入口の文", rev: 0 }, who)).r.status).toBe(status);
      expect((await publish(NIL, { rev: 1 }, { who })).r.status).toBe(status);
      expect((await revert(NIL, { who })).r.status).toBe(status);
      expect((await addSub(sub("入口の会社", future), { who })).r.status).toBe(status);
    }
    expect([await versionRows(), await subRows(), await noticeCount()]).toEqual(before);
  });

  it("K2026-API-004 できること：notice を持たない運営の人は書く 4 本が 403 FORBIDDEN（本人確認は取り直してある）・行も記録も増えない", async () => {
    await reset();
    const id = await release("できること", "できることの文 1");
    const before = [await versionRows(), await subRows(), await audits("disclosure.draft")];
    const x = [
      await putDraft({ summary: "持たない", body: "持たない人の文", rev: 0 }, reader),
      await publish(id, { rev: 1 }, { who: reader }),
      await revert(id, { who: reader }),
      await addSub(sub("持たない会社", await day(40)), { who: reader }),
    ];
    expect(x.map((y) => [y.r.status, y.j.code])).toEqual(Array(4).fill([403, "FORBIDDEN"]));
    expect([await versionRows(), await subRows(), await audits("disclosure.draft")]).toEqual(before);
  });

  it("K2026-API-031 読む関数が使えない：503 E-PAGE-003・版の字を返さない", async () => {
    await reset();
    await release("読めない時の版", "読めない時の文");
    const restore = await t.breakFn("app.ops_disclosure()");
    try {
      const { r, j } = await get();
      expect([r.status, j.code]).toEqual([503, "E-PAGE-003"]);
      expect(JSON.stringify(j)).not.toContain("読めない時の版");
    } finally {
      await restore();
    }
  });
});

describe("K-2026 下書き", () => {
  it("K2026-API-005 最初の下書き：200・draft は版 1・rev 1・送った字・versions は下書きの 1 行・content_hash は文の sha256", async () => {
    await reset();
    const { r, j } = await putDraft({ summary: "最初の版", body: "開示資料の文 1", rev: 0 });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(DATA_KEYS);
    const draft = d["draft"] as Row;
    expect([draft["version"], draft["rev"], draft["summary"], draft["body"]]).toEqual([1, 1, "最初の版", "開示資料の文 1"]);
    const rows = d["versions"] as Row[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(VERSION_KEYS);
    expect([rows[0]!["state"], rows[0]!["version"], rows[0]!["released_at"], rows[0]!["noticed_at"]]).toEqual([
      "draft",
      1,
      null,
      null,
    ]);
    expect(near(rows[0]!["generated_at"])).toBe(true);
    const db = await t.row<{ h: string }>("select content_hash as h from disclosure_versions where id = $1", [draft["id"]]);
    expect(db!.h).toBe(sha("開示資料の文 1"));
  });

  it("K2026-API-006 下書きを直す：rev 1 で別の文 → rev 2・版は 1 のまま・行は 1 つ", async () => {
    await reset();
    await putDraft({ summary: "直す前", body: "直す前の文", rev: 0 });
    const { r, j } = await putDraft({ summary: "直した後", body: "直した後の文", rev: 1 });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const draft = (j.data as Row)["draft"] as Row;
    expect([draft["version"], draft["rev"], draft["body"]]).toEqual([1, 2, "直した後の文"]);
    expect(await versionRows()).toBe(1);
  });

  it("K2026-API-007 取り合い：古い rev・下書きが在るのに rev 0・無いのに rev 1 は 409 E-DISC-004 と detail・下書きは前のまま", async () => {
    await reset();
    const none = await putDraft({ summary: "無いのに", body: "無いのに rev 1", rev: 1 });
    expect([none.r.status, none.j.code, none.j.detail]).toEqual([409, "E-DISC-004", { by_name: null, at: null }]);
    expect(await versionRows()).toBe(0);
    await putDraft({ summary: "先の人", body: "先の人の文", rev: 0 }, ops2);
    for (const rev of [0, 5]) {
      const x = await putDraft({ summary: "後の人", body: "後の人の文", rev });
      expect([x.r.status, x.j.code]).toEqual([409, "E-DISC-004"]);
      const detail = x.j.detail as Row;
      expect(String(detail["by_name"])).toContain("知らせる佐野");
      expect(near(detail["at"])).toBe(true);
    }
    expect((await draftOf())!["body"]).toBe("先の人の文");
  });

  it("K2026-API-008 形の誤り：summary・body（無い・空・空白だけ）・summary 201 字・body 100001 字・rev（負・字）・知らない欄は 422・下書きは増えない", async () => {
    await reset();
    const ok = { summary: "形", body: "形の文", rev: 0 };
    const bad: [string, unknown][] = [
      ["summary", { body: ok.body, rev: 0 }],
      ["summary", { ...ok, summary: "" }],
      ["summary", { ...ok, summary: "　 " }],
      ["summary", { ...ok, summary: "あ".repeat(201) }],
      ["body", { summary: ok.summary, rev: 0 }],
      ["body", { ...ok, body: "" }],
      ["body", { ...ok, body: " \n " }],
      ["body", { ...ok, body: "あ".repeat(100001) }],
      ["rev", { summary: ok.summary, body: ok.body }],
      ["rev", { ...ok, rev: -1 }],
      ["rev", { ...ok, rev: "1" }],
      ["extra", { ...ok, extra: 1 }],
    ];
    for (const [field, body] of bad) {
      const { r, j } = await putDraft(body);
      expect([r.status, j.code], JSON.stringify(body).slice(0, 80)).toEqual([422, "VALIDATION_ERROR"]);
      expect(JSON.stringify(j.details)).toContain(field);
    }
    expect(await versionRows()).toBe(0);
  });

  it("K2026-API-009 字はそのまま：全角の英数・絵文字・改行は送ったまま・前後の空白だけ落ちる", async () => {
    await reset();
    const text = "ＡＢＣ１２３ ｶﾅ\n2 行目 ①㈱\n最後の行";
    const { r, j } = await putDraft({ summary: "  全角の版  ", body: `\n  ${text}  \n`, rev: 0 });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const draft = (j.data as Row)["draft"] as Row;
    expect([draft["summary"], draft["body"]]).toEqual(["全角の版", text]);
  });

  it("K2026-API-010 公開中と同じ文：前後の空白だけ違う下書きは 409 E-DISC-003・下書きは無いまま・記録は増えない", async () => {
    await reset();
    await release("同じ文の元", "同じ中身の文");
    const before = await audits("disclosure.draft");
    const { r, j } = await putDraft({ summary: "同じ文", body: "  同じ中身の文\n", rev: 0 });
    expect([r.status, j.code]).toEqual([409, "E-DISC-003"]);
    expect(await draftOf()).toBeNull();
    expect(await audits("disclosure.draft")).toBe(before);
  });

  it("K2026-API-011 記録：下書きを入れると運営の記録に disclosure.draft が 1 行・対象は disclosure_versions・payload に文と何が変わったかの字が無い", async () => {
    await reset();
    const before = await audits("disclosure.draft");
    const { j } = await putDraft({ summary: "記録に出ない題", body: "記録に出ない文", rev: 0 });
    const id = ((j.data as Row)["draft"] as Row)["id"];
    expect(await audits("disclosure.draft")).toBe(before + 1);
    const ev = await t.row<{ target_type: string; payload: unknown }>(
      "select target_type, payload from ops_audit_events where action = 'disclosure.draft' and target_id = $1",
      [id],
    );
    expect(ev!.target_type).toBe("disclosure_versions");
    const payload = JSON.stringify(ev!.payload);
    expect(payload).not.toContain("記録に出ない題");
    expect(payload).not.toContain("記録に出ない文");
    expect(payload).toContain(sha("記録に出ない文"));
  });
});

describe("K-2026 出す", () => {
  it("K2026-API-012 最初の版を出す：200・先頭が live の版 1・released_at と noticed_at が今・出した人の名前・draft null", async () => {
    await reset();
    await putDraft({ summary: "第 1 版", body: "出す文 1", rev: 0 });
    const draft = (await draftOf())!;
    const { r, j } = await publish(String(draft["id"]), { rev: 1 });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const d = j.data as Row;
    const top = (d["versions"] as Row[])[0]!;
    expect([top["state"], top["version"], top["summary"]]).toEqual(["live", 1, "第 1 版"]);
    expect([near(top["released_at"]), near(top["noticed_at"])]).toEqual([true, true]);
    expect(String(top["released_by_name"])).toContain("知らせる高本");
    expect(d["draft"]).toBeNull();
  });

  it("K2026-API-013 2 つ目を出す：versions は [live 2, old 1]・live は 1 行だけ", async () => {
    await reset();
    await release("第 1 版", "2 つ目の前の文");
    await release("第 2 版", "2 つ目の文");
    expect((await versions()).map((v) => [v["state"], v["version"]])).toEqual([
      ["live", 2],
      ["old", 1],
    ]);
    expect(await t.n("select count(*) as n from disclosure_versions where state = 'live' and deleted_at is null")).toBe(1);
  });

  it("K2026-API-014 全社に届く：2 つの別の会社の人のお知らせの一覧に、題「開示資料を第 N 版に更新しました」・本文が何が変わったかのお知らせが 1 つずつ・行は release・published・全社向け", async () => {
    await reset();
    const summary = `${t.run} できる操作に決済 2 件を追加`;
    const id = await release(summary, "全社に届く文");
    const v = await t.row<{ notice_id: string; version: number }>(
      "select notice_id, version from disclosure_versions where id = $1",
      [id],
    );
    for (const who of [a.admin, b.admin]) {
      const hit = (await noticesOf(who)).filter((n) => n["id"] === v!.notice_id);
      expect(hit).toHaveLength(1);
      expect([hit[0]!["title"], hit[0]!["body"]]).toEqual([`開示資料を第 ${v!.version} 版に更新しました`, summary]);
    }
    const n = await t.row<{ kind_id: string; state: string; plans: unknown; tenants: unknown }>(
      "select kind_id, state, target_plan_ids as plans, target_tenant_ids as tenants from notices where id = $1",
      [v!.notice_id],
    );
    expect([n!.kind_id, n!.state, n!.plans, n!.tenants]).toEqual(["release", "published", null, null]);
  });

  it("K2026-API-015 記録と鈴：出すと運営の記録に disclosure.publish が 1 行（payload に version と notice_id）・会社の人の鈴は増えない", async () => {
    await reset();
    const bells = () =>
      t.n("select count(*) as n from notifications where tenant_id = any($1::uuid[])", [[a.tenantId, b.tenantId]]);
    const before = [await audits("disclosure.publish"), await bells()];
    const id = await release("記録の版", "記録の文");
    expect([await audits("disclosure.publish"), await bells()]).toEqual([before[0]! + 1, before[1]]);
    const ev = await t.row<{ payload: Row }>(
      "select payload from ops_audit_events where action = 'disclosure.publish' and target_id = $1",
      [id],
    );
    expect(Object.keys(ev!.payload).sort()).toEqual(["notice_id", "version"]);
  });

  it("K2026-API-016 本人確認：出す・戻す・足すは取り直していない・16 分前の取り直しで 403 STEP_UP_REQUIRED・何も変わらない。1 分前なら 200", async () => {
    await reset();
    const old = await release("本人確認の前の版", "本人確認の文 1");
    await release("本人確認の今の版", "本人確認の文 2");
    await putDraft({ summary: "本人確認の下書き", body: "本人確認の文 3", rev: 0 });
    const draft = (await draftOf())!;
    const before = [await noticeCount(), await subRows()];
    const future = await day(40);
    for (const step of [null, 16 * 60]) {
      const x = [
        await publish(String(draft["id"]), { rev: 1 }, { step }),
        await revert(old, { step }),
        await addSub(sub("本人確認の会社", future), { step }),
      ];
      expect(x.map((y) => [y.r.status, y.j.code])).toEqual(Array(3).fill([403, "STEP_UP_REQUIRED"]));
    }
    expect([await noticeCount(), await subRows()]).toEqual(before);
    expect((await draftOf())!["version"]).toBe(3);
    expect((await publish(String(draft["id"]), { rev: 1 }, { step: 60 })).r.status).toBe(200);
  });

  it("K2026-API-017 もう出した：出した版・前の版をもう一度出すと 409 E-DISC-005・お知らせは増えない", async () => {
    await reset();
    const first = await release("二重の 1", "二重の文 1");
    const second = await release("二重の 2", "二重の文 2");
    const before = await noticeCount();
    for (const id of [second, first]) {
      const { r, j } = await publish(id, { rev: 1 });
      expect([r.status, j.code]).toEqual([409, "E-DISC-005"]);
    }
    expect(await noticeCount()).toBe(before);
  });

  it("K2026-API-018 先に直された下書き：古い rev で出すと 409 E-DISC-004・detail.by_name が先に直した人・下書きのまま・お知らせは増えない", async () => {
    await reset();
    await putDraft({ summary: "読んだ時", body: "読んだ時の文", rev: 0 });
    const draft = (await draftOf())!;
    await putDraft({ summary: "先に直した", body: "先に直した文", rev: 1 }, ops2);
    const before = await noticeCount();
    const { r, j } = await publish(String(draft["id"]), { rev: 1 });
    expect([r.status, j.code]).toEqual([409, "E-DISC-004"]);
    expect(String((j.detail as Row)["by_name"])).toContain("知らせる佐野");
    expect((await versions())[0]!["state"]).toBe("draft");
    expect(await noticeCount()).toBe(before);
  });

  it("K2026-API-019 同時に 2 本：200 と 409 E-DISC-005 が 1 つずつ・お知らせは 1 つ・live は 1 行", async () => {
    await reset();
    await putDraft({ summary: "同時", body: "同時の文", rev: 0 });
    const id = String((await draftOf())!["id"]);
    const before = await noticeCount();
    const [x, y] = await Promise.all([publish(id, { rev: 1 }), publish(id, { rev: 1 }, { who: ops2 })]);
    expect([x.r.status, y.r.status].sort()).toEqual([200, 409]);
    expect([x.j.code, y.j.code].filter(Boolean)).toEqual(["E-DISC-005"]);
    expect(await noticeCount()).toBe(before + 1);
    expect(await t.n("select count(*) as n from disclosure_versions where state = 'live' and deleted_at is null")).toBe(1);
  });

  it("K2026-API-020 id と rev の形：uuid でない id・rev が無い・0 は 422／無い id・消した版の id は 404 NOT_FOUND（欄なし）", async () => {
    await reset();
    await putDraft({ summary: "消す版", body: "消す版の文", rev: 0 });
    const id = String((await draftOf())!["id"]);
    expect((await publish("not-a-uuid", { rev: 1 })).r.status).toBe(422);
    expect((await revert("not-a-uuid")).r.status).toBe(422);
    expect((await publish(id, {})).r.status).toBe(422);
    expect((await publish(id, { rev: 0 })).r.status).toBe(422);
    await t.f.admin.query("update disclosure_versions set deleted_at = now() where id = $1", [id]);
    for (const x of [await publish(NIL, { rev: 1 }), await revert(NIL), await publish(id, { rev: 1 }), await revert(id)]) {
      expect([x.r.status, x.j.code]).toEqual([404, "NOT_FOUND"]);
      expect(x.j.details).toBeUndefined();
    }
  });

  it("K2026-API-030 出す関数が使えない：503 E-PAGE-003・下書きのまま・お知らせも記録も増えない", async () => {
    await reset();
    await putDraft({ summary: "落ちる", body: "落ちる時の文", rev: 0 });
    const id = String((await draftOf())!["id"]);
    const before = [await noticeCount(), await audits("disclosure.publish")];
    const restore = await t.breakFn("app.ops_disclosure_publish(uuid, integer)");
    try {
      const { r, j } = await publish(id, { rev: 1 });
      expect([r.status, j.code]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restore();
    }
    expect((await versions())[0]!["state"]).toBe("draft");
    expect([await noticeCount(), await audits("disclosure.publish")]).toEqual(before);
  });

  it("K2026-API-033 止めている会社には届けない：止めた会社の人の一覧には出ず、止めていない会社には出る", async () => {
    await reset();
    const stopped = await t.ws("開示 止めた会社");
    await t.f.admin.query(
      `update tenants set stopped_at = now(), stop_on = ${TODAY_SQL}, stop_reason_key = 'unpaid' where id = $1`,
      [stopped.tenantId],
    );
    const id = await release("止めた会社の版", "止めた会社の文");
    const v = await t.row<{ notice_id: string }>("select notice_id from disclosure_versions where id = $1", [id]);
    const seen = async (who: Person) => (await noticesOf(who)).some((n) => n["id"] === v!.notice_id);
    expect([await seen(a.admin), await seen(stopped.admin)]).toEqual([true, false]);
  });

  it("K2026-API-034 会社の人が読む画面と PDF は別のチケット：会社の管理者の GET は 403・出した版の pdf_ref と dpa_ref は null のまま", async () => {
    await reset();
    const id = await release("会社の人には文だけ", "会社の人には届かない文");
    expect((await get(a.admin)).r.status).toBe(403);
    const v = await t.row<{ pdf_ref: string | null; dpa_ref: string | null }>(
      "select pdf_ref, dpa_ref from disclosure_versions where id = $1",
      [id],
    );
    expect([v!.pdf_ref, v!.dpa_ref]).toEqual([null, null]);
  });
});

describe("K-2026 前の版に戻す", () => {
  it("K2026-API-021 戻す：200・[live 3（第 1 版の中身に戻した・reverted_from 1）, old 2, old 1]・文とハッシュは版 1 と同じ・お知らせ＋1・記録 disclosure.revert＋1", async () => {
    await reset();
    const first = await release("第 1 版", "戻す先の文");
    await release("第 2 版", "今の文");
    const before = [await noticeCount(), await audits("disclosure.revert")];
    const { r, j } = await revert(first);
    expect(r.status, JSON.stringify(j)).toBe(200);
    const rows = (j.data as Row)["versions"] as Row[];
    expect(rows.map((v) => [v["state"], v["version"]])).toEqual([
      ["live", 3],
      ["old", 2],
      ["old", 1],
    ]);
    expect([rows[0]!["summary"], rows[0]!["reverted_from"]]).toEqual(["第 1 版の中身に戻した", 1]);
    const db = await t.row<{ body: string; h: string }>(
      "select body, content_hash as h from disclosure_versions where id = $1",
      [rows[0]!["id"]],
    );
    expect([db!.body, db!.h]).toEqual(["戻す先の文", sha("戻す先の文")]);
    expect([await noticeCount(), await audits("disclosure.revert")]).toEqual([before[0]! + 1, before[1]! + 1]);
    const n = await t.row<{ body: string }>(
      "select n.body from notices n join disclosure_versions d on d.notice_id = n.id where d.id = $1",
      [rows[0]!["id"]],
    );
    expect(n!.body).toBe("第 1 版の中身に戻しました");
  });

  it("K2026-API-022 下書きが在る時に戻す：新しい公開中は版 3・下書きは版 4 に替わり rev と文は前のまま・その rev で出せる", async () => {
    await reset();
    const first = await release("第 1 版", "下書きつきの戻す先");
    await release("第 2 版", "下書きつきの今");
    await putDraft({ summary: "下書き", body: "残る下書きの文", rev: 0 });
    expect((await draftOf())!["version"]).toBe(3);
    expect((await revert(first)).r.status).toBe(200);
    const draft = (await draftOf())!;
    expect([draft["version"], draft["rev"], draft["body"]]).toEqual([4, 1, "残る下書きの文"]);
    expect((await versions()).map((v) => [v["state"], v["version"]]).slice(0, 2)).toEqual([
      ["draft", 4],
      ["live", 3],
    ]);
    expect((await publish(String(draft["id"]), { rev: 1 })).r.status).toBe(200);
    expect((await versions())[0]).toMatchObject({ state: "live", version: 4 });
  });

  it("K2026-API-023 戻せない：下書き・公開中は 409 E-DISC-005・戻した直後に同じ前の版へは 409 E-DISC-003・版もお知らせも増えない", async () => {
    await reset();
    const first = await release("第 1 版", "戻せない文 1");
    const second = await release("第 2 版", "戻せない文 2");
    await putDraft({ summary: "下書き", body: "戻せない文 3", rev: 0 });
    const draftId = String((await draftOf())!["id"]);
    for (const id of [draftId, second]) {
      const x = await revert(id);
      expect([x.r.status, x.j.code]).toEqual([409, "E-DISC-005"]);
    }
    expect((await revert(first)).r.status).toBe(200);
    const before = [await versionRows(), await noticeCount()];
    const again = await revert(first);
    expect([again.r.status, again.j.code]).toEqual([409, "E-DISC-003"]);
    expect([await versionRows(), await noticeCount()]).toEqual(before);
  });
});

describe("K-2026 サブプロセッサ", () => {
  it("K2026-API-024 最初の版を出す前：過去の日でも 200・5 欄が送った値・announced_at null・お知らせは増えない・記録 subprocessor.add＋1", async () => {
    await reset();
    const before = [await noticeCount(), await audits("subprocessor.add")];
    const body = sub(`${t.run} Supabase`, "2026-07-01", { purpose: "DB・認証・ストレージ", region: "東京" });
    const { r, j } = await addSub(body);
    expect(r.status, JSON.stringify(j)).toBe(200);
    const rows = (j.data as Row)["subprocessors"] as Row[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(SUB_KEYS);
    expect(rows[0]).toMatchObject({ ...body, announced_at: null });
    expect([await noticeCount(), await audits("subprocessor.add")]).toEqual([before[0], before[1]! + 1]);
  });

  it("K2026-API-025 30 日の境：公開中の版が在る時、今日＋30 日は 200 で全社にお知らせ・今日＋29 日は 409 E-DISC-006 で何も増えない", async () => {
    await reset();
    await release("境の版", "境の文");
    const before = [await subRows(), await noticeCount()];
    const short = await addSub(sub(`${t.run} 29 日`, await day(29)));
    expect([short.r.status, short.j.code]).toEqual([409, "E-DISC-006"]);
    expect([await subRows(), await noticeCount()]).toEqual(before);
    const name = `${t.run} 30 日`;
    const from = await day(30);
    const ok = await addSub(sub(name, from));
    expect(ok.r.status, JSON.stringify(ok.j)).toBe(200);
    const row = ((ok.j.data as Row)["subprocessors"] as Row[]).find((s) => s["name"] === name)!;
    expect(near(row["announced_at"])).toBe(true);
    expect([await subRows(), await noticeCount()]).toEqual([before[0]! + 1, before[1]! + 1]);
    const mine = (await noticesOf(a.admin)).filter((n) => String(n["title"]).includes(name));
    expect(mine).toHaveLength(1);
    const [y, m, d] = from.split("-").map(Number);
    expect(mine[0]!["title"]).toBe(`サブプロセッサを足します（${name}・${y}/${m}/${d} から）`);
    expect(mine[0]!["body"]).toBe("目的：カード決済／所在：米国／扱うデータ：請求先・カードの参照");
  });

  it("K2026-API-026 同じ名前：全角・大文字・前後の空白が違うだけの名前は 409 E-DISC-007・行は 1 つのまま", async () => {
    await reset();
    expect((await addSub(sub("Stripe", "2026-07-01"))).r.status).toBe(200);
    for (const name of ["stripe", "  STRIPE ", "Ｓｔｒｉｐｅ"]) {
      const { r, j } = await addSub(sub(name, "2026-07-01"));
      expect([r.status, j.code], name).toEqual([409, "E-DISC-007"]);
    }
    expect(await subRows()).toBe(1);
  });

  it("K2026-API-027 形の誤り：5 つの欄（無い・空・長すぎ）・data_kinds（0 個・21 個）・日の形・知らない欄は 422・行は増えない", async () => {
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

  it("K2026-API-028 無い日：2027-02-30 は 422・details の欄が effective_from・行は増えない", async () => {
    await reset();
    const { r, j } = await addSub(sub("無い日の会社", "2027-02-30"));
    expect([r.status, j.code]).toEqual([422, "VALIDATION_ERROR"]);
    expect(JSON.stringify(j.details)).toContain("effective_from");
    expect(await subRows()).toBe(0);
  });

  it("K2026-API-029 並び：有効になる日の古い順・同じ日は名前の順", async () => {
    await reset();
    for (const [name, from] of [
      ["Vercel", "2026-07-01"],
      ["Resend", "2026-09-01"],
      ["Railway", "2026-07-01"],
    ] as const)
      expect((await addSub(sub(name, from))).r.status).toBe(200);
    expect(((await data())["subprocessors"] as Row[]).map((s) => s["name"])).toEqual(["Railway", "Vercel", "Resend"]);
  });
});

describe("K-2026 守り（DB）", () => {
  it("K2026-API-032 会社の人の文脈：2 つの表の select は 0 行・insert は 42501・運営の文脈でない接続から 5 つの関数は 42501", async () => {
    await reset();
    await release("守りの版", "守りの文");
    await addSub(sub("守りの会社", await day(40)));
    const ctx = ctxOf(a.admin, "admin");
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
    expect([await count("disclosure_versions"), await count("subprocessors")]).toEqual([0, 0]);
    expect(await state("insert into disclosure_versions (tenant_id, version) values ($1, 99)", [OPS_TENANT])).toBe("42501");
    expect(await state("insert into subprocessors (tenant_id, name) values ($1, '外から')", [OPS_TENANT])).toBe("42501");
    for (const sql of [
      "select app.ops_disclosure()",
      `select app.ops_disclosure_draft_put('{"summary":"外","body":"外","rev":0}'::jsonb)`,
      `select app.ops_disclosure_publish('${NIL}'::uuid, 1)`,
      `select app.ops_disclosure_revert('${NIL}'::uuid)`,
      `select app.ops_subprocessor_add('{"name":"外"}'::jsonb)`,
    ])
      expect(await state(sql), sql).toBe("42501");
  });
});
