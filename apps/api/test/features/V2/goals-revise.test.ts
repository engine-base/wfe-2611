// K-2053「目標を改訂する・逆算の案で配る・終える・チケットの行き先を決める」の口の試験（本物の DB・本物の口の入口）。行 ID（K2053-API-030〜036）は 11_tickets/K-2053.md の行の表と 1 対 1。
//   getGoalRevision GET /goals/:id/revision・reviseGoal POST /goals/:id/revisions・applyGoalCascade POST /goals/:id/cascade・endGoal POST /goals/:id/end・moveGoalLinks POST /goals/:id/links
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import { NONE, goalWorld, jst, type GoalPeople, type P, type Row } from "./goals.world.js";

const g = goalWorld();
const { h, world, ok, refused, rootGoal, teamGoal, hand, childOf, revision, revise, answer } = g;
const cascade = (p: P, id: string, version: number) => h.call(p, "POST", `/goals/${id}/cascade`, { body: { version } });
const end = (p: P, id: string, version: number) => h.call(p, "POST", `/goals/${id}/end`, { body: { version } });
const links = (p: P, id: string, items: unknown) => h.call(p, "POST", `/goals/${id}/links`, { body: { items } });
const steps = (v: Row): unknown[][] => (v["cascade"] as Row[]).map((s) => [s["goal_id"], s["from"], s["to"]]);

/** 会社 100 → 受託開発 60（→ 田中 60・受けた）・鈴木 40（受けた） */
async function tree(w: GoalPeople): Promise<{ root: string; team: string; his: string; dev: string }> {
  const root = await rootGoal(w);
  await ok(
    hand(w.admin, root, [
      { key: `scope:${w.jd}`, value: 60 },
      { key: `member:${w.member.id}`, value: 40 },
    ]),
  );
  const team = await childOf(w.admin, root, `scope:${w.jd}`);
  const his = await childOf(w.admin, root, `member:${w.member.id}`);
  await ok(answer(w.member, his, "agree"));
  await ok(hand(w.boss, team, [{ key: `member:${w.dev.id}`, value: 60 }]));
  const dev = await childOf(w.boss, team, `member:${w.dev.id}`);
  await ok(answer(w.dev, dev, "agree"));
  return { root, team, his, dev };
}

describe("K-2053 目標を改訂する", () => {
  it("K2053-API-030 改訂：201 で版が 1 つ増え、前の版の数と理由と変えた人が残る。下の目標の数は変わらない。結んだチケットに「変わった」の印が付く", async () => {
    const w = await world();
    const { root, team, his } = await tree(w);
    const t = await g.ticket(w, w.admin, { title: "提案書" });
    await g.link(w, t, root, w.admin);
    expect(((await revision(w.admin, root))["tickets"] as Row[])[0]).toMatchObject({ id: t, changed: false });
    expect(
      await ok(revise(w.admin, root, 1, { target_value: 200, period_end: jst(30), reason: "市場が広い" }), 201),
    ).toEqual({ id: root, version: 2 });
    const v = await revision(w.admin, root);
    expect((v["versions"] as Row[]).map((x) => [x["version"], x["target_value"], x["reason"], x["by"]])).toEqual([
      [2, 200, "市場が広い", "高本 聖斗"],
      [1, 100, null, "高本 聖斗"],
    ]);
    expect((v["tickets"] as Row[])[0]).toMatchObject({ id: t, changed: true });
    expect(await g.db(team)).toMatchObject({ target: 60, version: 1 });
    expect(await g.db(his)).toMatchObject({ target: 40, version: 1 });
    expect(await h.audits(w.tenantId, "goal.revise")).toBe(1);
  });

  it("K2053-API-031 改訂できない時：古い版は E-GOAL-001・前の版と同じは E-GOAL-012・上から配られた数を受けた人が変えると E-GOAL-005（配った側は変えられる）・足してつないだ目標の単位を変えると E-GOAL-004・見えるだけの人は 403・負と逆の期は 422。版は増えない。同時に 2 本は 1 本だけ通る", async () => {
    const w = await world();
    const { root, team, dev } = await tree(w);
    await refused(revise(w.admin, root, 9, { target_value: 1 }), 409, "E-GOAL-001");
    await refused(revise(w.admin, root, 1, { target_value: 100 }), 409, "E-GOAL-012");
    await refused(revise(w.dev, dev, 1, { target_value: 1 }), 409, "E-GOAL-005");
    await refused(revise(w.admin, root, 1, { unit: "円" }), 409, "E-GOAL-004");
    await refused(revise(w.dev, team, 1, { target_value: 1 }), 403, "FORBIDDEN");
    for (const b of [
      { target_value: -1 },
      { period_start: jst(3), period_end: jst(1) },
      { period_end: "2026-02-30" },
      { title: "x" },
    ])
      expect((await revise(w.admin, root, 1, b)).status, JSON.stringify(b)).toBe(422);
    expect(await g.db(root)).toMatchObject({ target: 100, version: 1, versions: 1 });
    await ok(revise(w.boss, dev, 1, { target_value: 55 }), 201);
    expect(await g.db(dev)).toMatchObject({ target: 55, version: 2 });
    const both = await Promise.all([
      revise(w.admin, root, 1, { target_value: 110 }),
      revise(w.admin2, root, 1, { target_value: 120 }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await g.db(root)).toMatchObject({ version: 2, versions: 2 });
  });

  it("K2053-API-032 逆算の案：?target= を付けると、改訂の前に、今の割合のまま割り直した案が返る（合計がちょうど合う・下の下まで）。DB は何も変わらない。target が数でなければ 422。下に配っていない目標は案が空", async () => {
    const w = await world();
    const { root, team, his, dev } = await tree(w);
    expect(steps(await revision(w.admin, root))).toEqual([]);
    const v = await revision(w.admin, root, "?target=151");
    const to = new Map(steps(v).map(([id, , n]) => [id, Number(n)] as const));
    expect(v["target"]).toBe(151);
    expect(to.get(team)).toBe(91);
    expect(to.get(his)).toBe(60);
    expect(to.get(dev)).toBe(91);
    expect(await g.db(team)).toMatchObject({ target: 60 });
    for (const q of ["-1", "abc", "1e9"])
      expect((await h.call(w.admin, "GET", `/goals/${root}/revision?target=${q}`)).status, q).toBe(422);
    const alone = await g.goal(w.dev, { title: "自分", target_value: 5 });
    expect(steps(await revision(w.dev, alone, "?target=9"))).toEqual([]);
  });

  it("K2053-API-033 案で配る：グループはすぐ変わり、人は合意待ちになって今の数のまま。待っている間に読み直しても、もう一度配っても、案は動かない（待っている数を今の数として割る）。古い版は E-GOAL-001・見えるだけの人は 403", async () => {
    const w = await world();
    const { root, team, his, dev } = await tree(w);
    await ok(revise(w.admin, root, 1, { target_value: 200 }), 201);
    await refused(cascade(w.admin, root, 1), 409, "E-GOAL-001");
    await refused(cascade(w.dev, team, 1), 403, "FORBIDDEN");
    expect(await ok(cascade(w.admin, root, 2))).toEqual({ changed: 3, waiting: 2 });
    expect(await g.db(team)).toMatchObject({ target: 120, version: 2 });
    expect(await g.db(his)).toMatchObject({ target: 40, version: 1 });
    expect(await g.db(dev)).toMatchObject({ target: 60, version: 1 });
    expect(steps(await revision(w.admin, root))).toEqual([]);
    expect(await ok(cascade(w.admin, root, 2))).toEqual({ changed: 0, waiting: 0 });
    await ok(answer(w.member, his, "agree"));
    await ok(answer(w.dev, dev, "agree"));
    expect(await g.db(his)).toMatchObject({ target: 80, version: 2 });
    expect(await g.db(dev)).toMatchObject({ target: 120, version: 2 });
    expect(await g.row(w.admin, root)).toMatchObject({ allocated: 200, unallocated: 0 });
  });
});

describe("K-2053 目標を終える", () => {
  it("K2053-API-034 終える：その目標と、下へ配った目標がいっしょに終わる（消えずに版が読める）。終えていないチケットは「目標が決まっていない」に戻って前の目標を覚え、終えたチケットは結んだまま。受けた人は終えられない（E-GOAL-005）・見えるだけの人は 403・古い版は E-GOAL-001・2 回目は E-GOAL-007", async () => {
    const w = await world();
    const { root, team, his, dev } = await tree(w);
    const open = await g.ticket(w, w.dev, { title: "作る", scope: w.jd });
    const done = await g.ticket(w, w.dev, { title: "作った", scope: w.jd });
    await g.link(w, open, dev, w.dev);
    await g.link(w, done, dev, w.dev);
    await g.complete(done);
    await refused(end(w.dev, dev, 1), 409, "E-GOAL-005");
    await refused(end(w.admin, root, 9), 409, "E-GOAL-001");
    await refused(end(w.dev, team, 1), 403, "FORBIDDEN"); // 見えるが直せない人
    expect(await ok(end(w.admin, root, 1))).toEqual({ id: root, ended: 4 });
    for (const id of [root, team, his, dev]) expect(await g.db(id)).toMatchObject({ ended: true });
    expect(await g.rowsOf(w.admin)).toEqual([]);
    expect(await g.markOf(open)).toEqual({ goal_state: "none", goal_id: null, from_goal_id: dev });
    expect(await g.markOf(done)).toMatchObject({ goal_state: "goal", goal_id: dev });
    expect(((await g.board(w.dev))["loose"] as Row[]).map((t) => [t["id"], t["why"]])).toEqual([[open, "ended"]]);
    const v = await revision(w.admin, root);
    expect(v["ended_at"]).not.toBeNull();
    expect((v["versions"] as Row[]).length).toBe(1);
    await refused(end(w.admin, root, 1), 409, "E-GOAL-007");
  });

  it("K2053-API-035 チケットの行き先：付け替える・自主にする・やめるが 1 回で決まる。終えた目標に結んでいた物も、終えた後に決められる。やめたチケットは消えた印が付く", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const next = await teamGoal(w, { title: "次の目標" });
    const ids: string[] = [];
    for (const title of ["A", "B", "C"]) {
      const t = await g.ticket(w, w.boss, { title, scope: w.jd });
      await g.link(w, t, team, w.boss);
      ids.push(t);
    }
    await ok(end(w.boss, team, 1));
    const items = [
      { ticket_id: ids[0], to: "retarget", goal_id: next },
      { ticket_id: ids[1], to: "self" },
      { ticket_id: ids[2], to: "stop" },
    ];
    expect(await ok(links(w.boss, team, items))).toEqual({ moved: 3 });
    expect(await g.markOf(ids[0]!)).toMatchObject({ goal_state: "goal", goal_id: next });
    expect(await g.markOf(ids[1]!)).toMatchObject({ goal_state: "own", goal_id: null });
    expect(await h.num("select count(*) as n from tickets where id = $1 and deleted_at is not null", [ids[2]])).toBe(1);
    expect((await revision(w.boss, team))["tickets"]).toEqual([]);
  });

  it("K2053-API-036 1 件でも通らなければ、どれも動かない：結んでいないチケット・無いチケット・選べない目標は E-GOAL-013。形の誤り（空・行き先が外・付け替えに目標が無い・同じチケットが 2 回）は 422・閲覧のみの人は 403", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const t = await g.ticket(w, w.boss, { title: "結んだ物", scope: w.jd });
    const loose = await g.ticket(w, w.boss, { title: "結んでいない物", scope: w.jd });
    await g.link(w, t, team, w.boss);
    const one = { ticket_id: t, to: "self" };
    for (const bad of [
      { ticket_id: loose, to: "self" },
      { ticket_id: NONE, to: "stop" },
      { ticket_id: loose, to: "retarget", goal_id: team },
    ])
      await refused(links(w.boss, team, [one, bad]), 409, "E-GOAL-013");
    await refused(links(w.boss, team, [{ ticket_id: t, to: "retarget", goal_id: NONE }]), 409, "E-GOAL-013");
    for (const items of [
      [],
      [{ ticket_id: t, to: "later" }],
      [{ ticket_id: t, to: "retarget" }],
      [one, one],
      [{ ...one, x: 1 }],
    ])
      expect((await links(w.boss, team, items)).status, JSON.stringify(items)).toBe(422);
    await refused(links(w.viewer, team, [one]), 403, "FORBIDDEN");
    expect(await g.markOf(t)).toMatchObject({ goal_state: "goal", goal_id: team });
  });
});
