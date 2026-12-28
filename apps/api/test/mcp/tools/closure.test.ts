// K-2027「退会する」の MCP の道具の試験。行 ID（K2027-MCP-…）は 11_tickets/K-2027.md の表と 1 対 1。
//   道具は 1 つだけ：get_workspace_closure（読むだけ・口 getWorkspaceClosure を 1 回呼ぶ・まとまり settings_read・カードなし）。
//   申し込む・取り消すは道具にしない（本人確認 always・戻せない。前からの requestWorkspaceDeletion と同じ扱い）。
//   本物の Postgres・本物の口の入口と振る舞い（土台 account-close.harness.ts）。MCP の口は K-1516 の registerMcp を同じアプリに結ぶ（mcp.harness.ts の mcpWorld）。
//   tools/call の答え（toResult）：2xx は isError false・structuredContent ＝口の体／2xx でない は isError true・structuredContent ちょうど { status, code }
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   まだ無いファイル（道具・口の振る舞い）は試験の本体（it の中）で読む（切る段の smoke で準備ごと落とさない・answer=8f745003d023）
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Hook } from "../../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { HOOK_FILE, SRC, setupClose } from "../../features/F10/account-close.harness.js";
import type { Person } from "../../features/fixture.js";
import { mcpWorld, tokenOf, type Any, type World as McpWorld } from "../mcp.harness.js";

const WS = "株式会社K2027M";
const w = setupClose(WS);
const TOOL = "get_workspace_closure";

let mcp: McpWorld | null = null;
let wiring: Promise<void> | null = null;
const ready = (): Promise<void> =>
  (wiring ??= (async () => {
    const mine = (await import(join(SRC, "mcp", "tools", "closure.ts"))) as Any;
    const hooks: Record<string, Hook> = {};
    const m = (await import(HOOK_FILE)) as { register: HookModule };
    Object.assign(hooks, m.register.make({ appPool: w.f.pool } as unknown as HookDeps));
    mcp = await mcpWorld(w.f, w.T.tenantId, [w.admin, w.member], {
      tools: () => [...mine.tools],
      hooks,
      limits: { getWorkspaceClosure: 100_000 },
    } as Any);
  })());

interface Rpc {
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}
let seq = 0;
async function rpc(who: Person, method: string, params: unknown): Promise<Rpc> {
  await ready();
  const r = await mcp!.post({ jsonrpc: "2.0", id: ++seq, method, params }, { authorization: `Bearer ${tokenOf(who)}` });
  expect(r.status, `${method} の HTTP の状態`).toBe(200);
  return (await r.json()) as Rpc;
}
const call = async (who: Person, args: Record<string, unknown> = {}) => {
  const res = (await rpc(who, "tools/call", { name: TOOL, arguments: args })).result ?? {};
  return {
    isError: res["isError"] === true,
    sc: (res["structuredContent"] as Record<string, unknown> | undefined) ?? {},
  };
};

describe("K-2027 MCP の道具 get_workspace_closure", () => {
  it("K2027-MCP-001 道具の表：get_workspace_closure が 1 つ出る（読むだけ＝readOnlyHint 真・destructiveHint 偽・入力は空の物・カードの印は無い）。申し込む・取り消すの道具（request_workspace_closure・cancel_workspace_closure）は出ない。定義は operationIds [getWorkspaceClosure]・group settings_read・card null", async () => {
    await w.reset();
    const tools = ((await rpc(w.admin, "tools/list", {})).result?.["tools"] as Record<string, unknown>[]) ?? [];
    const names = tools.map((t) => t["name"]);
    expect(names.filter((n) => n === TOOL).length).toBe(1);
    expect(names).not.toContain("request_workspace_closure");
    expect(names).not.toContain("cancel_workspace_closure");
    const t = tools.find((x) => x["name"] === TOOL)!;
    expect(t["annotations"]).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(t["inputSchema"]).toMatchObject({ type: "object", properties: {}, additionalProperties: false });
    expect((t["_meta"] as { ui?: unknown } | undefined)?.ui).toBeUndefined();
    const mine = (await import(join(SRC, "mcp", "tools", "closure.ts"))) as Any;
    expect(mine.tools.length).toBe(1);
    expect(mine.tools[0]).toMatchObject({
      name: TOOL,
      operationIds: ["getWorkspaceClosure"],
      readOnly: true,
      destructive: false,
      group: "settings_read",
      card: null,
    });
  });

  it("K2027-MCP-002 管理者が呼ぶ：isError 偽・structuredContent は口の体そのまま（data.workspace.name・data.closure.status none・data.erased 11・data.kept 3）。手続き中の会社では status pending・days_left 30", async () => {
    await w.reset();
    const a = await call(w.admin);
    expect(a.isError).toBe(false);
    const d = a.sc["data"] as Record<string, unknown>;
    expect((d["workspace"] as { name: string }).name).toBe(WS);
    expect((d["closure"] as { status: string }).status).toBe("none");
    expect((d["erased"] as unknown[]).length).toBe(11);
    expect((d["kept"] as unknown[]).length).toBe(3);
    expect((await w.hit("POST", w.admin, { body: { confirm_name: WS } })).status).toBe(200);
    const b = await call(w.admin);
    expect((b.sc["data"] as { closure: Record<string, unknown> }).closure).toMatchObject({ status: "pending", days_left: 30 });
    expect((await w.events()).length).toBe(1);
  });

  it("K2027-MCP-003 メンバーが呼ぶ：isError 真・structuredContent はちょうど { status: 403, code: FORBIDDEN }（会社の名前も消える物の表も載らない）", async () => {
    await w.reset();
    const m = await call(w.member);
    expect(m.isError).toBe(true);
    expect(m.sc).toEqual({ status: 403, code: "FORBIDDEN" });
  });

  it("K2027-MCP-004 入力に知らない欄（confirm_name）を付けて呼ぶ：呼べない（JSON-RPC の error か isError 真）・口は書かない＝手続きの行は 0 のまま", async () => {
    await w.reset();
    const res = await rpc(w.admin, "tools/call", { name: TOOL, arguments: { confirm_name: WS } });
    expect(res.error !== undefined || res.result?.["isError"] === true).toBe(true);
    expect((await w.events()).length).toBe(0);
  });
});
