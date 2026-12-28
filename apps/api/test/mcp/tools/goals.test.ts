// K-2053 目標の MCP の道具 17 の試験（本物の Postgres・本物の口の入口・本物の /mcp の口）。行 ID（K2053-API-060〜063）は 11_tickets/K-2053.md の行の表と 1 対 1。
//   道具は口を中で 1 回呼ぶだけで判定を別に持たない：2xx は isError false・structuredContent＝口の体／2xx でない は isError true・structuredContent { status, code }。
//   人と会社は F10/me.harness.ts の setupMe、/mcp の口は mcp.harness.ts の mcpWorld。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import type { HookDeps } from "../../../src/hooks/registry.js";
import { register } from "../../../src/hooks/goals.js";
import { tools } from "../../../src/mcp/tools/goals.js";
import { CALLS, goalWorld, jst, type GoalPeople, type P, type Row } from "../../features/V2/goals.world.js";
import { mcpWorld, type Any, type World } from "../mcp.harness.js";

const g = goalWorld();
const { h } = g;
const OPS = Object.keys(CALLS);

async function setup(): Promise<{ w: GoalPeople; mcp: World }> {
  const w = await g.world();
  const mcp = await mcpWorld(h.f, w.tenantId, [w.member, w.admin, w.boss], {
    tools: () => [...tools],
    hooks: register.make({ appPool: h.f.pool } as unknown as HookDeps),
    limits: Object.fromEntries(OPS.map((op) => [op, 10_000])),
  } as Any);
  return { w, mcp };
}
/** 道具を 1 回呼ぶ。答えは { bad：断られたか, sc：structuredContent } */
async function use(mcp: World, who: P, name: string, args: Row): Promise<{ bad: boolean; sc: Row }> {
  const msg = (await mcp.call(name, args, who)) as Row;
  const res = (msg["result"] ?? {}) as Row;
  return { bad: msg["error"] !== undefined || res["isError"] === true, sc: (res["structuredContent"] ?? {}) as Row };
}
const data = async (mcp: World, who: P, name: string, args: Row): Promise<Row> => {
  const r = await use(mcp, who, name, args);
  expect(r.bad, `${name} ${JSON.stringify(r.sc)}`).toBe(false);
  return r.sc["data"] as Row;
};

describe("K-2053 目標の MCP の道具", () => {
  it("K2053-API-060 道具の表：画面の口 17 本に 1 つずつ道具が在り（PC が呼ぶ口には無い）、読む道具だけが読むだけの印・取り消す・終える・行き先を決める は戻せない印", async () => {
    const { mcp } = await setup();
    expect(tools.flatMap((t) => [...t.operationIds]).sort()).toEqual([...OPS].sort());
    const named = (f: (t: (typeof tools)[number]) => boolean) =>
      tools
        .filter(f)
        .map((t) => t.name)
        .sort();
    expect(named((t) => t.readOnly)).toEqual([
      "get_goal_allocation",
      "get_goal_revision",
      "get_goal_trend",
      "list_goals",
    ]);
    expect(named((t) => t.destructive)).toEqual(["end_goal", "move_goal_links", "remove_goal_actual"]);
    for (const t of tools) expect(t.inputSchema.additionalProperties, t.name).toBe(false);
    const listed = (((await mcp.rpc("tools/list")) as Row)["result"] as Row)["tools"] as Row[];
    expect(listed.map((t) => t["name"]).sort()).toEqual(named(() => true));
  });

  it("K2053-API-061 作る・実績・一覧・動き：画面と同じ口の答えが返り、人は鍵から決まる（ほかの人の目標は出ない）", async () => {
    const { w, mcp } = await setup();
    const id = String(
      (await data(mcp, w.member, "create_goal", { title: "商談", target_value: 10, unit: "件" }))["id"],
    );
    const made = await data(mcp, w.member, "record_goal_actual", { goal_id: id, occurred_on: jst(0), value: 4 });
    const board = await data(mcp, w.member, "list_goals", {});
    expect(board).toEqual(await g.board(w.member));
    expect((board["rows"] as Row[])[0]).toMatchObject({ id, actual_value: 4, pct: 40 });
    expect(((await data(mcp, w.member, "get_goal_trend", { goal_id: id }))["entries"] as Row[]).length).toBe(1);
    await data(mcp, w.member, "remove_goal_actual", { entry_id: made["id"] });
    await data(mcp, w.member, "update_goal", { goal_id: id, version: 1, why: "受注のもと" });
    expect(await g.row(w.member, id)).toMatchObject({ actual_value: null, why: "受注のもと" });
    expect((await data(mcp, w.boss, "list_goals", {}))["rows"]).toEqual([]);
    expect(await data(mcp, w.member, "create_goal_unit", { label: "訪問" })).toMatchObject({
      symbol: "訪問",
      decimals: 0,
    });
  });

  it("K2053-API-062 配る・受ける・決まり・改訂・案で配る・終える：口と同じに変わる", async () => {
    const { w, mcp } = await setup();
    const root = await g.rootGoal(w);
    await data(mcp, w.admin, "set_goal_layer_rule", { key: "ai", version: 0, hand_mode: "agree" });
    const a = await data(mcp, w.admin, "get_goal_allocation", { goal_id: root });
    const key = `member:${w.member.id}`;
    const rows = [{ key, value: 100 }];
    expect(
      await data(mcp, w.admin, "allocate_goal", { goal_id: root, alloc_version: a["alloc_version"], rows }),
    ).toMatchObject({ changed: 1, waiting: 1 });
    const his = await g.childOf(w.admin, root, key);
    expect(await data(mcp, w.member, "answer_goal_allocation", { goal_id: his, answer: "agree" })).toEqual({
      agreement: "agreed",
    });
    await data(mcp, w.admin, "revise_goal", { goal_id: root, version: 1, target_value: 120, reason: "広げる" });
    expect((await data(mcp, w.admin, "get_goal_revision", { goal_id: root, target: 150 }))["target"]).toBe(150);
    expect(await data(mcp, w.admin, "apply_goal_cascade", { goal_id: root, version: 2 })).toEqual({
      changed: 1,
      waiting: 1,
    });
    const t = await g.ticket(w, w.admin, { title: "提案書" });
    await g.link(w, t, root, w.admin);
    expect(
      await data(mcp, w.admin, "move_goal_links", { goal_id: root, items: [{ ticket_id: t, to: "self" }] }),
    ).toEqual({ moved: 1 });
    expect(await data(mcp, w.admin, "end_goal", { goal_id: root, version: 2 })).toMatchObject({ ended: 2 });
  });

  it("K2053-API-063 断りは口と同じ：古い版は { status 409, code E-GOAL-001 }・見えない目標は 404・PC が無い時に頼むと E-GOAL-009。入力の形の誤り（知らない欄・候補の外・必須が無い）は口を呼ばずに断る", async () => {
    const { w, mcp } = await setup();
    const root = await g.rootGoal(w);
    for (const [who, name, args, want] of [
      [w.admin, "revise_goal", { goal_id: root, version: 5, target_value: 1 }, { status: 409, code: "E-GOAL-001" }],
      [w.member, "get_goal_trend", { goal_id: root }, { status: 404 }],
      [w.admin, "request_goal_note", { kind: "goal_landing" }, { status: 409, code: "E-GOAL-009" }],
    ] as const) {
      const r = await use(mcp, who, name, args);
      expect(r.bad, name).toBe(true);
      expect(r.sc, name).toMatchObject(want);
    }
    const before = mcp.calls.length;
    for (const [name, args] of [
      ["list_goals", { member_id: w.admin.id }],
      ["create_goal", { why: "題が無い" }],
      ["request_goal_note", { kind: "memo" }],
      ["allocate_goal", { goal_id: root, alloc_version: 1, rows: [{ key: "x" }] }],
    ] as [string, Row][])
      expect((await use(mcp, w.admin, name, args)).bad, name).toBe(true);
    expect(mcp.calls.length).toBe(before);
    expect(await g.db(root)).toMatchObject({ version: 1, ended: false });
  });
});
