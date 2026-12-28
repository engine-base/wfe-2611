// K-2053「目標を読む・作る・直す・実績を入れる・単位を足す」の口の試験（本物の DB・本物の口の入口）。行 ID（K2053-API-001〜015）は 11_tickets/K-2053.md の行の表と 1 対 1。
//   listGoals GET /goals・createGoal POST /goals・updateGoal PATCH /goals/:id・getGoalTrend GET /goals/:id/trend・recordGoalActual POST /goals/:id/entries・
//   removeGoalActual DELETE /goal-entries/:id・createGoalUnit POST /goal-units
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CALLS, NONE, goalWorld, jst, type P, type Row } from "./goals.world.js";

const g = goalWorld();
const { h, world, ok, refused, goal, rootGoal, teamGoal, row, rowsOf, board } = g;
const patch = (p: P, id: string, body: Row) => h.call(p, "PATCH", `/goals/${id}`, { body });
const entry = (p: P, id: string, body: Row, key?: string) =>
  h.call(p, "POST", `/goals/${id}/entries`, { body, ...(key ? { key } : {}) });
const trend = (p: P, id: string) => ok(h.call(p, "GET", `/goals/${id}/trend`));

describe("K-2053 目標を読む・作る", () => {
  it("K2053-API-001 目標が 1 本も無い会社：200 で rows・tickets・loose・plan・spend は空・着地の読みは null・loose_count は 0。見本の数は入らない", async () => {
    const w = await world();
    const b = await board(w.member);
    for (const k of ["rows", "tickets", "loose", "plan", "spend"]) expect(b[k], k).toEqual([]);
    expect(b).toMatchObject({ landing: null, loose_count: 0, pc: false, member_id: w.member.id, today: jst(0) });
  });

  it("K2053-API-002 自分の目標を作る：201 { id }。読み直すと入れた値で出て、実績と割合は null（0 にしない）・自分が直せる。初版が 1 つ・証跡が 1 つ。同じ冪等の鍵でもう一度送っても 1 本のまま", async () => {
    const w = await world();
    const key = randomUUID();
    const body = {
      title: " 商談を増やす ",
      why: "受注のもと",
      target_value: 12,
      unit: "件",
      period_start: jst(-9),
      period_end: jst(10),
    };
    const id = await goal(w.member, body, key);
    expect(await goal(w.member, body, key)).toBe(id);
    expect(await rowsOf(w.member)).toHaveLength(1);
    expect(await row(w.member, id)).toMatchObject({
      title: "商談を増やす",
      why: "受注のもと",
      owner_kind: "member",
      owner_member_id: w.member.id,
      target_value: 12,
      unit: "件",
      actual_value: null,
      pct: null,
      period_start: jst(-9),
      version: 1,
      mine: true,
      can_edit: true,
    });
    expect(await g.db(id)).toMatchObject({ version: 1, versions: 1, ended: false });
    expect(await h.audits(w.tenantId, "goal.create")).toBe(1);
  });

  it("K2053-API-003 作れる人：会社の根は管理者だけ・グループはそのマネージャー・人の目標は本人とそのマネージャー・自分のAI の目標は本人だけ。ほかの人・閲覧のみ・ゲストは 403 で、1 本も増えない", async () => {
    const w = await world();
    const scope = (owner_scope_id: string) => ({ title: "目標", owner_kind: "scope", owner_scope_id });
    const of = (owner_kind: string, owner_member_id: string) => ({ title: "目標", owner_kind, owner_member_id });
    for (const [p, body] of [
      [w.boss, scope(w.eg)],
      [w.dev, scope(w.jd)],
      [w.member, of("member", w.dev.id)],
      [w.boss, of("ai", w.dev.id)],
      [w.viewer, { title: "目標" }],
      [w.guest, { title: "目標" }],
    ] as const)
      await refused(h.call(p, "POST", "/goals", { body }), 403);
    await refused(h.call(w.guest, "GET", "/goals"), 403);
    expect(await h.num("select count(*) as n from goals where tenant_id = $1", [w.tenantId])).toBe(0);
    await goal(w.admin, scope(w.eg));
    await goal(w.boss, scope(w.jd));
    await goal(w.boss, of("member", w.dev.id));
    await goal(w.dev, of("ai", w.dev.id));
    expect(await h.num("select count(*) as n from goals where tenant_id = $1", [w.tenantId])).toBe(4);
  });

  it("K2053-API-004 作れない形：別の会社のグループ・止めた人は E-GOAL-003／見えない・終えた・無い上の目標は E-GOAL-002／足してつなぐのに単位が違うと E-GOAL-004（足さないなら作れる）／題が空白・81 字・負の目標値・暦に無い日・終わりが先・割合の無い変換・知らない欄は 422", async () => {
    const w = await world();
    const root = await rootGoal(w);
    const make = (p: P, body: Row) => h.call(p, "POST", "/goals", { body: { title: "目標", ...body } });
    await refused(make(w.admin, { owner_kind: "scope", owner_scope_id: w.other.eg }), 409, "E-GOAL-003");
    await refused(make(w.admin, { owner_kind: "member", owner_member_id: w.stopped.id }), 409, "E-GOAL-003");
    await refused(make(w.member, { parent_id: root }), 409, "E-GOAL-002");
    await refused(make(w.admin, { parent_id: NONE }), 409, "E-GOAL-002");
    await refused(make(w.admin, { parent_id: root, unit: "円" }), 409, "E-GOAL-004");
    await refused(make(w.admin, { parent_id: root, unit: "はじめての単位" }), 409, "E-GOAL-004");
    expect((await board(w.admin))["units"]).not.toContain("はじめての単位"); // 断った時に単位を増やさない
    await goal(w.admin, { title: "売上", parent_id: root, unit: "円", rollup_kind: "none" });
    const bad: Row[] = [
      { title: "  " },
      { title: "あ".repeat(81) },
      { target_value: -1 },
      { period_start: "2026-02-30" },
      { period_start: "2026-12-31", period_end: "2026-12-01" },
      { parent_id: root, rollup_kind: "convert" },
      { owner_kind: "team" },
      { member_id: w.member.id },
    ];
    for (const b of bad) expect((await make(w.admin, b)).status, JSON.stringify(b)).toBe(422);
    expect(await h.num("select count(*) as n from goals where tenant_id = $1", [w.tenantId])).toBe(2);
  });

  it("K2053-API-005 見える範囲：会社の根の目標は管理者だけ・グループの目標はそのグループの人・人の目標は本人とそのマネージャー。ほかの人の読みは一覧に出ず、:id の口は 404。別の会社からは何も見えない", async () => {
    const w = await world();
    const root = await rootGoal(w);
    const team = await teamGoal(w);
    const mine = await goal(w.dev, { title: "自分の目標" });
    const seen = async (p: P) => new Set((await rowsOf(p)).map((r) => r["id"]));
    expect(await seen(w.admin)).toEqual(new Set([root, team, mine]));
    expect(await seen(w.boss)).toEqual(new Set([team, mine]));
    expect(await seen(w.dev)).toEqual(new Set([team, mine]));
    expect(await seen(w.viewer)).toEqual(new Set([team]));
    expect(await seen(w.member)).toEqual(new Set());
    expect(await seen(w.outsider)).toEqual(new Set());
    const byId = Object.keys(CALLS).filter((op) => CALLS[op]!(NONE)[1].includes(NONE) && op !== "removeGoalActual");
    expect(byId.length).toBeGreaterThan(5);
    for (const op of byId) {
      await refused(g.run(w.member, op, team), 404, "NOT_FOUND");
      await refused(g.run(w.outsider, op, team), 404, "NOT_FOUND");
      await refused(g.run(w.admin, op, NONE), 404, "NOT_FOUND");
    }
    expect(await g.db(team)).toMatchObject({ target: 60, version: 1, versions: 1, ended: false });
  });
});

describe("K-2053 目標を直す・実績", () => {
  it("K2053-API-006 題・訳・つなぎを直す：渡した欄だけ変わり、題が変わった時だけ版が 1 つ増える。古い版は E-GOAL-001・自分の下へつなぐと E-GOAL-002・足すつなぎで単位が違うと E-GOAL-004・配られた目標のつなぎ先を受けた人が変えると E-GOAL-005・層の決まりより広く見せると E-GOAL-011・見えるだけの人は 403・終えた目標は E-GOAL-007", async () => {
    const w = await world();
    const team = await teamGoal(w, { why: "はじめの訳" });
    const under = await goal(w.boss, {
      title: "下",
      owner_kind: "scope",
      owner_scope_id: w.jd,
      parent_id: team,
      unit: "件",
    });
    await ok(patch(w.boss, team, { version: 1, why: "新しい訳" }));
    expect(await g.db(team)).toMatchObject({ version: 1, versions: 1 });
    await ok(patch(w.boss, team, { version: 1, title: "開発の受注（新）" }));
    expect(await row(w.boss, team)).toMatchObject({
      title: "開発の受注（新）",
      why: "新しい訳",
      version: 2,
      target_value: 60,
    });
    expect(await g.db(team)).toMatchObject({ versions: 2 });
    await refused(patch(w.boss, team, { version: 1, title: "古い版" }), 409, "E-GOAL-001");
    await refused(patch(w.boss, team, { version: 2, parent_id: under }), 409, "E-GOAL-002");
    await refused(patch(w.boss, team, { version: 2, show_to: "all" }), 409, "E-GOAL-011");
    await refused(patch(w.dev, team, { version: 2, title: "見えるだけ" }), 403, "FORBIDDEN");
    // 足すつなぎに変える時も、単位が違えば断る。上から配られた目標のつなぎ先は、受けた人が変えられない
    const yen = await goal(w.boss, {
      title: "売上",
      owner_kind: "scope",
      owner_scope_id: w.jd,
      parent_id: team,
      unit: "円",
      rollup_kind: "none",
    });
    await refused(patch(w.boss, yen, { version: 1, rollup_kind: "sum" }), 409, "E-GOAL-004");
    const key = `member:${w.dev.id}`;
    await ok(g.hand(w.boss, team, [{ key, value: 10 }]));
    const handed = await g.childOf(w.boss, team, key);
    await refused(patch(w.dev, handed, { version: 1, parent_id: null }), 409, "E-GOAL-005");
    expect((await patch(w.boss, team, { version: 2, title: " " })).status).toBe(422);
    // 狭くするのは通り、グループの人からは見えなくなる
    await ok(patch(w.boss, team, { version: 2, show_to: "managers" }));
    expect(await row(w.dev, team)).toBeUndefined();
    await ok(h.call(w.boss, "POST", `/goals/${team}/end`, { body: { version: 2 } }));
    await refused(patch(w.boss, team, { version: 2, title: "終えた後" }), 409, "E-GOAL-007");
  });

  it("K2053-API-007 実績を入れる：下の目標の実績が上に積み上がり、割合が出る。同じ冪等の鍵は 1 回だけ数える。取り消すと外れ、2 回目の取り消しは 404。いちばん新しい値を読む目標は足さない", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const under = await goal(w.dev, { title: "自分", owner_kind: "member" });
    const child = await goal(w.boss, {
      title: "下",
      owner_kind: "member",
      owner_member_id: w.dev.id,
      parent_id: team,
      unit: "件",
      target_value: 20,
    });
    const key = randomUUID();
    const first = await ok(entry(w.dev, child, { occurred_on: jst(-1), value: 6, note: "A 社" }, key), 201);
    expect(await ok(entry(w.dev, child, { occurred_on: jst(-1), value: 6, note: "A 社" }, key), 201)).toEqual(first);
    // 同じ鍵で中身が違えば、入口が断る（別の実績を黙って捨てない）
    const other = await entry(w.dev, child, { occurred_on: jst(-1), value: 7, note: "A 社" }, key);
    expect([other.status, (await h.json(other))["code"]]).toEqual([409, "CONFLICT"]);
    await ok(entry(w.boss, team, { occurred_on: jst(0), value: 3 }), 201);
    expect(await row(w.dev, child)).toMatchObject({ actual_value: 6, pct: 30 });
    expect(await row(w.boss, team)).toMatchObject({ actual_value: 9, pct: 15 });
    const del = () => h.call(w.dev, "DELETE", `/goal-entries/${String(first["id"])}`);
    await ok(del());
    await refused(del(), 404, "NOT_FOUND");
    expect(await row(w.boss, team)).toMatchObject({ actual_value: 3 });
    await ok(patch(w.dev, under, { version: 1, entry_mode: "latest" }));
    await ok(entry(w.dev, under, { occurred_on: jst(-2), value: 80 }), 201);
    await ok(entry(w.dev, under, { occurred_on: jst(-1), value: 75 }), 201);
    expect(await row(w.dev, under)).toMatchObject({ actual_value: 75 });
  });

  it("K2053-API-008 入れられない実績：今日より先・暦に無い日・数でない・401 字のメモ・知らない欄は 422、見えるだけの人は 403・取り消しも 403。チケットの完了を数える目標には手で入れられず（422）、結んだチケットを終えると 1 増える", async () => {
    const w = await world();
    const team = await teamGoal(w);
    for (const b of [
      { occurred_on: jst(1), value: 1 },
      { occurred_on: "2026-13-01", value: 1 },
      { occurred_on: jst(0), value: "1" },
      { occurred_on: jst(0) },
      { occurred_on: jst(0), value: 1, note: "あ".repeat(401) },
      { occurred_on: jst(0), value: 1, by: w.boss.id },
    ])
      expect((await entry(w.boss, team, b)).status, JSON.stringify(b)).toBe(422);
    await refused(entry(w.dev, team, { occurred_on: jst(0), value: 1 }), 403, "FORBIDDEN");
    const made = await ok(entry(w.boss, team, { occurred_on: jst(0), value: 1 }), 201);
    await refused(h.call(w.dev, "DELETE", `/goal-entries/${String(made["id"])}`), 403, "FORBIDDEN");
    expect(await row(w.boss, team)).toMatchObject({ actual_value: 1 });
    const counted = await goal(w.dev, { title: "終えた数", actual_from: "tickets" });
    expect((await entry(w.dev, counted, { occurred_on: jst(0), value: 1 })).status).toBe(422);
    const t = await g.ticket(w, w.dev, { scope: w.jd });
    await g.link(w, t, counted, w.dev);
    expect(await row(w.dev, counted)).toMatchObject({ actual_value: null });
    await g.complete(t);
    expect(await row(w.dev, counted)).toMatchObject({ actual_value: 1 });
  });

  it("K2053-API-009 グラフの元：期の頭から終わりまでの点は、今日より後が null。着地は今までの速さを期の終わりまで伸ばした数。期の無い目標は点も着地も無い（作り物の数を出さない）", async () => {
    const w = await world();
    const id = await goal(w.member, {
      title: "期の目標",
      target_value: 30,
      unit: "件",
      period_start: jst(-9),
      period_end: jst(10),
    });
    expect(await trend(w.member, id)).toMatchObject({ landing: null, entries: [] });
    await ok(entry(w.member, id, { occurred_on: jst(-1), value: 10 }), 201);
    const t = await trend(w.member, id);
    const points = t["points"] as { on: string; total: number | null }[];
    expect(points[0]?.on).toBe(jst(-9));
    expect(points.at(-1)).toEqual({ on: jst(10), total: null });
    expect(points.find((x) => x.on === jst(0))?.total ?? 10).toBe(10);
    expect(points.filter((x) => x.on > jst(0)).every((x) => x.total === null)).toBe(true);
    expect(t["landing"]).toBe(20);
    expect((t["entries"] as Row[])[0]).toMatchObject({
      occurred_on: jst(-1),
      value: 10,
      by: "鈴木 一郎",
      can_remove: true,
    });
    const bare = await goal(w.member, { title: "期なし" });
    expect(await trend(w.member, bare)).toMatchObject({ landing: null, points: [], months: [] });
  });

  it("K2053-API-010 単位を足す：201 で名前・記号・桁が返り、一覧の単位に出る。同じ名前か記号（大文字小文字は同じ扱い）は E-GOAL-008・空と 21 字と桁 7 は 422・閲覧のみの人は 403。同時に 2 本送っても 1 つだけ増える", async () => {
    const w = await world();
    const add = (p: P, body: Row) => h.call(p, "POST", "/goal-units", { body });
    expect(await ok(add(w.member, { label: "訪問", symbol: "Visit", decimals: 1 }), 201)).toMatchObject({
      label: "訪問",
      symbol: "Visit",
      decimals: 1,
    });
    expect((await board(w.member))["units"]).toContain("Visit");
    await refused(add(w.member, { label: "visit" }), 409, "E-GOAL-008");
    for (const b of [
      { label: " " },
      { label: "あ".repeat(21) },
      { label: "x", decimals: 7 },
      { label: "x", scope: "y" },
    ])
      expect((await add(w.member, b)).status, JSON.stringify(b)).toBe(422);
    await refused(add(w.viewer, { label: "x" }), 403);
    const both = await Promise.all([add(w.member, { label: "同時" }), add(w.boss, { label: "同時" })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await h.num("select count(*) as n from units where tenant_id = $1 and label = '同時'", [w.tenantId])).toBe(
      1,
    );
  });

  it("K2053-API-011 同時に直す：同じ版で 2 人が題を直すと、1 人だけ 200・もう 1 人は 409 E-GOAL-001。版は 1 つだけ増える", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const both = await Promise.all([
      patch(w.boss, team, { version: 1, title: "佐藤の題" }),
      patch(w.admin, team, { version: 1, title: "高本の題" }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await g.db(team)).toMatchObject({ version: 2, versions: 2 });
  });

  it("K2053-API-012 結んだチケットとまだ結んでいない仕事：結んだチケットは tickets に、目標の無い終えていないチケットは loose に理由つきで出る。見えないチケットは数にも入らない", async () => {
    const w = await world();
    const mine = await goal(w.member, { title: "自分" });
    const a = await g.ticket(w, w.member, { title: "結んだ物" });
    const b = await g.ticket(w, w.member, { title: "結んでいない物" });
    await g.ticket({ tenantId: w.other.tenantId, eg: w.other.eg }, w.outsider, { title: "別の会社の物" });
    await g.link(w, a, mine, w.member);
    const got = await board(w.member);
    expect((got["tickets"] as Row[]).map((t) => [t["id"], t["goal_id"], t["done"]])).toEqual([[a, mine, false]]);
    expect(got["loose_count"]).toBe(1);
    expect((got["loose"] as Row[]).map((t) => [t["id"], t["why"], t["can_move"]])).toEqual([[b, "unset", true]]);
  });

  it("K2053-API-013 DB が落ちた時：17 の口のどれも 503 E-PAGE-003 で、目標も版も増えない", async () => {
    const w = await world();
    const team = await teamGoal(w);
    await h.breakPool(Object.keys(CALLS), async () => {
      for (const op of Object.keys(CALLS)) await refused(g.run(w.admin, op, team), 503, "E-PAGE-003");
    });
    expect(await h.num("select count(*) as n from goals where tenant_id = $1", [w.tenantId])).toBe(1);
    expect(await g.db(team)).toMatchObject({ version: 1, versions: 1, ended: false, target: 60 });
  });

  it("K2053-API-014 ログインしていない：17 の口のどれも 401 で、目標も版も単位も増えない", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const units = await h.num("select count(*) as n from units where tenant_id = $1", [w.tenantId]);
    for (const op of Object.keys(CALLS)) {
      const [method, path, body] = CALLS[op]!(team);
      const o = { headers: { authorization: "" }, ...(body === undefined ? {} : { body }) };
      expect((await h.call(w.admin, method, path, o)).status, op).toBe(401);
    }
    expect(await h.num("select count(*) as n from goals where tenant_id = $1", [w.tenantId])).toBe(1);
    expect(await h.num("select count(*) as n from units where tenant_id = $1", [w.tenantId])).toBe(units);
    expect(await g.db(team)).toMatchObject({ version: 1, versions: 1, ended: false, target: 60 });
  });

  it("K2053-API-015 終えた目標には書けない：直す・実績を入れる・取り消す・答える・配る・改訂する・案で配る・終えるのどれも 409 E-GOAL-007 で、版も実績も変わらない", async () => {
    const w = await world();
    const team = await teamGoal(w);
    const made = await ok(entry(w.boss, team, { occurred_on: jst(0), value: 3 }), 201);
    await ok(h.call(w.boss, "POST", `/goals/${team}/end`, { body: { version: 1 } }));
    for (const op of [
      "updateGoal",
      "recordGoalActual",
      "answerGoalAllocation",
      "allocateGoal",
      "reviseGoal",
      "applyGoalCascade",
      "endGoal",
    ])
      await refused(g.run(w.boss, op, team), 409, "E-GOAL-007");
    await refused(g.run(w.boss, "removeGoalActual", String(made["id"])), 409, "E-GOAL-007");
    expect(await g.db(team)).toMatchObject({ version: 1, versions: 1, ended: true, target: 60 });
    expect(
      await h.num("select count(*) as n from app.goal_entries where goal_id = $1 and deleted_at is null", [team]),
    ).toBe(1);
  });

  it("K2053-API-016 混んだ時：同時に 50 本（一覧 25・別々の目標の直し 25）でも全部 200 で、直しは 1 本も落ちず、接続はプールの上限を超えない", async () => {
    const w = await world();
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) ids.push(await goal(w.member, { title: `目標 ${i}` }));
    const rs = await Promise.all(
      ids.flatMap((id, i) => [
        h.call(w.member, "GET", "/goals"),
        patch(w.member, id, { version: 1, title: `直した ${i}` }),
      ]),
    );
    expect(rs.map((r) => r.status)).toEqual(Array.from({ length: 50 }, () => 200));
    expect(h.f.pool.totalCount).toBeLessThanOrEqual(h.f.pool.options.max);
    expect(new Set((await rowsOf(w.member)).map((r) => r["title"]))).toEqual(new Set(ids.map((_, i) => `直した ${i}`)));
  });

  it("K2053-API-017 同じ冪等の鍵で同時に 5 本作る：5 本とも 201 で同じ id が返り、目標・初版・証跡は 1 つだけ", async () => {
    const w = await world();
    const key = randomUUID();
    const made = await Promise.all(Array.from({ length: 5 }, () => goal(w.member, { title: "二重に押した" }, key)));
    expect(new Set(made).size).toBe(1);
    expect(await rowsOf(w.member)).toHaveLength(1);
    expect(await g.db(made[0]!)).toMatchObject({ version: 1, versions: 1 });
    expect(await h.audits(w.tenantId, "goal.create")).toBe(1);
  });

  it("K2053-API-018 会社から抜けた直後：17 の口のどれも、自分の目標にも 401・403・404 のどれかで断られ、目標も版も単位も増えない（ログインの確かめをすり抜けても DB の関数が断る）", async () => {
    const w = await world();
    const mine = await goal(w.dev, { title: "抜けた人の目標", target_value: 5 });
    const units = await h.num("select count(*) as n from units where tenant_id = $1", [w.tenantId]);
    await h.f.admin.query("update members set deleted_at = now() where id = $1", [w.dev.id]);
    for (const op of Object.keys(CALLS)) expect([401, 403, 404], op).toContain((await g.run(w.dev, op, mine)).status);
    expect(await h.num("select count(*) as n from goals where tenant_id = $1", [w.tenantId])).toBe(1);
    expect(await h.num("select count(*) as n from units where tenant_id = $1", [w.tenantId])).toBe(units);
    expect(await g.db(mine)).toMatchObject({ version: 1, versions: 1, ended: false, target: 5 });
  });
});
