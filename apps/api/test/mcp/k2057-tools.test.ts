// K-2057 の MCP の道具の試験（口も DB も立てない）。道具 list_conversations が、q と starred を口 listConversations の問い合わせにどう写すかを見る。
//   口そのものの決まりは apps/api/test/features/F5/k2057-conversation-find.test.ts が見る。行 ID は 11_tickets/K-2057.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { tools } from "../../src/mcp/tools/conversations.js";

interface Call {
  op: string;
  query: Record<string, string> | undefined;
}
const tool = tools.find((t) => t.name === "list_conversations")!;
const ctx = { openLink: (p: string) => `https://kaname.test${p}` } as unknown as Parameters<typeof tool.run>[2];

describe("K-2057 MCP の道具 list_conversations", () => {
  it("K2057-MCP-001 q（字）と starred（真偽）を受け、渡した時だけ問い合わせに入る（starred は true・false の字になる）。説明に q・starred・hit の訳が在る", async () => {
    const calls: Call[] = [];
    const api = (async (op: string, a: { query?: Record<string, string> } = {}) => {
      calls.push({ op, query: a.query });
      return { status: 200, body: { data: [], meta: { limit: 30, cursor: null } } };
    }) as unknown as Parameters<typeof tool.run>[1];
    expect(tool.inputSchema.properties["q"]).toMatchObject({ type: "string" });
    expect(tool.inputSchema.properties["starred"]).toMatchObject({ type: "boolean" });
    for (const word of ["q ", "starred", "hit"]) expect(tool.description).toContain(word);
    await tool.run({ q: "見積", starred: true }, api, ctx);
    await tool.run({ starred: false }, api, ctx);
    await tool.run({}, api, ctx);
    expect(calls).toEqual([
      { op: "listConversations", query: { q: "見積", starred: "true" } },
      { op: "listConversations", query: { starred: "false" } },
      { op: "listConversations", query: {} },
    ]);
  });
});
