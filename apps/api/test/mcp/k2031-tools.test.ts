// K-2031「本線に入れた画面と下絵の違いの直し」のうち、MCP の道具の試験（実装より先に積む・DB も口も立てない）。
//   道具は今の口を中で呼ぶだけ（K-1516 の CallApi）。ここでは CallApi を控えの偽物にして、道具が「どの口を・どの入力で」呼び、答えをどう写すかだけを言い当てる。
//   口そのものの決まり（役・行の守り・値）は apps/api/test/features/F3/app-devices.test.ts・F5/k2031-thread-list.test.ts・F10/k2031-notify-push.test.ts が見る。
//   道具のファイルは試験の中で読む（まだ無いファイルを準備で読んで準備ごと落とさない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2031.md の表と 1 対 1
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

interface ApiArgs {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}
interface ApiReply {
  status: number;
  body: unknown;
}
type CallApi = (operationId: string, a?: ApiArgs) => Promise<ApiReply>;
interface Result {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
interface Tool {
  name: string;
  description: string;
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  inputSchema: { properties: Record<string, { type: string; description?: string }>; required?: readonly string[] };
  run: (input: Record<string, unknown>, api: CallApi, ctx: unknown) => Promise<Result>;
}
const ctx = {
  tenantId: "0193c5a0-0000-7000-8000-00000000aaaa",
  memberId: "0193c5a0-0000-7000-8000-00000000bbbb",
  clientName: "k2031",
  openLink: (p: string) => `https://kaname.test${p}`,
};
const DEVICE = "0193c5a0-0000-7000-8000-0000000de001";

/** 呼ばれた物を控え、決めた答えを返す偽の口 */
function record(reply: ApiReply) {
  const calls: { op: string; a: ApiArgs }[] = [];
  const api: CallApi = async (op, a = {}) => {
    calls.push({ op, a });
    return reply;
  };
  return { api, calls };
}
const TOOLS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "mcp", "tools");
async function toolsOf(file: string): Promise<readonly Tool[]> {
  const mod = (await import(join(TOOLS_DIR, `${file}.ts`))) as { tools: readonly Tool[] };
  return mod.tools;
}
async function tool(file: string, name: string): Promise<Tool> {
  const t = (await toolsOf(file)).find((x) => x.name === name);
  if (!t) throw new Error(`道具 ${name} が ${file}.ts に無い`);
  return t;
}

describe("K-2031 MCP の道具", () => {
  it("K2031-MCP-001 list_my_app_devices：読むだけの道具（readOnly・card 無し・group self）で、口 listMyAppDevices を入力なしで 1 回呼び、200 の体をそのまま structuredContent に写す", async () => {
    const t = await tool("app_devices", "list_my_app_devices");
    expect({ ro: t.readOnly, d: t.destructive, g: t.group, c: t.card, ops: [...t.operationIds] }).toEqual({
      ro: true,
      d: false,
      g: "self",
      c: null,
      ops: ["listMyAppDevices"],
    });
    expect(Object.keys(t.inputSchema.properties)).toEqual([]);
    const body = { data: [{ id: DEVICE, platform: "ios", permission: "pending" }], meta: { limit: 20 } };
    const r = record({ status: 200, body });
    const out = await t.run({}, r.api, ctx);
    expect(r.calls.map((c) => c.op)).toEqual(["listMyAppDevices"]);
    expect(out.isError ?? false).toBe(false);
    expect(out.structuredContent).toEqual(body);
  });

  it("K2031-MCP-002 ask_my_app_device_permission：id（uuid・必須）だけを受け、口 askMyAppDevicePermission を params.id（小文字）で 1 回呼ぶ。200 は { id, asked_at } を写し、409 は isError と { status: 409, code: CONFLICT }。端末を載せる口 putMyAppDevice を呼ぶ道具は 1 つも無い", async () => {
    const t = await tool("app_devices", "ask_my_app_device_permission");
    expect({ ro: t.readOnly, d: t.destructive, g: t.group, ops: [...t.operationIds] }).toEqual({
      ro: false,
      d: false,
      g: "self",
      ops: ["askMyAppDevicePermission"],
    });
    expect(Object.keys(t.inputSchema.properties)).toEqual(["id"]);
    expect(t.inputSchema.required).toEqual(["id"]);
    expect(t.inputSchema.properties["id"]?.description).toContain("uuid");
    const okBody = { id: DEVICE, asked_at: "2026-12-28T00:00:00.000Z" };
    const ok = record({ status: 200, body: okBody });
    const out = await t.run({ id: DEVICE.toUpperCase() }, ok.api, ctx);
    expect(ok.calls).toEqual([{ op: "askMyAppDevicePermission", a: { params: { id: DEVICE } } }]);
    expect(out.structuredContent).toEqual(okBody);
    const ng = record({ status: 409, body: { error: "この端末は、通知の許可を待っていません", code: "CONFLICT" } });
    const bad = await t.run({ id: DEVICE }, ng.api, ctx);
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toMatchObject({ status: 409, code: "CONFLICT" });
    const all = await toolsOf("app_devices");
    expect(all.map((x) => x.name)).toEqual(["list_my_app_devices", "ask_my_app_device_permission"]);
    expect(all.flatMap((x) => [...x.operationIds])).not.toContain("putMyAppDevice");
  });

  it("K2031-MCP-003 list_conversations：入力 kinds（字・「clone,ticket」の形）が足され、渡した時だけ口 listConversations の query.kinds にそのまま入る。渡さなければ query に kinds の鍵は無い（今までどおり）", async () => {
    const t = await tool("conversations", "list_conversations");
    expect(Object.keys(t.inputSchema.properties).sort()).toEqual(["cursor", "kinds", "limit", "q", "starred"]); // q と starred は K-2057
    expect(t.inputSchema.properties["kinds"]?.type).toBe("string");
    expect(t.description).toContain("kinds");
    const a = record({ status: 200, body: { data: [], meta: { limit: 30, cursor: null } } });
    await t.run({ kinds: "clone,ticket", limit: 10 }, a.api, ctx);
    expect(a.calls).toEqual([{ op: "listConversations", a: { query: { limit: "10", kinds: "clone,ticket" } } }]);
    const b = record({ status: 200, body: { data: [], meta: { limit: 30, cursor: null } } });
    await t.run({}, b.api, ctx);
    expect(b.calls).toEqual([{ op: "listConversations", a: { query: {} } }]);
    const ng = record({ status: 422, body: { error: "入力を確かめてください", code: "VALIDATION", field: "kinds" } });
    const bad = await t.run({ kinds: "draft" }, ng.api, ctx);
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toMatchObject({ status: 422 });
  });

  it("K2031-MCP-004 知らせの設定の道具：update_notification_settings は events の行の push をそのまま口 updateNotificationSettings の体に渡し、409 E-ME-040 は isError で写す。get と update の説明に「プッシュ」が入る", async () => {
    const get = await tool("self", "get_notification_settings");
    const upd = await tool("self", "update_notification_settings");
    expect(get.description).toContain("プッシュ");
    expect(upd.inputSchema.properties["events"]?.description).toContain("push");
    const body = { events: [{ key: "notice", bell: true, mail: false, push: true }] };
    const ok = record({ status: 200, body: { channels: ["bell", "mail", "push"], events: [] } });
    const out = await upd.run(body, ok.api, ctx);
    expect(ok.calls).toEqual([{ op: "updateNotificationSettings", a: { body } }]);
    expect(out.structuredContent).toMatchObject({ channels: ["bell", "mail", "push"] });
    const ng = record({ status: 409, body: { error: "この知らせは切れません", code: "E-ME-040" } });
    const bad = await upd.run({ events: [{ key: "new_device", push: false }] }, ng.api, ctx);
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toMatchObject({ status: 409, code: "E-ME-040" });
  });
});
