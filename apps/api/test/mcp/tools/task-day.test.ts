// K-2017「今日」の MCP の道具 3 つ（get_my_today・commit_my_today・close_my_today）の試験（本物の Postgres・本物の口の入口・本物の /mcp の口）。
//   行 ID（K2017-API-02x）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   人と会社は段 11 の土台（apps/api/test/features/F10/me.harness.ts の setupMe）、/mcp の口は K-1516 の土台（apps/api/test/mcp/mcp.harness.ts の mcpWorld）。
//   道具は口を中で 1 回呼ぶだけで判定を別に持たない：2xx は isError false・structuredContent＝口の体／2xx でない は isError true・structuredContent { status, code }。
//   入力の形の誤り（inputSchema の外）は口を呼ばずに断る。
//   道具の定義は apps/api/src/mcp/tools/today.ts の export const tools。口の振る舞いは apps/api/src/hooks/today.ts の register。
// src のモジュールは it の中で動的 import で読む（まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { setupMe, type MeWorld, type P } from "../../features/F10/me.harness.js";
import { mcpWorld, type Any, type World } from "../mcp.harness.js";

const h = setupMe("today.ts");
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "..", "src");
const OPS = ["getMyToday", "commitMyToday", "closeMyToday"] as const;
const jst = (offset = 0): string => new Date(Date.now() + 9 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);

type Row = Record<string, unknown>;
interface Out {
  rpcError: unknown;
  isError: boolean;
  sc: Row;
}

/** 会社と人と、今日の道具 3 つだけを載せた /mcp の口（it ごとに新しい会社） */
async function setup(): Promise<{ w: MeWorld; mcp: World }> {
  await h.ready();
  for (const op of OPS) h.limits[op] = 10_000;
  const w = await h.world();
  const mine = (await import(join(SRC, "mcp", "tools", "today.ts"))) as Any;
  const hooks = ((await import(join(SRC, "hooks", "today.ts"))) as { register: HookModule }).register.make({
    appPool: h.f.pool,
  } as unknown as HookDeps);
  const mcp = await mcpWorld(h.f, w.tenantId, [w.member, w.admin], {
    tools: () => [...mine.tools],
    hooks,
    limits: Object.fromEntries(OPS.map((op) => [op, 10_000])),
  } as Any);
  return { w, mcp };
}
async function ticket(w: MeWorld, to: P, due: string | null = jst(0)): Promise<string> {
  const one = async (sql: string) => (await h.one<{ id: string }>(sql, [w.tenantId])).id;
  const kind = await one("select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null");
  const stage = await one("select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null");
  return (
    await h.one<{ id: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, due_on, created_by, updated_by)
       values ($1, $2, '', $3, $4, '見積もりを送る', $5, $6, $5, $5) returning id`,
      [w.tenantId, w.eg, kind, stage, to.id, due],
    )
  ).id;
}
async function tool(mcp: World, who: P, name: string, args: Row): Promise<Out> {
  const msg = (await mcp.call(name, args, who)) as Row;
  const res = (msg["result"] as Row | undefined) ?? {};
  return {
    rpcError: msg["error"],
    isError: res["isError"] === true,
    sc: (res["structuredContent"] as Row | undefined) ?? {},
  };
}
const failed = (o: Out): boolean => o.rpcError !== undefined || o.isError;
const itemIds = (sc: Row): unknown[] => ((sc["data"] as Row)["items"] as Row[]).map((x) => x["id"]);
const direct = async (p: P, date: string): Promise<unknown> =>
  (await h.json(await h.call(p, "GET", `/me/today?date=${date}`))).data;

describe("K-2017 今日の MCP の道具（get_my_today・commit_my_today・close_my_today）", () => {
  it("K2017-API-020 道具の表：3 つとも一覧に出る・呼ぶ口・読むだけか・戻せないか・まとまりは self・カードは無し", async () => {
    const { mcp } = await setup();
    const mine = (await import(join(SRC, "mcp", "tools", "today.ts"))) as Any;
    const table = Object.fromEntries(
      (mine.tools as Any[]).map((t) => [
        t.name,
        { ops: [...t.operationIds], readOnly: t.readOnly, destructive: t.destructive, group: t.group, card: t.card },
      ]),
    );
    expect(table).toEqual({
      get_my_today: { ops: ["getMyToday"], readOnly: true, destructive: false, group: "self", card: null },
      commit_my_today: { ops: ["commitMyToday"], readOnly: false, destructive: false, group: "self", card: null },
      close_my_today: { ops: ["closeMyToday"], readOnly: false, destructive: false, group: "self", card: null },
    });
    for (const t of mine.tools as Any[]) expect(t.inputSchema.additionalProperties).toBe(false);
    const listed = (((await mcp.rpc("tools/list")) as Row)["result"] as Row)["tools"] as Row[];
    expect(listed.map((t) => t["name"]).sort()).toEqual(["close_my_today", "commit_my_today", "get_my_today"]);
  });

  it("K2017-API-021 get_my_today：答えは口 getMyToday を直に呼んだ data と同じ（date を付けない読みは今日）。人は鍵から決まり、ほかの人の計画は出ない", async () => {
    const { w, mcp } = await setup();
    const a = await ticket(w, w.member);
    await tool(mcp, w.member, "commit_my_today", { date: jst(0), ticket_ids: [a] });
    const got = await tool(mcp, w.member, "get_my_today", {});
    expect(failed(got)).toBe(false);
    expect(got.sc["data"]).toEqual(await direct(w.member, jst(0)));
    expect(itemIds(got.sc)).toEqual([a]);
    const dated = await tool(mcp, w.member, "get_my_today", { date: jst(1) });
    expect(dated.sc["data"]).toEqual(await direct(w.member, jst(1)));
    const other = await tool(mcp, w.admin, "get_my_today", {});
    expect(itemIds(other.sc)).toEqual([]);
  });

  it("K2017-API-022 commit_my_today・close_my_today：口と同じに計画が変わる（選んだ行・使える時間・締めた印・証跡が 1 つずつ）", async () => {
    const { w, mcp } = await setup();
    const a = await ticket(w, w.member);
    const b = await ticket(w, w.member);
    const done = await tool(mcp, w.member, "commit_my_today", {
      date: jst(0),
      ticket_ids: [b, a],
      capacity_minutes: 180,
    });
    expect(failed(done)).toBe(false);
    expect(itemIds(done.sc)).toEqual([b, a]);
    expect(((done.sc["data"] as Row)["plan"] as Row)["capacity_minutes"]).toBe(180);
    expect(await h.audits(w.tenantId, "today.commit")).toBe(1);
    const closed = await tool(mcp, w.member, "close_my_today", { date: jst(0), moves: [{ ticket_id: a, to: "drop" }] });
    expect(failed(closed)).toBe(false);
    expect(((closed.sc["data"] as Row)["plan"] as Row)["state"]).toBe("closed");
    const carry = (
      await h.one<{ carry_over: Row }>("select carry_over from daily_plans where member_id = $1 and plan_date = $2", [
        w.member.id,
        jst(0),
      ])
    ).carry_over;
    expect(carry).toEqual({ tomorrow: [b], dropped: [a] });
    expect(await h.audits(w.tenantId, "today.close")).toBe(1);
  });

  it("K2017-API-023 断りは口と同じ：選べないチケットは isError・{ status 409, code E-TODAY-002 }／締めた後の確定は E-TODAY-003／確定していない日の締めは E-TODAY-004／過ぎた日の確定は E-TODAY-001。計画は変わらない", async () => {
    const { w, mcp } = await setup();
    const a = await ticket(w, w.member);
    const others = await ticket(w, w.admin);
    const bad = await tool(mcp, w.member, "commit_my_today", { date: jst(0), ticket_ids: [others] });
    expect(bad.isError).toBe(true);
    expect(bad.sc).toMatchObject({ status: 409, code: "E-TODAY-002" });
    const early = await tool(mcp, w.member, "close_my_today", { date: jst(0) });
    expect(early.sc).toMatchObject({ status: 409, code: "E-TODAY-004" });
    const past = await tool(mcp, w.member, "commit_my_today", { date: jst(-1), ticket_ids: [a] });
    expect(past.sc).toMatchObject({ status: 409, code: "E-TODAY-001" });
    await tool(mcp, w.member, "commit_my_today", { date: jst(0), ticket_ids: [a] });
    await tool(mcp, w.member, "close_my_today", { date: jst(0) });
    const late = await tool(mcp, w.member, "commit_my_today", { date: jst(0), ticket_ids: [] });
    expect(late.isError).toBe(true);
    expect(late.sc).toMatchObject({ status: 409, code: "E-TODAY-003" });
    expect(await h.audits(w.tenantId, "today.commit")).toBe(1);
  });

  it("K2017-API-024 入力の形の誤りは口を呼ばずに断る（ticket_ids が並びでない・知らない欄 member_id・date が字でない）。口の 422（形の違う日付）は isError・status 422 でそのまま返る", async () => {
    const { w, mcp } = await setup();
    const a = await ticket(w, w.member);
    const before = mcp.calls.length;
    for (const args of [
      { date: jst(0), ticket_ids: a },
      { date: jst(0), ticket_ids: [a], member_id: w.admin.id },
      { date: 20261228, ticket_ids: [a] },
    ] as Row[]) {
      expect(failed(await tool(mcp, w.member, "commit_my_today", args)), JSON.stringify(args)).toBe(true);
    }
    expect(mcp.calls.length).toBe(before);
    const shaped = await tool(mcp, w.member, "get_my_today", { date: "12/28" });
    expect(shaped.isError).toBe(true);
    expect(shaped.sc["status"]).toBe(422);
    expect(await h.num("select count(*) as n from daily_plans where member_id = $1", [w.member.id])).toBe(0);
  });
});
