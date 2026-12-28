// K-2022「チケットのくり返しの MCP の道具（5 つ）」の試験（本物の Postgres・本物の口の入口・本物の /mcp の口）。
// テストの名前の頭の行 ID（K2022-MCP-…）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。
//   道具の定義は apps/api/src/mcp/tools/ticket-repeat.ts の export const tools（型 McpTool の並び）。道具は口を中で呼ぶだけで、判定を別に持たない：
//     get_ticket_repeat → getTicketRepeat／list_ticket_repeats → listTicketRepeats／set_ticket_repeat → setTicketRepeat／pause_ticket_repeat → pauseTicketRepeat／
//     set_ticket_skill → setTicketSkill
//   /mcp の口は K-1516 の試験の土台 mcp.harness.ts の mcpWorld。会社・人・チケットは確認項目の口の試験の土台 setupSpecs、口の道具は ticket-repeat.harness.ts。
//   tools/call の答え（toResult）：2xx は isError false・structuredContent＝口の体／2xx でない は isError true・structuredContent { status, code }。
//   入力の形の誤り（inputSchema の確かめ）は口を呼ばずに「入力を直してください：…」。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { Hook } from "../../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { setupSpecs, type Person, type World } from "../../features/F4/test-spec.harness.js";
import { REPEAT_HOOKS, REPEAT_OPS, dailyBody, repeatKit } from "../../features/F4/ticket-repeat.harness.js";
import { mcpWorld, tokenOf, type Any, type World as McpWorld } from "../mcp.harness.js";

const h = setupSpecs(REPEAT_HOOKS);
const k = repeatKit(h);
const API_SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src");
const TOOL_FILE = join(API_SRC, "mcp", "tools", "ticket_repeat.ts");

/** 道具の表（11_tickets/K-2022.md の実施事項「MCP」）：口・読むだけ・戻せない・まとまり・必須の欄 */
const TABLE: Record<string, { op: string; readOnly: boolean; group: string; required: string[] }> = {
  get_ticket_repeat: { op: "getTicketRepeat", readOnly: true, group: "view", required: ["ticket_id"] },
  list_ticket_repeats: { op: "listTicketRepeats", readOnly: true, group: "view", required: [] },
  set_ticket_repeat: { op: "setTicketRepeat", readOnly: false, group: "update", required: ["on", "ticket_id", "version"] },
  pause_ticket_repeat: {
    op: "pauseTicketRepeat",
    readOnly: false,
    group: "update",
    required: ["paused", "ticket_id", "version"],
  },
  set_ticket_skill: { op: "setTicketSkill", readOnly: false, group: "update", required: ["skill_id", "ticket_id"] },
};
const NAMES = Object.keys(TABLE).sort();

let w: World;
let world: McpWorld | null = null;
let opening: Promise<McpWorld> | null = null;
/** 道具と口の振る舞いを結んだ /mcp のアプリ（最初に呼んだ時に 1 回だけ作る。準備では道具のファイルを読まない） */
function mcpApp(): Promise<McpWorld> {
  opening ??= (async () => {
    const mine = (await import(TOOL_FILE)) as Any;
    const mod = (await import(join(API_SRC, "hooks", `${REPEAT_HOOKS[0]}.ts`))) as { register: HookModule };
    const hooks: Record<string, Hook> = mod.register.make({ appPool: h.f.pool } as unknown as HookDeps);
    world = await mcpWorld(h.f, w.tenantId, [w.writer, w.viewer, w.stranger], {
      tools: () => [...mine.tools],
      hooks,
      limits: Object.fromEntries(REPEAT_OPS.map((op) => [op, 100_000])),
    } as Any);
    return world;
  })();
  return opening;
}

interface Called {
  /** 呼べなかった（JSON-RPC の error か isError） */
  failed: boolean;
  /** 答えの本文（content の text をつないだ字） */
  text: string;
  sc: Record<string, unknown>;
}
let rpcId = 0;
async function send(who: Person, method: string, params: unknown): Promise<Record<string, unknown>> {
  const app = await mcpApp();
  rpcId += 1;
  const res = await app.post({ jsonrpc: "2.0", id: rpcId, method, params }, { authorization: `Bearer ${tokenOf(who)}` });
  expect(res.status, `${method} の HTTP の状態`).toBe(200);
  return (await res.json()) as Record<string, unknown>;
}
async function callTool(who: Person, name: string, args: Record<string, unknown>): Promise<Called> {
  const msg = await send(who, "tools/call", { name, arguments: args });
  const result = (msg["result"] as Record<string, unknown> | undefined) ?? {};
  const content = (result["content"] as { text?: string }[] | undefined) ?? [];
  const rpcError = msg["error"] as { message?: string } | undefined;
  return {
    failed: rpcError !== undefined || result["isError"] === true,
    text: [rpcError?.message ?? "", ...content.map((c) => c.text ?? "")].join("\n"),
    sc: (result["structuredContent"] as Record<string, unknown> | undefined) ?? {},
  };
}
/** now_time は呼ぶたびに進むので比べない */
const still = (v: unknown): Record<string, unknown> => ({ ...(v as Record<string, unknown>), now_time: "" });

beforeAll(async () => {
  w = await h.world("K2022 MCP の会社");
  for (const op of REPEAT_OPS) h.limit(op, 100_000);
}, 60_000);

describe("K-2022 チケットのくり返しの MCP の道具", () => {
  it("K2022-MCP-001 道具の表：tools は 5 つ・名前ごとに口・読むだけ・戻せない（どれも false）・まとまり・カード無し・必須の欄が表のとおり。tools/list に 5 つとも出る", async () => {
    const mod = (await import(TOOL_FILE)) as { tools: Record<string, unknown>[] };
    expect(mod.tools.map((t) => t["name"] as string).sort()).toEqual(NAMES);
    for (const t of mod.tools) {
      const want = TABLE[t["name"] as string]!;
      expect(t["operationIds"], t["name"] as string).toEqual([want.op]);
      expect(t["readOnly"], t["name"] as string).toBe(want.readOnly);
      expect(t["destructive"], t["name"] as string).toBe(false);
      expect(t["group"], t["name"] as string).toBe(want.group);
      expect(t["card"], t["name"] as string).toBeNull();
      const schema = t["inputSchema"] as { required?: string[]; additionalProperties?: boolean };
      expect([...(schema.required ?? [])].sort(), t["name"] as string).toEqual(want.required);
      expect(schema.additionalProperties, t["name"] as string).toBe(false);
    }
    const listed = await send(w.writer, "tools/list", {});
    const shown = ((listed["result"] as { tools?: { name: string }[] } | undefined)?.tools ?? []).map((t) => t.name);
    expect(shown.filter((n) => NAMES.includes(n)).sort()).toEqual(NAMES);
  });

  it("K2022-MCP-002 読む道具：get_ticket_repeat・list_ticket_repeats の structuredContent.data は、口を直に呼んだ答えと同じ鍵と値", async () => {
    const t = await h.ticket(w, { title: "道具で読むチケット" });
    await k.set(w.writer, t.id, dailyBody(0));
    const got = await callTool(w.writer, "get_ticket_repeat", { ticket_id: t.id });
    expect(got.failed, got.text).toBe(false);
    expect(still(got.sc["data"])).toEqual(still(await k.read(w.writer, t.id)));

    const listed = await callTool(w.writer, "list_ticket_repeats", {});
    expect(listed.failed, listed.text).toBe(false);
    const direct = await h.json(await k.list(w.writer));
    expect(listed.sc["data"]).toEqual(direct.data);
    expect((listed.sc["data"] as { ticket_id: string }[]).map((x) => x.ticket_id)).toContain(t.id);
  });

  it("K2022-MCP-003 書く道具：set_ticket_repeat で毎日 07:30 を入れ pause_ticket_repeat で止めると、表の行は enabled・07:30・paused・version 2、証跡が 1 つずつ", async () => {
    const t = await h.ticket(w);
    const set = await callTool(w.writer, "set_ticket_repeat", { ticket_id: t.id, ...dailyBody(0, { time: "07:30" }) });
    expect(set.failed, set.text).toBe(false);
    expect(set.sc["data"]).toMatchObject({ ticket_id: t.id, on: true, time: "07:30", version: 1 });
    const stop = await callTool(w.writer, "pause_ticket_repeat", { ticket_id: t.id, paused: true, version: 1 });
    expect(stop.failed, stop.text).toBe(false);
    expect(stop.sc["data"]).toMatchObject({ paused: true, next_kind: "paused", version: 2 });
    expect(await k.rule(t.id)).toMatchObject({ enabled: true, run_time: "07:30", paused: true, version: 2 });
    expect(await k.audits(w, "set", t.id)).toBe(1);
    expect(await k.audits(w, "pause", t.id)).toBe(1);
  });

  it("K2022-MCP-004 断り：読むだけの人の set は status 403／古い version は status 409・code E-RPT-002／見えない人の get は status 404／ticket_id を付けない get は呼べず「入力を直してください」。表の行は変わらない", async () => {
    const t = await h.ticket(w);
    await k.set(w.writer, t.id, dailyBody(0));
    const next = { ticket_id: t.id, ...dailyBody(1, { time: "08:00" }) };

    const viewer = await callTool(w.viewer, "set_ticket_repeat", next);
    expect(viewer.failed).toBe(true);
    expect(viewer.sc).toMatchObject({ status: 403 });

    const stale = await callTool(w.writer, "set_ticket_repeat", { ...next, version: 0 });
    expect(stale.failed).toBe(true);
    expect(stale.sc).toMatchObject({ status: 409, code: "E-RPT-002" });

    const hidden = await callTool(w.stranger, "get_ticket_repeat", { ticket_id: t.id });
    expect(hidden.failed).toBe(true);
    expect(hidden.sc).toMatchObject({ status: 404 });

    const shape = await callTool(w.writer, "get_ticket_repeat", {});
    expect(shape.failed).toBe(true);
    expect(shape.text).toContain("入力を直してください");

    expect(await k.rule(t.id)).toMatchObject({ run_time: "06:00", version: 1 });
    expect(await k.audits(w, "set", t.id)).toBe(1);
  });

  it("K2022-MCP-005 使うスキルの道具：set_ticket_skill で配られたスキルを選ぶと skill は { id, name }・表は 1 行、skill_id null で外すと null・0 行。配られていないスキルは isError で status 409・code E-RPT-005", async () => {
    const t = await h.ticket(w, { title: "道具でスキルを選ぶチケット" });
    const sid = await k.skillSeed(w, { name: "発注ナビを読む" });
    const picked = await callTool(w.writer, "set_ticket_skill", { ticket_id: t.id, skill_id: sid });
    expect(picked.failed, picked.text).toBe(false);
    expect((picked.sc["data"] as { skill: unknown }).skill).toEqual({ id: sid, name: "発注ナビを読む" });
    expect(await k.skillRows(t.id)).toEqual([{ distribution_id: sid }]);

    const cleared = await callTool(w.writer, "set_ticket_skill", { ticket_id: t.id, skill_id: null });
    expect(cleared.failed, cleared.text).toBe(false);
    expect((cleared.sc["data"] as { skill: unknown }).skill).toBeNull();
    expect(await k.skillRows(t.id)).toEqual([]);

    const notDealt = await k.skillSeed(w, { name: "配られていない", deal: false });
    const refused = await callTool(w.writer, "set_ticket_skill", { ticket_id: t.id, skill_id: notDealt });
    expect(refused.failed).toBe(true);
    expect(refused.sc).toMatchObject({ status: 409, code: "E-RPT-005" });
    expect(await k.skillRows(t.id)).toEqual([]);
  });
});
