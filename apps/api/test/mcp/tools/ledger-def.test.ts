// K-2018「台帳の形の MCP の道具 6 つ（読む・台帳を足す・形を保存する・マネージャーに頼む・埋める頼みを読む・埋めた値を届ける）」の試験（本物の Postgres・本物の口の入口・本物の /mcp の口）。
// テストの名前の頭の行 ID（K2018-MCP-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 道具は口を中で 1 回呼んで答えを写すだけ（判定を別に持たない）。だから断りと行の変わりは口の答えと同じになる：
//   list_ledger_defs   → listLedgerDefs（読むだけ・まとまり settings_read）
//   create_ledger_def  → createLedgerDef（まとまり settings_write）
//   update_ledger_def  → updateLedgerDef（まとまり settings_write・渡さなかった段階と項目は消えるので destructive）
//   ask_ledger_def_manager → askLedgerDefManager（まとまり settings_write）
//   list_ledger_fills  → listLedgerFills（読むだけ・まとまり settings_read）
//   report_ledger_fill → reportLedgerFill（まとまり settings_write）
// 道具の定義は apps/api/src/mcp/tools/ledger_def.ts の export const tools。会社と人は設定の試験の土台（features/F9/settings.harness.ts）、
// /mcp の口は apps/api/test/mcp/mcp.harness.ts の mcpWorld（鍵は tokenOf(人)）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Hook } from "../../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { startSettings, type Settings, type World } from "../../features/F9/settings.harness.js";
import { mcpWorld, tokenOf, type Any, type World as McpWorld } from "../mcp.harness.js";

type Person = World["admin"];
type Bag = Record<string, unknown>;
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src");
const NAMES = [
  "ask_ledger_def_manager",
  "create_ledger_def",
  "list_ledger_defs",
  "list_ledger_fills",
  "report_ledger_fill",
  "update_ledger_def",
];
const TABLE: Record<string, { op: string; readOnly: boolean; destructive: boolean; group: string; required: string[] }> = {
  list_ledger_defs: { op: "listLedgerDefs", readOnly: true, destructive: false, group: "settings_read", required: [] },
  create_ledger_def: {
    op: "createLedgerDef",
    readOnly: false,
    destructive: false,
    group: "settings_write",
    required: ["name"],
  },
  update_ledger_def: {
    op: "updateLedgerDef",
    readOnly: false,
    destructive: true,
    group: "settings_write",
    required: ["fields", "id", "stages", "version"],
  },
  ask_ledger_def_manager: {
    op: "askLedgerDefManager",
    readOnly: false,
    destructive: false,
    group: "settings_write",
    required: [],
  },
  list_ledger_fills: { op: "listLedgerFills", readOnly: true, destructive: false, group: "settings_read", required: [] },
  report_ledger_fill: {
    op: "reportLedgerFill",
    readOnly: false,
    destructive: false,
    group: "settings_write",
    required: ["id", "values"],
  },
};
const LIMITS = Object.fromEntries(Object.values(TABLE).map((t) => [t.op, 100_000]));

let s: Settings;
let w: World;
let other: World;
let mcp: McpWorld | null = null;
let wiring: Promise<void> | null = null;
/** 道具と口の振る舞いを結んだ /mcp を 1 回だけ作る（準備では読まない。最初の呼び出しで読む） */
const ready = (): Promise<void> =>
  (wiring ??= (async () => {
    const mine = (await import(join(SRC, "mcp", "tools", "ledger_def.ts"))) as Any;
    const m = (await import(join(SRC, "hooks", "ledger-def.ts"))) as { register: HookModule };
    const hooks: Record<string, Hook> = m.register.make({ appPool: s.f.pool } as unknown as HookDeps);
    mcp = await mcpWorld(s.f, w.tenantId, [w.admin, w.member, other.admin], {
      tools: () => [...mine.tools],
      hooks,
      limits: LIMITS,
    } as Any);
  })());

let seq = 0;
/** /mcp に JSON-RPC を 1 通送り、result を返す（HTTP が 200 でなければ落とす） */
async function send(who: Person, method: string, params: unknown): Promise<Bag> {
  await ready();
  const r = await mcp!.post(
    { jsonrpc: "2.0", id: (seq += 1), method, params },
    { authorization: `Bearer ${tokenOf(who)}` },
  );
  expect(r.status, `${method} の HTTP の状態`).toBe(200);
  return (((await r.json()) as Bag)["result"] ?? {}) as Bag;
}
/** 道具を呼ぶ：isError と structuredContent */
async function use(who: Person, name: string, args: Bag): Promise<{ bad: boolean; sc: Bag }> {
  const res = await send(who, "tools/call", { name, arguments: args });
  return { bad: res["isError"] === true, sc: (res["structuredContent"] ?? {}) as Bag };
}
const allow = (x: World): Promise<unknown> =>
  s.f.admin.query(
    "insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id, scope_id) values ($1, $2, 'ledger_definitions', 'edit', null)",
    [x.tenantId, x.admin.id],
  );

beforeAll(async () => {
  s = await startSettings(["ledger-def"]);
  w = await s.world("台帳の形 MCP A");
  other = await s.world("台帳の形 MCP B");
  await allow(w);
  await allow(other);
}, 60_000);
afterAll(async () => {
  await s.close();
});

describe("K-2018 台帳の形の道具", () => {
  it("K2018-MCP-001 道具の表：ledger-def.ts の tools は 6 つ・名前ごとに口（operationIds は 1 つ）・読むだけ・戻せない・まとまりが表のとおり・カードは無し。tools/list に 6 つとも出て、必須の欄が表のとおり", async () => {
    const mod = (await import(join(SRC, "mcp", "tools", "ledger_def.ts"))) as { tools: Bag[] };
    expect(mod.tools.map((t) => t["name"]).sort()).toEqual(NAMES);
    for (const t of mod.tools) {
      const want = TABLE[t["name"] as string]!;
      expect(t["operationIds"], String(t["name"])).toEqual([want.op]);
      expect([t["readOnly"], t["destructive"], t["group"], t["card"]], String(t["name"])).toEqual([
        want.readOnly,
        want.destructive,
        want.group,
        null,
      ]);
    }
    const shown = ((await send(w.admin, "tools/list", {}))["tools"] as Bag[]).filter((t) =>
      NAMES.includes(t["name"] as string),
    );
    expect(shown.map((t) => t["name"]).sort()).toEqual(NAMES);
    for (const t of shown) {
      const schema = t["inputSchema"] as Bag;
      expect([...((schema["required"] as string[] | undefined) ?? [])].sort(), String(t["name"])).toEqual(
        TABLE[t["name"] as string]!.required,
      );
      expect(schema["additionalProperties"], String(t["name"])).toBe(false);
    }
  });

  it("K2018-MCP-002 足して読む：create_ledger_def は口と同じ形の台帳（version 1・渡した段階と項目）を返す・list_ledger_defs にその台帳が出て meta.can_manage は true で meta に field_types と limits が在る・証跡 ledger_def.create が 1 つ", async () => {
    const made = await use(w.admin, "create_ledger_def", {
      name: "案件",
      stages: [
        { name: "提案", color_key: "blue" },
        { name: "受注", color_key: "green", done: true },
      ],
      fields: [{ name: "金額", type: "money", required: true }],
    });
    expect(made.bad, JSON.stringify(made.sc)).toBe(false);
    const d = made.sc["data"] as Bag;
    expect([d["name"], d["version"], d["group"]]).toEqual(["案件", 1, null]);
    expect((d["stages"] as Bag[]).map((x) => x["name"])).toEqual(["提案", "受注"]);
    const read = await use(w.admin, "list_ledger_defs", {});
    expect(read.bad).toBe(false);
    expect((read.sc["data"] as Bag[]).map((x) => x["id"])).toContain(d["id"]);
    const meta = read.sc["meta"] as Bag;
    expect(meta["can_manage"]).toBe(true);
    expect((meta["field_types"] as Bag[]).some((t) => t["key"] === "money")).toBe(true);
    expect((meta["limits"] as Bag)["stages"]).toBeGreaterThan(0);
    expect(
      await s.n("select count(*) as n from audit_events where tenant_id = $1 and action = 'ledger_def.create' and target_id = $2", [
        w.tenantId,
        d["id"],
      ]),
    ).toBe(1);
  });

  it("K2018-MCP-003 保存する：update_ledger_def は渡した順の段階と version 2 を返し、渡さなかった段階は読み直すと無い。前の version は isError で status 409・code E-LDG-002、権限の無い人は 403、別の会社の人は 404、色が 16 色の外は入力の誤りで口を呼ばない（version は変わらない）", async () => {
    const made = await use(w.admin, "create_ledger_def", {
      name: "制作の進み",
      stages: [
        { name: "着手", color_key: "gray" },
        { name: "納品", color_key: "green", done: true },
      ],
    });
    const d = made.sc["data"] as Bag;
    const id = d["id"] as string;
    const [start, done] = d["stages"] as [Bag, Bag];
    const next = {
      id,
      version: 1,
      stages: [{ id: done["id"], name: "納品済み", color_key: "teal", done: true }],
      fields: [],
    };
    const saved = await use(w.admin, "update_ledger_def", next);
    expect(saved.bad, JSON.stringify(saved.sc)).toBe(false);
    const after = saved.sc["data"] as Bag;
    expect(after["version"]).toBe(2);
    expect((after["stages"] as Bag[]).map((x) => [x["id"], x["name"]])).toEqual([[done["id"], "納品済み"]]);
    const now = ((await use(w.admin, "list_ledger_defs", {})).sc["data"] as Bag[]).find((x) => x["id"] === id)!;
    expect((now["stages"] as Bag[]).some((x) => x["id"] === start["id"])).toBe(false);
    const stale = await use(w.admin, "update_ledger_def", next);
    expect([stale.bad, stale.sc["status"], stale.sc["code"]]).toEqual([true, 409, "E-LDG-002"]);
    const fresh = { ...next, version: 2 };
    expect((await use(w.member, "update_ledger_def", fresh)).sc["status"]).toBe(403);
    expect((await use(other.admin, "update_ledger_def", fresh)).sc["status"]).toBe(404);
    const wrong = await send(w.admin, "tools/call", {
      name: "update_ledger_def",
      arguments: { ...fresh, stages: [{ name: "虹", color_key: "rainbow" }] },
    });
    expect(wrong["isError"]).toBe(true);
    expect(JSON.stringify(wrong["content"])).toContain("入力を直してください");
    expect(await s.n("select version as n from ledger_definitions where id = $1", [id])).toBe(2);
  });

  it("K2018-MCP-004 頼む：権限の無い人の ask_ledger_def_manager は asked 1 で、書ける人の鈴（notifications の ledger_def.ask）に 1 行。押し直しは asked 0 で行は増えない", async () => {
    const asks = () =>
      s.n(
        "select count(*) as n from notifications where tenant_id = $1 and member_id = $2 and event_kind_id = 'ledger_def.ask'",
        [w.tenantId, w.admin.id],
      );
    const first = await use(w.member, "ask_ledger_def_manager", {});
    expect(first.bad, JSON.stringify(first.sc)).toBe(false);
    expect(first.sc["data"]).toEqual({ asked: 1 });
    expect(await asks()).toBe(1);
    expect((await use(w.member, "ask_ledger_def_manager", {})).sc["data"]).toEqual({ asked: 0 });
    expect(await asks()).toBe(1);
  });

  it("K2018-MCP-005 埋める：1 件の在る台帳に update_ledger_def で項目を足すと、list_ledger_fills にその頼みが出る。report_ledger_fill（done つき）で値が 1 件に入り status は done。ほかの人が届けると isError で status 404", async () => {
    const made = await use(w.admin, "create_ledger_def", { name: "埋める台帳" });
    const d = made.sc["data"] as Bag;
    const id = d["id"] as string;
    const rec = await s.one(
      `insert into ledger_records (tenant_id, scope_id, definition_id, data, seq_no)
       select tenant_id, scope_id, id, '{}'::jsonb, 1 from ledger_definitions where id = $1 returning id`,
      [id],
    );
    const saved = await use(w.admin, "update_ledger_def", {
      id,
      version: 1,
      stages: [],
      fields: [{ name: "確度", type: "percent" }],
    });
    expect(saved.bad, JSON.stringify(saved.sc)).toBe(false);
    const field = ((saved.sc["data"] as Bag)["fields"] as Bag[])[0]!;
    const task = ((await use(w.admin, "list_ledger_fills", {})).sc["data"] as Bag[]).find((x) => x["ledger_id"] === id)!;
    expect([task["field_id"], task["status"], task["total"], task["filled"]]).toEqual([field["id"], "waiting", 1, 0]);
    const values = [{ record_id: rec, value: 60 }];
    const stranger = await use(w.member, "report_ledger_fill", { id: task["id"], values });
    expect([stranger.bad, stranger.sc["status"]]).toEqual([true, 404]);
    const done = await use(w.admin, "report_ledger_fill", { id: task["id"], values, done: true });
    expect(done.bad, JSON.stringify(done.sc)).toBe(false);
    expect([(done.sc["data"] as Bag)["status"], (done.sc["data"] as Bag)["filled"]]).toEqual(["done", 1]);
    const data = (
      await s.f.admin.query<{ data: Bag }>("select data from ledger_records where id = $1", [rec])
    ).rows[0]!.data;
    expect(data[field["key"] as string]).toBe(60);
  });
});
