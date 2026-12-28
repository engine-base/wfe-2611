// K-2024「AI の動かし方」の MCP の道具 3 つ（get_llm_routes・update_llm_routes・acknowledge_llm_overage）の試験
//   （本物の Postgres・本物の口の入口・本物の /mcp の口）。行 ID（K2024-MCP-…）は 11_tickets/K-2024.md の表と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 会社と人は口の試験と同じ土台（apps/api/test/features/F10/me.harness.ts の setupMe）。/mcp の口は K-1516 の土台 mcp.harness.ts の mcpWorld。
//   道具は口（API）を中で呼ぶだけで判定を別に持たないので、断り・行の変わりは口の答えと同じ。
//   tools/call の答え：2xx は isError false・structuredContent ＝口の体／2xx でない は isError true・structuredContent { status, code }。
//   入力の形の誤り（inputSchema の確かめ）は、口を呼ばずに断る（JSON-RPC の error か isError true）。
//   道具の定義は apps/api/src/mcp/tools/llm-routes.ts の export const tools（型 McpTool の並び）
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { setupMe, type MeWorld, type P } from "../../features/F10/me.harness.js";
import { mcpWorld, tokenOf, type Any, type World as McpWorld } from "../mcp.harness.js";

const h = setupMe("llm-routes.ts");
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src");
const TOOLS_FILE = join(SRC, "mcp", "tools", "llm-routes.ts");
const HOOKS_FILE = join(SRC, "hooks", "llm-routes.ts");
const NAMES = ["acknowledge_llm_overage", "get_llm_routes", "update_llm_routes"];
const MAN = 10_000;

/** 道具の表：口・読むだけ・戻せない・まとまり・必須の欄。カードはどれも無し */
const TABLE: Record<string, { op: string; readOnly: boolean; group: string; required: string[] }> = {
  get_llm_routes: { op: "getLlmRoutes", readOnly: true, group: "settings_read", required: [] },
  update_llm_routes: {
    op: "updateLlmRoutes",
    readOnly: false,
    group: "settings_write",
    required: ["default_route", "offline_route"],
  },
  acknowledge_llm_overage: { op: "ackLlmOverage", readOnly: false, group: "settings_write", required: [] },
};

interface Out {
  /** 呼べなかった（JSON-RPC の error か isError） */
  failed: boolean;
  sc: Record<string, unknown>;
}

/** その会社の人たちで MCP のアプリを 1 つ作る（口の振る舞いは本物の hooks のファイル） */
async function connect(w: MeWorld): Promise<McpWorld> {
  await h.ready();
  const mine = (await import(TOOLS_FILE)) as Any;
  const reg = (await import(HOOKS_FILE)) as { register: HookModule };
  return mcpWorld(h.f, w.tenantId, [w.admin, w.member] as Any, {
    tools: () => [...mine.tools],
    hooks: reg.register.make({ appPool: h.f.pool } as unknown as HookDeps),
    limits: { getLlmRoutes: 100_000, updateLlmRoutes: 100_000, ackLlmOverage: 100_000 },
  } as Any);
}
let seq = 0;
async function send(mcp: McpWorld, who: P, method: string, params: unknown): Promise<Record<string, unknown>> {
  seq += 1;
  const r = await mcp.post(
    { jsonrpc: "2.0", id: seq, method, params },
    { authorization: `Bearer ${tokenOf(who as Any)}` },
  );
  expect(r.status, `${method} の HTTP の状態`).toBe(200);
  return (await r.json()) as Record<string, unknown>;
}
async function tool(mcp: McpWorld, who: P, name: string, args: Record<string, unknown> = {}): Promise<Out> {
  const msg = await send(mcp, who, "tools/call", { name, arguments: args });
  const res = (msg["result"] as Record<string, unknown> | undefined) ?? {};
  return {
    failed: msg["error"] !== undefined || res["isError"] === true,
    sc: (res["structuredContent"] as Record<string, unknown> | undefined) ?? {},
  };
}
const monthStart = (): string => {
  const jst = new Date(Date.now() + 9 * 3_600_000);
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), 1)).toISOString().slice(0, 10);
};
const reached = (tenantId: string, tokens: number) =>
  h.f.admin.query(
    "insert into usage_meters (tenant_id, meter_key, period_start, value, limit_value) values ($1, 'llm.managed.anthropic.tokens', $2::date, $3, $4)",
    [tenantId, monthStart(), tokens, 100 * MAN],
  );
const calledOps = (mcp: McpWorld): string[] => mcp.calls.map((c) => c.op);

describe("K-2024 AI の動かし方の MCP の道具", () => {
  it("K2024-MCP-001 道具の定義：3 つの名前・口・読むだけは get だけ・戻せない物は無い・まとまりは settings_read と settings_write・カード無し・必須の欄。tools/list にも 3 つ出る", async () => {
    const mod = (await import(TOOLS_FILE)) as { tools: Record<string, unknown>[] };
    expect(mod.tools.map((t) => t["name"]).sort()).toEqual(NAMES);
    for (const t of mod.tools) {
      const want = TABLE[t["name"] as string]!;
      expect(t["operationIds"], String(t["name"])).toEqual([want.op]);
      expect(t["readOnly"], String(t["name"])).toBe(want.readOnly);
      expect(t["destructive"], String(t["name"])).toBe(false);
      expect(t["group"], String(t["name"])).toBe(want.group);
      expect(t["card"], String(t["name"])).toBeNull();
      const schema = t["inputSchema"] as { required?: string[]; additionalProperties?: boolean };
      expect([...(schema.required ?? [])].sort(), String(t["name"])).toEqual(want.required);
      expect(schema.additionalProperties, String(t["name"])).toBe(false);
    }
    const w = await h.world();
    const mcp = await connect(w);
    const listed = (
      ((await send(mcp, w.admin, "tools/list", {}))["result"] as { tools?: { name: string }[] } | undefined)?.tools ?? []
    )
      .map((t) => t.name)
      .filter((n) => NAMES.includes(n));
    expect(listed.sort()).toEqual(NAMES);
  });

  it("K2024-MCP-002 get_llm_routes：管理者には口の体と同じ中身・メンバーには 403", async () => {
    const w = await h.world();
    const mcp = await connect(w);
    await reached(w.tenantId, 62 * MAN);
    const direct = await h.json(await h.call(w.admin, "GET", "/llm-routes"));
    const got = await tool(mcp, w.admin, "get_llm_routes");
    expect(got.failed).toBe(false);
    expect(got.sc["data"]).toEqual(direct["data"]);
    expect((got.sc["data"] as { usage: { managed: unknown } }).usage.managed).toEqual({
      tokens: 62 * MAN,
      limit: 100 * MAN,
    });

    const denied = await tool(mcp, w.member, "get_llm_routes");
    expect(denied.failed).toBe(true);
    expect(denied.sc["status"]).toBe(403);
  });

  it("K2024-MCP-003 update_llm_routes：bridge と wait は通る・選べない道は 409 と E-LLM-005・入力の形の誤りは口を呼ばずに断る", async () => {
    const w = await h.world();
    const mcp = await connect(w);
    const ok = await tool(mcp, w.admin, "update_llm_routes", { default_route: "bridge", offline_route: "wait" });
    expect(ok.failed).toBe(false);
    expect((ok.sc["data"] as { default_route: string }).default_route).toBe("bridge");

    const no = await tool(mcp, w.admin, "update_llm_routes", { default_route: "managed", offline_route: "wait" });
    expect(no.failed).toBe(true);
    expect(no.sc["status"]).toBe(409);
    expect(no.sc["code"]).toBe("E-LLM-005");

    const before = calledOps(mcp).filter((op) => op === "updateLlmRoutes").length;
    for (const args of [
      { default_route: "bridge" },
      { default_route: "company-key", offline_route: "wait" },
      { default_route: "bridge", offline_route: "wait", provider: "anthropic" },
    ]) {
      const bad = await tool(mcp, w.admin, "update_llm_routes", args);
      expect(bad.failed, JSON.stringify(args)).toBe(true);
    }
    expect(calledOps(mcp).filter((op) => op === "updateLlmRoutes").length).toBe(before);
    expect(await h.num("select count(*) as n from llm_routes where tenant_id = $1", [w.tenantId])).toBe(0);
  });

  it("K2024-MCP-004 acknowledge_llm_overage：上限に届いた会社は今月の印と証跡 1・届いていない会社は 409 と E-LLM-006", async () => {
    const w = await h.world();
    const mcp = await connect(w);
    await reached(w.tenantId, 100 * MAN);
    const done = await tool(mcp, w.admin, "acknowledge_llm_overage");
    expect(done.failed).toBe(false);
    expect((done.sc["data"] as { overage_acknowledged: boolean }).overage_acknowledged).toBe(true);
    expect(
      (
        await h.one<{ p: string }>(
          "select overage_ack_period::text as p from llm_routes where tenant_id = $1 and deleted_at is null",
          [w.tenantId],
        )
      ).p,
    ).toBe(monthStart());
    expect(await h.audits(w.tenantId, "llm_routes.overage_ack")).toBe(1);

    const w2 = await h.world();
    const mcp2 = await connect(w2);
    await reached(w2.tenantId, 62 * MAN);
    const under = await tool(mcp2, w2.admin, "acknowledge_llm_overage");
    expect(under.failed).toBe(true);
    expect(under.sc["status"]).toBe(409);
    expect(under.sc["code"]).toBe("E-LLM-006");
    expect(await h.audits(w2.tenantId, "llm_routes.overage_ack")).toBe(0);
  });
});
