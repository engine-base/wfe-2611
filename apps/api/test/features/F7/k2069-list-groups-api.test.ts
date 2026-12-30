// K-2069「一覧を状態・担当でまとめる」の口の試験（listTickets の group_by・本物の Postgres）。行 ID（K2069-API-…）は 11_tickets/K-2069.md の表の行と 1 対 1。
//   土台は K-472 の list.harness.ts
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addApproval,
  expectUnreadableCursor,
  fieldsOf,
  ids,
  list,
  listOk,
  make,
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

interface Meta {
  next_cursor: string | null;
  groups?: { id: string | null; name: string | null; count: number }[];
  tree?: { total: number; context_total: number };
}
let f: Fixture;
const L = (w: World, query: string) => listOk(f, w.me, query);
const metaOf = (p: Page) => p.meta as unknown as Meta;
async function due(w: World, day: string | null, o: Parameters<typeof make>[2] = {}): Promise<string> {
  const t = await make(f, w, o);
  await setCols(f, t.id, { due_on: day, start_on: null }); // 開始日は作った日が入る（K-1605）。期限より後にならないよう空にする
  return t.id;
}

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("一覧の表のまとめ方（group_by）", () => {
  it("K2069-API-002 状態ごと：段の並びの順・中は選んだ並び。行に group_id、meta.groups に名前と件数。見えないグループ・消した物は行にも件数にも入らない", async () => {
    const w = await makeWorld(f);
    const late = await due(w, "2027-02-20");
    const early = await due(w, "2027-02-10");
    const done = await due(w, "2027-02-01");
    await setStage(f, done, "done");
    await setCols(f, await due(w, "2027-02-02", { assignee: w.mate }), { scope_id: await outsideGroup(f, w) });
    await setCols(f, await due(w, "2027-02-03"), { deleted_at: "2026-11-01T00:00:00Z" });
    const p = await L(w, "view=all&sort=due_on&group_by=stage");
    expect(ids(p)).toEqual([early, late, done]);
    expect(p.data.map((r) => r["group_id"])).toEqual(p.data.map((r) => r.stage.id));
    const m = metaOf(p);
    expect(m.groups?.map((g) => g.count)).toEqual([2, 1]);
    expect(m.groups?.map((g) => g.name)).toEqual([p.data[0]!.stage.name, p.data[2]!.stage.name]);
    expect(m.tree).toEqual({ total: 3, context_total: 0 });
  });

  it("K2069-API-003 担当ごと：2 行ずつ読んでも、まとまりは 1 回ずつ続けて出て全部が 1 回ずつ。どの頁の groups も全部の分。担当者なしは最後。間に足されても読んだ行は 2 回出ない", async () => {
    const w = await makeWorld(f);
    for (const day of ["2027-02-01", "2027-02-03", "2027-02-05"]) await due(w, day);
    for (const day of ["2027-02-02", "2027-02-04"]) await due(w, day, { assignee: w.mate });
    const none = await due(w, "2027-01-01");
    await setCols(f, none, { assignee_member_id: null });
    const q = "view=all&sort=due_on&group_by=assignee";
    const whole = await L(w, q);
    expect(whole.data.at(-1)!.id).toBe(none);
    const seq = whole.data.map((r) => r["group_id"]);
    expect(seq.filter((g, i) => g !== seq[i - 1])).toHaveLength(3); // まとまりが切れて 2 回出ない
    expect(await readAll(f, w.me, q, 2)).toEqual(ids(whole));
    const one = await L(w, `${q}&limit=2`);
    expect(metaOf(one).groups).toEqual(metaOf(whole).groups);
    await due(w, "2026-12-01");
    const rest = await readAll(f, w.me, `${q}&cursor=${encodeURIComponent(one.meta.next_cursor!)}`, 50);
    expect(rest.filter((id) => ids(one).includes(id))).toEqual([]);
    for (const id of ids(whole).slice(2)) expect(rest).toContain(id);
  });

  it("K2069-API-004 自分に関わるもの（view=mine）では 1 回目に数の札が付き、0 件でも groups は空・数は返る", async () => {
    const w = await makeWorld(f);
    const empty = await L(w, "view=mine&group_by=stage");
    expect(empty.data).toEqual([]);
    expect(metaOf(empty).groups).toEqual([]);
    expect(empty.meta.counts).toMatchObject({ assigned: 0 });
    await due(w, "2027-02-01");
    expect((await L(w, "view=mine&group_by=stage")).meta.counts).toMatchObject({ assigned: 1 });
  });

  it("K2069-API-005 知らない値は 422 で欄は group_by。まとめ方や並びの違う鍵・ふつうの一覧の鍵は 409・E-LST-001。取引先の人・運営の人は 403・ログインなしは 401", async () => {
    const w = await makeWorld(f);
    const bad = await list(f, w.me, "view=all&group_by=client");
    expect(bad.status).toBe(422);
    expect(await fieldsOf(bad)).toEqual(["group_by"]);
    for (const day of ["2027-02-01", "2027-02-02"]) await due(w, day);
    const next = async (q: string) => encodeURIComponent((await L(w, `view=all&${q}&limit=1`)).meta.next_cursor!);
    const key = await next("group_by=stage&sort=due_on");
    for (const [q, cursor] of [
      ["group_by=assignee&sort=due_on", key],
      ["group_by=stage&sort=start_on", key],
      ["sort=due_on", key],
      ["group_by=stage&sort=due_on", await next("sort=due_on")],
    ] as const)
      await expectUnreadableCursor(await list(f, w.me, `view=all&${q}&cursor=${cursor}`), q);
    for (const role of ["client", "ops"] as const)
      expect((await f.req("GET", "/tickets?view=all&group_by=stage", { headers: f.as(w.me, role) })).status).toBe(403);
    expect((await f.req("GET", "/tickets?view=all&group_by=stage")).status).toBe(401);
  });

  it("K2069-API-006 グループごと：名前の順にまとまる。自分に見えないグループの物（承認するだけ）は、名前も id も出さずに最後の「なし」に入る", async () => {
    const w = await makeWorld(f);
    const seen = await due(w, "2027-02-01");
    const grp = await outsideGroup(f, w);
    const writer = await f.person(w.tenantId, grp, { name: "外の書く人", ticketAbility: "edit" });
    const hidden = await make(f, { ...w, me: writer }, { assignee: writer, scope: grp, by: writer });
    await addApproval(f, w, hidden.id, w.me, grp, writer);
    const p = await L(w, "view=mine&group_by=scope");
    expect(ids(p)).toEqual([seen, hidden.id]);
    expect(p.data.map((r) => r["group_id"])).toEqual([w.root, null]);
    expect(metaOf(p).groups?.map((g) => [g.id, g.count])).toEqual([
      [w.root, 1],
      [null, 1],
    ]);
    expect(JSON.stringify(metaOf(p).groups)).not.toContain(grp);
  });

  it("K2069-API-007 今週まで：数の札 week は、期限が今日から今週の日曜までの完了でない物。昨日・来週の月曜・完了は数えない。日曜は今日だけ", async () => {
    const w = await makeWorld(f);
    for (const day of ["2026-11-19", "2026-11-20", "2026-11-22", "2026-11-23"]) await due(w, day);
    await setStage(f, await due(w, "2026-11-21"), "done");
    const week = async () => (await L(w, "view=mine")).meta.counts?.week;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-20T03:00:00Z")); // 金曜
      expect(await week()).toBe(2);
      vi.setSystemTime(new Date("2026-11-22T14:59:00Z")); // 日本時間の日曜 23:59
      expect(await week()).toBe(1);
      vi.setSystemTime(new Date("2026-11-22T15:01:00Z")); // 日本時間の月曜
      expect(await week()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
