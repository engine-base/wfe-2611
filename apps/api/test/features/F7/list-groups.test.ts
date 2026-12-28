// K-2055「条件のまとまり」のうち、一覧の口 listTickets の欄 groups と、保存した見方の欄 groups の試験（口と DB）。行 ID（K2055-LST-…）は 11_tickets/K-2055.md の表と 1 対 1。
//   GET /api/v1/tickets?groups=<any か all>,<欄>:<値>[,…][;…]：any＝どれか 1 つ・all＝全部。まとまりどうしと、ほかの欄は AND。
//     欄：assignee_id・kind_id・stage_id・done・due_on（始め_終わり）・cf（項目:選択肢）。まとまり 4 つ・行 8 つまで。形の外は 422（欄 groups）・無い id は 0 件。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GROUPS_TEXT_MAX } from "../../../src/features/F4/ticket-list/groups.js";
import { checkFilters } from "../../../src/features/F7/saved-views/input.js";
import {
  fieldsOf,
  ids,
  jst,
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
  type World,
} from "./list.harness.js";

let f: Fixture;
beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

const make = (w: World, o: Parameters<typeof makeT>[2] = {}) => makeT(f, w, o);
const q = (groups: string, more = "") => `view=all&groups=${encodeURIComponent(groups)}${more}`;
const found = async (w: World, groups: string, more = "") => ids(await listOk(f, w.me, q(groups, more))).sort();
const sorted = (...xs: { id: string }[]) => xs.map((x) => x.id).sort();

describe("K-2055 条件のまとまり（一覧の口）", () => {
  it("K2055-LST-001 any はどれか 1 つ・all は全部：担当者か期限のどちらかが合う物／両方が合う物だけ", async () => {
    const w = await makeWorld(f);
    const soon = `${jst(1)}_${jst(3)}`;
    const mateSoon = await make(w, { assignee: w.mate, due: jst(2) });
    const mateLate = await make(w, { assignee: w.mate, due: jst(20) });
    const meSoon = await make(w, { due: jst(3) });
    await make(w, { due: jst(20) });
    const rows = `assignee_id:${w.mate.id},due_on:${soon}`;
    expect(await found(w, `any,${rows}`)).toEqual(sorted(mateSoon, mateLate, meSoon));
    expect(await found(w, `all,${rows}`)).toEqual(sorted(mateSoon));
  });

  it("K2055-LST-002 まとまりどうしとほかの欄は「かつ」：2 つのまとまりの両方に合い、done=false にも合う物だけ", async () => {
    const w = await makeWorld(f);
    const other = w.kinds.find((k) => k.id !== w.task.id)!;
    const hit = await make(w, { due: jst(2) });
    const kindOnly = await make(w, { due: jst(20) });
    const doneOne = await make(w, { due: jst(2) });
    await setStage(f, doneOne.id, "done");
    const wrongKind = await make(w, { due: jst(2) });
    await setCols(f, wrongKind.id, { kind_id: other.id });
    const g = `any,kind_id:${w.task.id};any,due_on:${jst(1)}_${jst(3)},assignee_id:${randomUUID()}`;
    expect(await found(w, g)).toEqual(sorted(hit, doneOne));
    expect(await found(w, g, "&done=false")).toEqual(sorted(hit));
    expect(await found(w, `any,kind_id:${w.task.id}`)).toContain(kindOnly.id);
  });

  it("K2055-LST-003 状態と追加項目の行：stage_id か done:false・追加項目の選択肢のどれかで当たる", async () => {
    const w = await makeWorld(f);
    const option = randomUUID();
    const field = (
      await f.admin.query<{ id: string }>(
        "insert into custom_fields (tenant_id, name, field_type, required, options) values ($1, '区分', 'select', false, $2::jsonb) returning id",
        [w.tenantId, JSON.stringify([{ id: option, name: "調べ", position: 1 }])],
      )
    ).rows[0]!.id;
    const open = await make(w);
    const done = await make(w);
    const doneStage = await setStage(f, done.id, "done");
    const tagged = await make(w);
    await setStage(f, tagged.id, "done");
    await f.admin.query(
      "insert into ticket_field_values (tenant_id, ticket_id, field_id, value) values ($1, $2, $3, $4::jsonb)",
      [w.tenantId, tagged.id, field, JSON.stringify(option)],
    );
    expect(await found(w, `any,done:false,cf:${field}:${option}`)).toEqual(sorted(open, tagged));
    expect(await found(w, `all,stage_id:${doneStage},cf:${field}:${option}`)).toEqual(sorted(tagged));
    expect(await found(w, `any,stage_id:${doneStage}`)).toEqual(sorted(done, tagged));
  });

  it("K2055-LST-004 木・ガント・日ごとの読み・続きの頁でも、平らな一覧と同じ集まりになる（数えるのもサーバー）", async () => {
    const w = await makeWorld(f);
    const a = await make(w, { due: jst(2) });
    const b = await make(w, { assignee: w.mate, due: jst(5) });
    await make(w, { due: jst(9) });
    const g = `any,assignee_id:${w.mate.id},due_on:${jst(2)}_${jst(2)}`;
    const want = sorted(a, b);
    expect(await found(w, g, "&tree=true")).toEqual(want);
    expect(await found(w, g, "&gantt=true")).toEqual(want);
    expect(await found(w, g, `&days_from=${jst(0)}`)).toEqual(want);
    expect((await readAll(f, w.me, q(g), 1)).sort()).toEqual(want);
    const tree = await listOk(f, w.me, q(g, "&tree=true"));
    expect((tree.meta as unknown as { tree: { total: number } }).tree.total).toBe(2);
  });

  it("K2055-LST-005 見える範囲は広がらない：any に何を書いても、見えないグループ・別の会社の物は出ない。無い id は 422 でなく 0 件", async () => {
    const w = await makeWorld(f);
    const other = await makeWorld(f, "OT");
    const seen = await make(w);
    const hidden = await make(w, { assignee: w.mate });
    await setCols(f, hidden.id, { scope_id: await outsideGroup(f, w) });
    await makeT(f, other);
    const all = `any,done:false,done:true,assignee_id:${w.mate.id},assignee_id:${other.me.id},kind_id:${other.task.id}`;
    expect(await found(w, all)).toEqual([seen.id]);
    expect(await found(w, `any,kind_id:${other.task.id},stage_id:${randomUUID()}`)).toEqual([]);
    expect(ids(await listOk(f, w.mate, `view=mine&groups=${encodeURIComponent("any,done:false")}`))).not.toContain(
      seen.id,
    );
  });

  it("K2055-LST-006 形の外は 422（欄 groups）：頭の言葉・知らない欄・uuid でない・行が無い／9 つ・まとまりが 5 つ・日付の誤り・始めが後・選択肢が 2 つ・長すぎる。空は指定なし", async () => {
    const w = await makeWorld(f);
    const row = `assignee_id:${w.me.id}`;
    const bad = [
      row,
      `or,${row}`,
      "any",
      "any,",
      `any,title:abc`,
      "any,assignee_id:me",
      "any,done:maybe",
      `any,${Array.from({ length: 9 }, () => row).join(",")}`,
      Array.from({ length: 5 }, () => `any,${row}`).join(";"),
      `any,${row};`,
      "any,due_on:2027-02-30_2027-03-01",
      "any,due_on:2027-03-02_2027-03-01",
      "any,due_on:2027-03-02",
      `any,cf:${randomUUID()}`,
      `any,cf:${randomUUID()}:${randomUUID()}:${randomUUID()}`,
      "x".repeat(GROUPS_TEXT_MAX + 1),
    ];
    for (const g of bad) {
      const r = await list(f, w.me, q(g));
      expect(r.status, g.slice(-60)).toBe(422);
      expect(await fieldsOf(r), g.slice(-60)).toContain("groups");
    }
    const t = await make(w);
    expect(await found(w, "")).toEqual([t.id]);
  });
});

describe("K-2055 条件のまとまり（保存した見方の値）", () => {
  const cfRow = () => `cf:${randomUUID()}:${randomUUID()}`;
  const group = (rows: number) => ["any", ...Array.from({ length: rows }, cfRow)].join(",");
  const filters = (groups: unknown) => ({ v: 1, view: "all", params: { groups, done: "false" } });

  it("K2055-LST-007 上限いっぱい（まとまり 4 つ × 行 8 つ・2479 字）まで保存でき、形の外・長すぎる・文字でない値は E-VWS-007。groups の無い前の条件は前のまま通る", () => {
    const full = Array.from({ length: 4 }, () => group(8)).join(";");
    expect([full.length, GROUPS_TEXT_MAX]).toEqual([2479, 2479]);
    expect(checkFilters(filters(full))).toBeNull();
    expect(checkFilters(filters(""))).toBeNull();
    expect(checkFilters({ v: 1, view: "mine", params: { done: "false" } })).toBeNull();
    for (const bad of [`${full};${group(1)}`, group(9), "x".repeat(600), "any", 1, true, { a: "b" }]) {
      const r = checkFilters(filters(bad));
      expect((r?.body as { code?: string } | undefined)?.code, String(bad).slice(0, 40)).toBe("E-VWS-007");
    }
  });
});
