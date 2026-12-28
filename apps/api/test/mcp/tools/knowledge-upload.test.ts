// K-2034「ナレッジのアップロード」の MCP の道具 2 つ（get_knowledge_upload_rules・upload_knowledge_file）の試験。行 ID は 11_tickets/K-2034.md の表と 1 対 1。
//   道具は口（api）と上げ先への送り（ctx.send・関門 C1）を順に呼ぶだけ。ここでは 2 つを置き換え、何を・どの順で呼び、何を返すかを見る
//   （口の振る舞いは features/F9/knowledge-upload.test.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import type { ApiReply, McpTool, ToolContext } from "../../../src/mcp/types.js";

const toolOf = async (name: string): Promise<McpTool> => {
  const { tools } = await import("../../../src/mcp/tools/knowledge_upload.js");
  const t = (tools as readonly McpTool[]).find((x) => x.name === name);
  if (!t) throw new Error(`道具が無い：${name}`);
  return t;
};
const TARGET = { id: "u1", upload_url: "https://put.test/a", done_url: "https://api.test/done", expires_at: "x" };
interface Log {
  calls: { op: string; body: unknown }[];
  sent: { url: string; method: string }[];
}
const setup = (start: ApiReply, sends: ApiReply[] = []) => {
  const log: Log = { calls: [], sent: [] };
  const api = async (op: string, call?: { body?: unknown }): Promise<ApiReply> => {
    log.calls.push({ op, body: call?.body });
    return start;
  };
  const ctx = {
    openLink: (path: string) => `https://app.kaname.test${path}`,
    send: async (url: string, init: { method: string }) => {
      log.sent.push({ url, method: init.method });
      return sends.shift() ?? { status: 200, body: {} };
    },
  } as unknown as ToolContext;
  return { api, ctx, log };
};
const b64 = (n: number) => Buffer.alloc(n, 0x61).toString("base64");
const FILE = { shelf: "me", name: "手順.txt", content_type: "text/plain", content_base64: b64(5) };

describe("K-2034 ナレッジのアップロードの道具", () => {
  it("K2034-MCP-001 上げ先を求める → 置く → 上げ終わり、の順に 1 回ずつ。答えはできたページの id。体に base64 を渡さない", async () => {
    const s = setup({ status: 201, body: { data: TARGET } }, [
      { status: 200, body: {} },
      { status: 200, body: { data: { id: "page-1", size: 5 } } },
    ]);
    const t = await toolOf("upload_knowledge_file");
    expect([t.group, t.readOnly, t.destructive, t.card]).toEqual(["knowledge", false, false, null]);
    const r = await t.run(FILE, s.api, s.ctx);
    expect(r.isError ?? false).toBe(false);
    expect(JSON.stringify(r.structuredContent)).toContain("page-1");
    expect(s.log.calls).toEqual([
      { op: "uploadKnowledgeFile", body: { shelf: "me", name: "手順.txt", content_type: "text/plain", size: 5 } },
    ]);
    expect(s.log.sent).toEqual([
      { url: TARGET.upload_url, method: "PUT" },
      { url: TARGET.done_url, method: "POST" },
    ]);
  });

  it("K2034-MCP-002 base64 でない・合わせて 3MB を超える物は口を呼ばずに断る。口・上げ終わりの断りはそのまま断りになり、先へ進まない", async () => {
    const t = await toolOf("upload_knowledge_file");
    for (const content of ["あ", "", b64(3 * 1024 * 1024 + 1)]) {
      const s = setup({ status: 201, body: { data: TARGET } });
      expect((await t.run({ ...FILE, content_base64: content }, s.api, s.ctx)).isError).toBe(true);
      expect(s.log.calls).toEqual([]);
    }
    const no = setup({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
    expect((await t.run(FILE, no.api, no.ctx)).isError).toBe(true);
    expect(no.log.sent).toEqual([]);
    const late = setup({ status: 201, body: { data: TARGET } }, [
      { status: 200, body: {} },
      { status: 415, body: { error: "unsupported", code: "E-KNW-131" } },
    ]);
    expect((await t.run(FILE, late.api, late.ctx)).isError).toBe(true);
    const rules = setup({ status: 200, body: { data: { max_bytes: 1 } } });
    const g = await toolOf("get_knowledge_upload_rules");
    expect(g.readOnly).toBe(true);
    await g.run({}, rules.api, rules.ctx);
    expect(rules.log.calls.map((c) => c.op)).toEqual(["getKnowledgeUploadRules"]);
  });
});
