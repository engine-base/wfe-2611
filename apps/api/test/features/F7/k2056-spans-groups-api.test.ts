// K-2056「カレンダーの帯と週・ガントのまとめ方」のうち、一覧の口 listTickets の試験（口と DB・本物の Postgres）。
//   行 ID（K2056-API-…）は 11_tickets/K-2056.md の表の行と 1 対 1。土台は K-472 の list.harness.ts。
//
// 試験が決める形：
//   span_from・span_to：開始日〜期限が期間（両端を含む）に掛かる物。平らな一覧のまま（続きの鍵も使える）
//   span_days_from=<日>：その日から 42 日の、帯の 2 段に入る行と、日ごとの件数 meta.days。続きの鍵は無い
//   gantt=true＋gantt_group=assignee・milestone：期限のある行をまとまりの順に。行に group_id、meta に groups（全部のまとまりの件数と範囲）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  expectUnreadableCursor,
  fieldsOf,
  ids,
  list,
  listOk,
  make as makeT,
  makeWorld,
  outsideGroup,
  readAll,
  setCols,
  setStage,
  setupList,
  type Fixture,
  type Page,
  type World,
} from "./list.harness.js";

interface Head {
  id: string | null;
  name: string | null;
  count: number;
  start: string;
  end: string;
}
interface Meta {
  next_cursor: string | null;
  days?: { due_on: string; count: number }[];
  groups?: Head[];
  tree?: { total: number; context_total: number };
  period?: { from: string; to: string } | null;
}
let f: Fixture;
const L = (w: World, query: string) => listOk(f, w.me, query);
const metaOf = (p: Page) => p.meta as unknown as Meta;
const FROM = "2027-01-31";
async function at(
  w: World,
  start: string | null,
  due: string | null,
  o: Parameters<typeof makeT>[2] = {},
): Promise<string> {
  const t = await makeT(f, w, o);
  await setCols(f, t.id, { start_on: start, due_on: due });
  return t.id;
}
async function milestone(w: World, name: string): Promise<string> {
  const got = await f.admin.query<{ id: string }>(
    "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, $2, '2027-03-31', 10) returning id",
    [w.tenantId, name],
  );
  return got.rows[0]!.id;
}
/** 見えない物を 3 つ足す：見えないグループ・消した物・よその会社 */
async function hide(w: World, start: string, due: string): Promise<void> {
  const other = await makeWorld(f, "OT");
  await setCols(f, await at(w, start, due, { assignee: w.mate }), { scope_id: await outsideGroup(f, w) });
  await setCols(f, await at(w, start, due), { deleted_at: "2026-11-01T00:00:00Z" });
  await at(other, start, due);
}

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("開始日〜期限が期間に掛かる物（span_from・span_to）", () => {
  it("K2056-API-001 1 週間：月をまたいで続く物・週の両端に触れる物は入る。前の日に終わる物・次の日に始まる物・期限の無い物は入らない。開始日の無い物は期限の日で見る", async () => {
    const w = await makeWorld(f);
    const long = await at(w, "2026-12-01", "2027-04-01");
    const first = await at(w, "2027-01-20", "2027-02-07");
    const last = await at(w, "2027-02-13", "2027-02-20");
    const plain = await at(w, null, "2027-02-10");
    await at(w, "2027-01-20", "2027-02-06");
    await at(w, "2027-02-14", "2027-02-20");
    await at(w, null, "2027-02-14");
    await at(w, "2027-02-08", null);
    const got = await L(w, "view=all&sort=due_on&span_from=2027-02-07&span_to=2027-02-13&fields=start_on");
    expect(ids(got)).toEqual([first, plain, last, long]);
    expect(got.data[0]!["start_on"]).toBe("2027-01-20");
  });

  it("K2056-API-002 続きの鍵で全部が 1 回ずつ出る。ほかの欄（担当者・言葉）とは AND。見えない物は入らない・0 件は空の並び", async () => {
    const w = await makeWorld(f);
    const want: string[] = [];
    for (let i = 0; i < 5; i += 1) want.push(await at(w, "2027-02-01", `2027-02-1${i}`));
    const mate = await at(w, "2027-02-01", "2027-02-20", { assignee: w.mate, title: "料金表の文言" });
    await hide(w, "2027-02-01", "2027-02-12");
    const q = "view=all&sort=due_on&span_from=2027-02-07&span_to=2027-02-13";
    expect(await readAll(f, w.me, q, 2)).toEqual([...want, mate]);
    expect(ids(await L(w, `${q}&assignee_ids=${w.mate.id}`))).toEqual([mate]);
    expect(ids(await L(w, `${q}&q=${encodeURIComponent("料金表")}`))).toEqual([mate]);
    expect((await L(w, "view=all&span_from=2030-01-01&span_to=2030-01-07")).data).toEqual([]);
  });
});

describe("帯のための日ごとの読み（span_days_from）", () => {
  it("K2056-API-003 段に入る行だけを返し、日ごとの件数は掛かる物の全部。見えない物は行にも件数にも入らない・limit は見ない・続きの鍵は null・start_on を足せる", async () => {
    const w = await makeWorld(f);
    const a = await at(w, "2027-02-01", "2027-02-03");
    const b = await at(w, "2027-02-01", "2027-02-02");
    const c = await at(w, "2027-02-02", "2027-02-02");
    await hide(w, "2027-02-01", "2027-02-03");
    for (const extra of ["", "&limit=1"]) {
      const p = await L(w, `view=all&sort=due_on&fields=start_on&span_days_from=${FROM}${extra}`);
      expect(new Set(ids(p))).toEqual(new Set([a, b]));
      expect(ids(p)).not.toContain(c);
      expect(metaOf(p)).toEqual({
        next_cursor: null,
        days: [
          { due_on: "2027-02-01", count: 2 },
          { due_on: "2027-02-02", count: 3 },
          { due_on: "2027-02-03", count: 1 },
        ],
      });
      expect(p.data.find((r) => r.id === a)?.["start_on"]).toBe("2027-02-01");
    }
  });

  it("K2056-API-004 ほかの欄が件数にも効く（完了以外）。0 件は空の行と空の days。view=mine は 0 件でも数の札が付く", async () => {
    const w = await makeWorld(f);
    const empty = await L(w, `view=mine&span_days_from=${FROM}`);
    expect(empty.data).toEqual([]);
    expect(metaOf(empty).days).toEqual([]);
    expect(empty.meta.counts).toEqual({ overdue: 0, today: 0, week: 0, assigned: 0, ai: 0, approve: 0, handed: 0 });
    await at(w, "2027-02-01", "2027-02-01");
    await setStage(f, await at(w, "2027-02-01", "2027-02-01"), "done");
    const count = async (extra: string) =>
      metaOf(await L(w, `view=all&span_days_from=${FROM}${extra}`)).days?.[0]?.count;
    expect(await count("")).toBe(2);
    expect(await count("&done=false")).toBe(1);
  });
});

describe("ガントのまとめ方（gantt_group）", () => {
  it("K2056-API-005 担当者ごと：まとまりは一番早い開始の順・担当者なしは最後。行に group_id と span、meta.groups に名前・件数・範囲。期限の無い物・見えない物は入らない", async () => {
    const w = await makeWorld(f);
    const none = await at(w, "2027-02-01", "2027-02-02");
    await setCols(f, none, { assignee_member_id: null });
    const mine = await at(w, "2027-02-10", "2027-02-12");
    const mineLate = await at(w, null, "2027-02-20");
    const mate = await at(w, "2027-02-05", "2027-02-06", { assignee: w.mate });
    await at(w, "2027-02-01", null);
    await hide(w, "2027-02-01", "2027-02-03");
    const p = await L(w, "view=all&gantt=true&gantt_group=assignee");
    expect(ids(p)).toEqual([mate, mine, mineLate, none]);
    expect(p.data.map((r) => r["group_id"])).toEqual([w.mate.id, w.me.id, w.me.id, null]);
    expect(p.data[2]!["span"]).toEqual({ start: "2027-02-20", end: "2027-02-20" });
    expect(metaOf(p)).toEqual({
      next_cursor: null,
      tree: { total: 4, context_total: 0 },
      period: { from: "2027-02-01", to: "2027-02-20" },
      groups: [
        { id: w.mate.id, name: "山田", count: 1, start: "2027-02-05", end: "2027-02-06" },
        { id: w.me.id, name: "高本", count: 2, start: "2027-02-10", end: "2027-02-20" },
        { id: null, name: null, count: 1, start: "2027-02-01", end: "2027-02-02" },
      ],
    });
  });

  it("K2056-API-006 マイルストーンごと：1 行ずつ読んでも全部が 1 回ずつ同じ順で、どの頁の groups・件数・期間も全部の分の値。間に 1 件足されても、読んだ行は 2 回出ない", async () => {
    const w = await makeWorld(f);
    const m1 = await milestone(w, "初回の納品");
    const m2 = await milestone(w, "検収");
    const rows: string[] = [];
    for (const [m, start, due] of [
      [m2, "2027-02-01", "2027-02-03"],
      [m2, "2027-02-02", "2027-02-09"],
      [m1, "2027-02-04", "2027-02-05"],
      [null, "2027-01-01", "2027-01-05"],
    ] as const) {
      const id = await at(w, start, due);
      await setCols(f, id, { milestone_id: m });
      rows.push(id);
    }
    const q = "view=all&gantt=true&gantt_group=milestone";
    const whole = await L(w, q);
    expect(ids(whole)).toEqual(rows);
    expect(metaOf(whole).groups?.map((g) => [g.name, g.count])).toEqual([
      ["検収", 2],
      ["初回の納品", 1],
      [null, 1],
    ]);
    expect(await readAll(f, w.me, q, 1)).toEqual(rows);
    const one = await L(w, `${q}&limit=1`);
    const { next_cursor: _next, ...rest } = metaOf(one);
    const { next_cursor: _none, ...all } = metaOf(whole);
    expect(rest).toEqual(all);
    const extra = await at(w, "2027-01-20", "2027-01-21");
    await setCols(f, extra, { milestone_id: m2 });
    const after = await readAll(f, w.me, `${q}&cursor=${encodeURIComponent(one.meta.next_cursor!)}`, 50);
    expect(after).toEqual(rows.slice(1));
  });

  it("K2056-API-007 0 件は空の行・空の groups・period は null。gantt を付けない gantt_group は見ない（今までの一覧のまま）", async () => {
    const w = await makeWorld(f);
    const p = await L(w, "view=all&gantt=true&gantt_group=assignee");
    expect(p.data).toEqual([]);
    expect(metaOf(p)).toEqual({
      next_cursor: null,
      tree: { total: 0, context_total: 0 },
      period: null,
      groups: [],
    });
    const id = await at(w, null, null);
    const flat = await L(w, "view=all&gantt_group=assignee");
    expect(ids(flat)).toEqual([id]);
    expect(flat.meta).toEqual({ next_cursor: null });
  });
});

describe("断り", () => {
  const NEW = [`span_days_from=${FROM}`, "span_from=2027-02-07&span_to=2027-02-13", "gantt=true&gantt_group=assignee"];

  it("K2056-API-008 ゲスト（取引先の人）・運営の人は 403・ログインなしは 401", async () => {
    const w = await makeWorld(f);
    for (const q of NEW) {
      for (const role of ["client", "ops"] as const) {
        const r = await f.req("GET", `/tickets?view=all&${q}`, { headers: f.as(w.me, role) });
        expect(r.status, `${role} ${q}`).toBe(403);
      }
      expect((await f.req("GET", `/tickets?view=all&${q}`)).status, q).toBe(401);
    }
  });

  it("K2056-API-009 誤った入力は 422 で欄の名前つき。続きの鍵の取り違え（まとめ方が違う・帯の読みに付けた）は 409・E-LST-001", async () => {
    const w = await makeWorld(f);
    for (const [q, field] of [
      ["gantt=true&gantt_group=client", "gantt_group"],
      ["span_from=2027-02-30", "span_from"],
      ["span_to=あした", "span_to"],
      ["span_days_from=2027-13-01", "span_days_from"],
    ] as const) {
      const r = await list(f, w.me, `view=all&${encodeURI(q)}`);
      expect(r.status, q).toBe(422);
      expect(await fieldsOf(r), q).toEqual([field]);
    }
    for (let i = 0; i < 2; i += 1) await at(w, "2027-02-01", "2027-02-02");
    const next = async (q: string) => encodeURIComponent((await L(w, `view=all&${q}&limit=1`)).meta.next_cursor!);
    const group = await next("gantt=true&gantt_group=assignee");
    for (const [q, cursor] of [
      ["gantt=true&gantt_group=milestone", group],
      ["gantt=true", group],
      ["gantt=true&gantt_group=assignee", await next("gantt=true")],
      [`span_days_from=${FROM}`, await next("sort=updated_at")],
    ] as const)
      await expectUnreadableCursor(await list(f, w.me, `view=all&${q}&cursor=${cursor}`), q);
  });
});
