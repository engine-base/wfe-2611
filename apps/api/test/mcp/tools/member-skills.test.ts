// K-2021「スキルを読む・自分のAI で使うかを切り替える・全員に使わせないを切り替える」・使った記録を残す・最近使ったチケットを読む」の MCP の道具 5 つの試験
//   （本物の Postgres・本物の口の入口・本物の /mcp の口）。
// テストの名前の頭の行 ID（K2021-MCP-…）は 11_tickets/K-2021.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 道具は口（API）を中で呼ぶだけで判定を別に持たない。断り・行の変わりは口の答えと同じ（口の試験は apps/api/test/features/F5/member-skills.test.ts）。
//   /mcp の口は土台 apps/api/test/mcp/mcp.harness.ts の mcpWorld。口の振る舞いは葉の hooks のファイル apps/api/src/hooks/member-skills.ts の register。
//   道具の定義は apps/api/src/mcp/tools/member_skills.ts の export const tools（型 McpTool の並び）。
//   口を直に読む土台 f にも同じ hooks を足す（leafHooks：最初の要求の時に読む。足さないと口は 501 を返す）。
//   準備で道具と hooks のファイルを読まない（実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）
//   tools/call の答え：2xx は isError false・structuredContent ＝口の体／2xx でない は isError true・structuredContent { status, code }
//   入力の形の誤り（inputSchema の確かめ）は JSON-RPC の error か isError true で、口は 1 回も呼ばない
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Hook } from "../../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { leafHooks } from "../../features/F3/leaf-hooks.js";
import { makeFixture, type Fixture, type Person } from "../../features/fixture.js";
import { mcpWorld, type Any, type Json, type World as McpWorld } from "../mcp.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "..", "src");
const TOOLS_FILE = join(SRC, "mcp", "tools", "member_skills.ts");
const HOOKS_FILE = join(SRC, "hooks", "member-skills.ts");
const LIMITS: Record<string, number> = {
  listMySkills: 100_000,
  updateMySkill: 100_000,
  updateWorkspaceSkill: 100_000,
  listMySkillRuns: 100_000,
  recordMySkillRun: 100_000,
};
const NAMES = ["list_my_skill_runs", "list_my_skills", "set_my_skill_use", "set_workspace_skill_off", "use_my_skill"];
/** 道具の表：口・読むだけ・戻せない・まとまり・必須の欄。カードは 5 つとも無し */
const TABLE: Record<
  string,
  { op: string; readOnly: boolean; destructive: boolean; group: string; required: string[] }
> = {
  list_my_skills: { op: "listMySkills", readOnly: true, destructive: false, group: "self", required: [] },
  set_my_skill_use: {
    op: "updateMySkill",
    readOnly: false,
    destructive: false,
    group: "self",
    required: ["skill_id", "use"],
  },
  list_my_skill_runs: {
    op: "listMySkillRuns",
    readOnly: true,
    destructive: false,
    group: "self",
    required: ["skill_id"],
  },
  use_my_skill: {
    op: "recordMySkillRun",
    readOnly: false,
    destructive: false,
    group: "run",
    required: ["note", "skill_id", "ticket_id"],
  },
  set_workspace_skill_off: {
    op: "updateWorkspaceSkill",
    readOnly: false,
    destructive: false,
    group: "settings_write",
    required: ["off", "skill_id"],
  },
};

interface Out {
  rpcError: unknown;
  isError: boolean;
  sc: Json;
}

let f: Fixture;
let tenantA: string;
let scopeA: string;
let member: Person;
let admin: Person;
let outsider: Person; // 別の会社の人
let mcp: McpWorld | null = null;
let wiring: Promise<void> | null = null;

const one = async <R extends Json>(sql: string, p: unknown[] = []): Promise<R> =>
  (await f.admin.query<R>(sql, p)).rows[0]!;

/** 口の振る舞いと MCP の口を結んだアプリを 1 回だけ作る（最初の要求の前に呼ぶ） */
const ready = (): Promise<void> =>
  (wiring ??= (async () => {
    const mine = (await import(TOOLS_FILE)) as Any;
    const m = (await import(HOOKS_FILE)) as { register: HookModule };
    const hooks: Record<string, Hook> = { ...m.register.make({ appPool: f.pool } as unknown as HookDeps) };
    mcp = await mcpWorld(f, tenantA, [member, admin, outsider], {
      tools: () => [...mine.tools],
      hooks,
      limits: LIMITS,
    } as Any);
  })());

/** 道具を呼ぶ */
async function tool(who: Person, name: string, args: Json): Promise<Out> {
  await ready();
  const j = await mcp!.call(name, args, who);
  const res = (j["result"] as Json | undefined) ?? {};
  return {
    rpcError: j["error"],
    isError: res["isError"] === true,
    sc: (res["structuredContent"] as Json | undefined) ?? {},
  };
}
/** 呼べなかった（JSON-RPC の error か isError のどちらか） */
const failed = (o: Out): boolean => o.rpcError !== undefined || o.isError;
/** その道具が中の口を呼んだ数 */
const callsOf = (name: string): number => mcp!.calls.filter((c) => c.tool === name).length;

/** 会社 A に配ったスキルを 1 つ作る（運営の配る側は作らない葉なので DB に直に入れる）。返すのは口の :id */
async function dealt(tenantId: string, o: { enabled?: boolean } = {}): Promise<string> {
  const { id } = await one<{ id: string }>(
    `insert into distributions (tenant_id, kind_id, key, name, current_version, is_locked)
     values (app.ops_tenant_id(), 'skill', $1, 'メールを送る', 1, false) returning id`,
    [`k2021-mcp-${randomUUID().slice(0, 8)}`],
  );
  await f.admin.query(
    "insert into distribution_versions (distribution_id, version, snapshot, released_at, change_reason) values ($1, 1, $2, now(), 'K-2021 の試験')",
    [id, JSON.stringify({ summary: "メールを書いて送る", does: "下書きを作ります。", out: "approval" })],
  );
  await f.admin.query(
    "insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled) values ($1, $2, 1, $3)",
    [tenantId, id, o.enabled ?? true],
  );
  return id;
}
const enabledOf = async (id: string): Promise<boolean | null> =>
  (
    await one<{ enabled: boolean | null }>(
      "select enabled from tenant_distributions where tenant_id = $1 and distribution_id = $2 and deleted_at is null",
      [tenantA, id],
    )
  ).enabled;
const useCount = async (id: string): Promise<number> =>
  Number(
    (await one<{ n: string }>("select count(*) as n from member_skill_uses where distribution_id = $1", [id])).n,
  );
const runCount = async (id: string): Promise<number> =>
  Number(
    (await one<{ n: string }>("select count(*) as n from member_skill_runs where distribution_id = $1", [id])).n,
  );
/** 会社 A にチケットを 1 つ置く（担当は who）。返すのは id */
async function ticketOf(who: Person, title: string): Promise<string> {
  const { id } = await one<{ id: string }>(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by)
     select $1, $2, '', k.id, s.id, $3, $4, $4
       from ticket_kinds k, ticket_stages s
      where k.tenant_id = $1 and k.name = 'タスク' and k.deleted_at is null and s.tenant_id = $1 and s.key = 'todo'
     returning id`,
    [tenantA, scopeA, title, who.id],
  );
  return id;
}
/** 口を直に読む（偽のログイン） */
const readApi = async (who: Person): Promise<Json> => (await (await f.req("GET", "/me/skills", { headers: who.auth })).json()) as Json;

beforeAll(async () => {
  f = await makeFixture([]);
  leafHooks(f, ["member-skills"]);
  const a = await f.company(`K2021 MCP 会社 A ${randomUUID().slice(0, 6)}`, "SM");
  const b = await f.company(`K2021 MCP 会社 B ${randomUUID().slice(0, 6)}`, "SN");
  tenantA = a.tenantId;
  scopeA = a.rootScope;
  member = await f.person(a.tenantId, a.rootScope, { name: "高本", ticketAbility: "edit" });
  admin = await f.person(a.tenantId, a.rootScope, { name: "管理者", ticketAbility: "edit" });
  outsider = await f.person(b.tenantId, b.rootScope, { name: "別の会社の人", ticketAbility: "edit" });
  await f.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, null, 'admin', 'active')",
    [a.tenantId, admin.id],
  );
}, 60_000);

afterAll(async () => {
  await mcp?.close();
  await f?.close();
});

describe("K-2021 スキルの MCP の道具", () => {
  it("K2021-MCP-001 道具の表：member_skills.ts の tools は 5 つ・名前ごとに口・読むだけ・戻せない・まとまりが表のとおり・カードは 5 つとも無し・必須の欄が表のとおり", async () => {
    const mod = (await import(TOOLS_FILE)) as { tools: Json[] };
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
      const schema = t["inputSchema"] as { required?: string[]; additionalProperties?: boolean };
      expect([...(schema.required ?? [])].sort(), String(t["name"])).toEqual(want.required);
      expect(schema.additionalProperties, String(t["name"])).toBe(false);
    }
  });

  it("K2021-MCP-002 tools/list に 5 つとも出る・list_my_skills の structuredContent は読む口の体と同じ（data と meta）", async () => {
    const id = await dealt(tenantA);
    await ready();
    const listed = await mcp!.rpc("tools/list", {}, member);
    const names = (((listed["result"] as Json)["tools"] as Json[]) ?? []).map((t) => t["name"] as string);
    for (const n of NAMES) expect(names).toContain(n);
    const o = await tool(member, "list_my_skills", {});
    expect(failed(o)).toBe(false);
    const api = await readApi(member);
    expect(o.sc["data"]).toEqual(api["data"]);
    expect(o.sc["meta"]).toEqual(api["meta"]);
    expect((o.sc["data"] as { id: string }[]).map((s) => s.id)).toContain(id);
  });

  it("K2021-MCP-003 set_my_skill_use：true は isError false・data.in_use が true・読む口でも true／use が文字・skill_id が無い時は呼べず、口を 1 回も呼ばない", async () => {
    const id = await dealt(tenantA);
    const o = await tool(member, "set_my_skill_use", { skill_id: id, use: true });
    expect(failed(o), JSON.stringify(o)).toBe(false);
    expect((o.sc["data"] as { id: string; in_use: boolean }).in_use).toBe(true);
    const mine = ((await readApi(member))["data"] as { id: string; in_use: boolean }[]).find((s) => s.id === id)!;
    expect(mine.in_use).toBe(true);
    const before = callsOf("set_my_skill_use");
    expect(failed(await tool(member, "set_my_skill_use", { skill_id: id, use: "true" }))).toBe(true);
    expect(failed(await tool(member, "set_my_skill_use", { use: false }))).toBe(true);
    expect(callsOf("set_my_skill_use")).toBe(before);
    expect(await useCount(id)).toBe(1);
  });

  it("K2021-MCP-004 set_my_skill_use：使わせないのスキルに true は isError true・{ status: 409, code: E-SKILL-001 }／配られていない id は { status: 404, code: NOT_FOUND }", async () => {
    const stopped = await dealt(tenantA, { enabled: false });
    const o = await tool(member, "set_my_skill_use", { skill_id: stopped, use: true });
    expect(o.isError).toBe(true);
    expect([o.sc["status"], o.sc["code"]]).toEqual([409, "E-SKILL-001"]);
    expect(await useCount(stopped)).toBe(0);
    const none = await tool(member, "set_my_skill_use", { skill_id: randomUUID(), use: true });
    expect(none.isError).toBe(true);
    expect([none.sc["status"], none.sc["code"]]).toEqual([404, "NOT_FOUND"]);
  });

  it("K2021-MCP-005 set_workspace_skill_off：管理者は isError false・data.workspace_off が true・DB の enabled が false／管理者でない人は isError true・status 403・enabled は変わらない", async () => {
    const id = await dealt(tenantA);
    const denied = await tool(member, "set_workspace_skill_off", { skill_id: id, off: true });
    expect(denied.isError).toBe(true);
    expect(denied.sc["status"]).toBe(403);
    expect(await enabledOf(id)).toBe(true);
    const o = await tool(admin, "set_workspace_skill_off", { skill_id: id, off: true });
    expect(failed(o), JSON.stringify(o)).toBe(false);
    expect((o.sc["data"] as { workspace_off: boolean }).workspace_off).toBe(true);
    expect(await enabledOf(id)).toBe(false);
  });

  it("K2021-MCP-006 別の会社の人の鍵で会社 A のスキルの id を切り替える：isError true・status 404・会社 A の行は変わらない", async () => {
    const id = await dealt(tenantA);
    const mineOnly = await tool(outsider, "set_my_skill_use", { skill_id: id, use: true });
    expect(mineOnly.isError).toBe(true);
    expect(mineOnly.sc["status"]).toBe(404);
    const all = await tool(outsider, "set_workspace_skill_off", { skill_id: id, off: true });
    expect(all.isError).toBe(true);
    expect([403, 404]).toContain(all.sc["status"]);
    expect(await enabledOf(id)).toBe(true);
    expect(await useCount(id)).toBe(0);
  });

  it("K2021-MCP-007 use_my_skill：使うにしたスキルをチケットに使ったと残すと isError false・data の ticket_title がチケットの題名・行が 1 つ／使うにしていないスキルは isError true・{ status: 409, code: E-SKILL-003 }／note が無い・ticket_id が無い時は呼べず、口を 1 回も呼ばない", async () => {
    const id = await dealt(tenantA);
    const t = await ticketOf(member, "みなと工業 商談の後のお礼");
    const early = await tool(member, "use_my_skill", { skill_id: id, ticket_id: t, note: "承認されて送った" });
    expect(early.isError).toBe(true);
    expect([early.sc["status"], early.sc["code"]]).toEqual([409, "E-SKILL-003"]);
    expect(await runCount(id)).toBe(0);
    expect(failed(await tool(member, "set_my_skill_use", { skill_id: id, use: true }))).toBe(false);
    const o = await tool(member, "use_my_skill", { skill_id: id, ticket_id: t, note: "承認されて送った" });
    expect(failed(o), JSON.stringify(o)).toBe(false);
    const d = o.sc["data"] as { ticket_id: string; ticket_title: string; note: string };
    expect([d.ticket_id, d.ticket_title, d.note]).toEqual([t, "みなと工業 商談の後のお礼", "承認されて送った"]);
    expect(await runCount(id)).toBe(1);
    const before = callsOf("use_my_skill");
    expect(failed(await tool(member, "use_my_skill", { skill_id: id, ticket_id: t }))).toBe(true);
    expect(failed(await tool(member, "use_my_skill", { skill_id: id, note: "使った" }))).toBe(true);
    expect(callsOf("use_my_skill")).toBe(before);
    expect(await runCount(id)).toBe(1);
  });

  it("K2021-MCP-008 list_my_skill_runs：structuredContent は読む口の体と同じ（data）・limit を渡すとその数まで／別の会社の人の鍵では isError true・status 404", async () => {
    const id = await dealt(tenantA);
    expect(failed(await tool(member, "set_my_skill_use", { skill_id: id, use: true }))).toBe(false);
    for (const title of ["1 つ目のチケット", "2 つ目のチケット"]) {
      const t = await ticketOf(member, title);
      expect(failed(await tool(member, "use_my_skill", { skill_id: id, ticket_id: t, note: `${title}で使った` }))).toBe(false);
    }
    const o = await tool(member, "list_my_skill_runs", { skill_id: id });
    expect(failed(o), JSON.stringify(o)).toBe(false);
    const api = (await (await f.req("GET", `/me/skills/${id}/runs`, { headers: member.auth })).json()) as Json;
    expect(o.sc["data"]).toEqual(api["data"]);
    expect((o.sc["data"] as { ticket_title: string }[]).map((r) => r.ticket_title)).toEqual([
      "2 つ目のチケット",
      "1 つ目のチケット",
    ]);
    const top = await tool(member, "list_my_skill_runs", { skill_id: id, limit: 1 });
    expect((top.sc["data"] as unknown[]).length).toBe(1);
    const other = await tool(outsider, "list_my_skill_runs", { skill_id: id });
    expect(other.isError).toBe(true);
    expect(other.sc["status"]).toBe(404);
  });
});
