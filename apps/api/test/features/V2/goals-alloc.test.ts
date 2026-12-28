// K-2053「目標を配る・受ける・層の決まり」の口の試験（本物の DB・本物の口の入口）。行 ID（K2053-API-020〜027）は 11_tickets/K-2053.md の行の表と 1 対 1。
//   getGoalAllocation GET /goals/:id/allocation・allocateGoal PUT /goals/:id/allocation・answerGoalAllocation POST /goals/:id/answer・setGoalLayerRule PUT /goal-rules
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import { NONE, goalWorld, type P, type Row } from "./goals.world.js";

const g = goalWorld();
const { h, world, ok, refused, rootGoal, teamGoal, alloc, hand, childOf, answer, row } = g;
const put = (p: P, id: string, body: Row) => h.call(p, "PUT", `/goals/${id}/allocation`, { body });
const rule = (p: P, body: Row) => h.call(p, "PUT", "/goal-rules", { body });
const receiver = async (p: P, id: string, key: string): Promise<Row | undefined> =>
  ((await alloc(p, id))["receivers"] as Row[]).find((r) => r["key"] === key);

describe("K-2053 目標を配る", () => {
  it("K2053-API-020 配れる先：会社の目標は下のグループと直に入っている人・人の目標は自分のAI。まだ配っていなければ数は null で、合計も作らない。ゲストと止めた人・別のグループの人は出ない", async () => {
    const w = await world();
    const root = await rootGoal(w);
    const a = await alloc(w.admin, root);
    const keys = (a["receivers"] as Row[]).map((r) => r["key"]);
    expect(new Set(keys)).toEqual(
      new Set([
        `scope:${w.jd}`,
        `member:${w.admin.id}`,
        `member:${w.admin2.id}`,
        `member:${w.member.id}`,
        `ai:${w.admin.id}`,
      ]),
    );
    expect((a["receivers"] as Row[]).every((r) => r["value"] === null && r["child_goal_id"] === null)).toBe(true);
    expect(a).toMatchObject({ can_edit: true, can_layers: true, children: [] });
    expect(a["goal"]).toMatchObject({ id: root, allocated: null, unallocated: 100 });
    const own = await g.goal(w.dev, { title: "自分", target_value: 5, unit: "件" });
    expect(((await alloc(w.dev, own))["receivers"] as Row[]).map((r) => r["key"])).toEqual([`ai:${w.dev.id}`]);
  });

  it("K2053-API-021 配る：グループへはそのまま渡り、人へは合意待ちで渡る。下の目標が題・単位・期間を引き継いで出来、まだ配っていない分が減る。同じ数をもう一度送っても何も変わらない", async () => {
    const w = await world();
    const root = await rootGoal(w, { period_start: "2026-10-01", period_end: "2026-12-31" });
    const rows = [
      { key: `scope:${w.jd}`, value: 60 },
      { key: `member:${w.member.id}`, value: 30 },
    ];
    const before = await alloc(w.admin, root);
    const done = await ok(hand(w.admin, root, rows));
    expect(done).toMatchObject({ changed: 2, waiting: 1, alloc_version: Number(before["alloc_version"]) + 1 });
    const team = await childOf(w.admin, root, `scope:${w.jd}`);
    const his = await childOf(w.admin, root, `member:${w.member.id}`);
    expect(await row(w.admin, team)).toMatchObject({
      title: "受注",
      unit: "件",
      target_value: 60,
      agreement: "agreed",
      period_end: "2026-12-31",
      parent_id: root,
    });
    expect(await row(w.member, his)).toMatchObject({ target_value: 30, agreement: "waiting", mine: true });
    expect(await row(w.admin, root)).toMatchObject({ allocated: 90, unallocated: 10 });
    expect(await ok(hand(w.admin, root, rows))).toMatchObject({
      changed: 0,
      waiting: 0,
      alloc_version: done["alloc_version"],
    });
    expect(await h.num("select count(*) as n from goals where parent_id = $1", [root])).toBe(2);
  });

  it("K2053-API-022 受ける・断る：配られた本人（グループはそのマネージャー）だけが答えられる。受けると数が決まる。配り直しは、受けるまで前の数のまま・断っても前の数のまま。もう答えた物は E-GOAL-006", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const key = `member:${w.dev.id}`;
    await ok(hand(w.boss, team, [{ key, value: 40 }]));
    const his = await childOf(w.boss, team, key);
    await refused(answer(w.boss, his, "agree"), 403, "FORBIDDEN");
    expect(await ok(answer(w.dev, his, "agree"))).toEqual({ agreement: "agreed" });
    await refused(answer(w.dev, his, "agree"), 409, "E-GOAL-006");
    await ok(hand(w.boss, team, [{ key, value: 50 }]));
    expect(await g.db(his)).toMatchObject({ target: 40, version: 1 });
    expect(await receiver(w.boss, team, key)).toMatchObject({ value: 50, agreed_value: 40, agreement: "waiting" });
    await ok(answer(w.dev, his, "decline"));
    expect(await g.db(his)).toMatchObject({ target: 40, version: 1 });
    expect(await receiver(w.boss, team, key)).toMatchObject({ agreement: "declined" });
    await ok(hand(w.boss, team, [{ key, value: 45 }]));
    await ok(answer(w.dev, his, "agree"));
    expect(await g.db(his)).toMatchObject({ target: 45, version: 2, versions: 2 });
    expect((await answer(w.dev, his, "maybe")).status).toBe(422);
  });

  it("K2053-API-023 配るのをやめる：value を null にすると、その目標と、そこから配った目標が終わり、合計から外れる。並びに無い先は変わらない", async () => {
    const w = await world();
    const root = await rootGoal(w);
    const team = `scope:${w.jd}`;
    const other = `member:${w.admin.id}`;
    await ok(
      hand(w.admin, root, [
        { key: team, value: 60 },
        { key: other, value: 10 },
      ]),
    );
    const child = await childOf(w.admin, root, team);
    const dev = `member:${w.dev.id}`;
    await ok(hand(w.boss, child, [{ key: dev, value: 20 }]));
    const grand = await childOf(w.boss, child, dev);
    await ok(hand(w.admin, root, [{ key: team, value: null }]));
    expect(await g.db(child)).toMatchObject({ ended: true });
    expect(await g.db(grand)).toMatchObject({ ended: true });
    expect(await row(w.admin, root)).toMatchObject({ allocated: 10, unallocated: 90 });
    expect(await receiver(w.admin, root, team)).toMatchObject({ value: null, child_goal_id: null });
  });

  it("K2053-API-024 配れない時：先にほかの人が配っていたら E-GOAL-001・配れない相手は E-GOAL-003・見えるだけの人は 403・終えた目標は E-GOAL-007・並びの形の誤り（空・鍵の形・負・同じ先が 2 回・知らない欄）は 422。1 行でも駄目なら、どれも配らない", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const dev = { key: `member:${w.dev.id}`, value: 10 };
    const { alloc_version } = await alloc(w.boss, team);
    const body = (rows: unknown) => ({ alloc_version, rows });
    await refused(put(w.boss, team, { alloc_version: Number(alloc_version) + 5, rows: [dev] }), 409, "E-GOAL-001");
    await refused(put(w.boss, team, body([dev, { key: `member:${w.member.id}`, value: 1 }])), 409, "E-GOAL-003");
    await refused(put(w.dev, team, body([dev])), 403, "FORBIDDEN");
    for (const rows of [
      [],
      "x",
      [{ key: "member:x", value: 1 }],
      [{ key: `team:${w.dev.id}`, value: 1 }],
      [{ ...dev, value: -1 }],
      [dev, dev],
      [{ ...dev, agree: true }],
      [{ key: dev.key }],
    ])
      expect((await put(w.boss, team, body(rows))).status, JSON.stringify(rows)).toBe(422);
    expect(await h.num("select count(*) as n from goals where parent_id = $1", [team])).toBe(0);
    await ok(h.call(w.boss, "POST", `/goals/${team}/end`, { body: { version: 1 } }));
    await refused(put(w.boss, team, body([dev])), 409, "E-GOAL-007");
    await refused(h.call(w.boss, "GET", `/goals/${team}/allocation`), 404, "NOT_FOUND");
  });

  it("K2053-API-025 同時に配る：同じ alloc_version で 2 人が配ると、1 人だけ 200・もう 1 人は 409 E-GOAL-001。下の目標は 1 本だけ出来る", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const { alloc_version } = await alloc(w.boss, team);
    const one = (value: number) => ({ alloc_version, rows: [{ key: `member:${w.dev.id}`, value }] });
    const both = await Promise.all([put(w.boss, team, one(10)), put(w.admin, team, one(20))]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await h.num("select count(*) as n from goals where parent_id = $1", [team])).toBe(1);
  });
});

describe("K-2053 層の決まり", () => {
  it("K2053-API-026 渡し方を「そのまま指示」にすると合意を待たずに渡る。目標 1 本で決めた渡し方は、層の決まりより先に効く。古い版は E-GOAL-001・その鍵に無い欄は 422・無い層は 404・マネージャーは会社の決まりを変えられない（403）", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const dev = `member:${w.dev.id}`;
    await refused(rule(w.boss, { key: "member", version: 0, hand_mode: "direct" }), 403, "FORBIDDEN");
    expect(await ok(rule(w.admin, { key: "member", version: 0, hand_mode: "direct" }))).toEqual({
      key: "member",
      version: 1,
    });
    await refused(rule(w.admin, { key: "member", version: 0, hand_mode: "agree" }), 409, "E-GOAL-001");
    expect(await ok(hand(w.boss, team, [{ key: dev, value: 10 }]))).toMatchObject({ changed: 1, waiting: 0 });
    await ok(h.call(w.boss, "PATCH", `/goals/${team}`, { body: { version: 1, hand_mode: "agree" } }));
    expect(await ok(hand(w.boss, team, [{ key: dev, value: 12 }]))).toMatchObject({ changed: 1, waiting: 1 });
    for (const b of [
      { key: `scope:${w.jd}`, version: 0, hand_mode: "agree" },
      { key: "ai", version: 0, down: "all" },
      { key: "member", version: 1, show_to: "everyone" },
      { key: "member" },
    ])
      expect((await rule(w.admin, b)).status, JSON.stringify(b)).toBe(422);
    await refused(rule(w.admin, { key: `layer:${NONE}`, version: 0, hand_mode: "agree" }), 404, "NOT_FOUND");
    await refused(rule(w.admin, { key: `scope:${w.other.eg}`, version: 0, show_to: "all" }), 404, "NOT_FOUND");
  });

  it("K2053-API-027 見せる相手：会社の目標を「全員」にすると全員の一覧に出て、直せるのは管理者のまま。グループのマネージャーは自分のグループの見せる範囲だけ変えられ（会社の根は 403）、下を「見せない」にするとマネージャーから人の目標が消える", async () => {
    const w = await world();
    const root = await rootGoal(w);
    const mine = await g.goal(w.dev, { title: "自分" });
    await refused(rule(w.boss, { key: `scope:${w.eg}`, version: 0, show_to: "all" }), 403, "FORBIDDEN");
    await ok(rule(w.admin, { key: `scope:${w.eg}`, version: 0, show_to: "all" }));
    expect(await row(w.dev, root)).toMatchObject({ can_edit: false, target_value: 100 });
    expect(await row(w.boss, mine)).toBeDefined();
    await ok(rule(w.boss, { key: `scope:${w.jd}`, version: 0, down: "none" }));
    expect(await row(w.boss, mine)).toBeUndefined();
    expect(await row(w.dev, mine)).toBeDefined();
    await refused(h.call(w.guest, "GET", "/goals"), 403);
  });
});
