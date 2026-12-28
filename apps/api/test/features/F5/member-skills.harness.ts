// K-2021 スキル（/ai/skills）の口の試験の土台（本物の Postgres・本物の口の入口・画面のログインだけ偽）。
//   使う試験：member-skills.test.ts（読む・切り替える）・member-skill-runs.test.ts（使った記録）。運営の配る口の試験は F12 の土台（ops-plans.harness.ts）を使う。
//   口の振る舞いは葉の hooks のファイル apps/api/src/hooks/member-skills.ts の register を、最初の要求の前に 1 回だけ読む（leafHooks）。
//   配るもの（distributions の kind_id = 'skill'）・版（distribution_versions）・会社への配り（tenant_distributions）は DB に直に入れる（行の守りの外・admin）。
//   運営の配る口（dealOpsSkill）が同じ形の行を作ることは member-skills-ops.test.ts（K2021-OPS-…）が見る。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { expect, vi } from "vitest";
import type { TenantContext } from "@kaname/db/context";
import { leafHooks } from "../F3/leaf-hooks.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

export type Json = Record<string, unknown>;
export interface Service {
  name: string;
  linked: boolean;
}
export interface Item {
  id: string;
  key: string;
  name: string;
  summary: string;
  does: string;
  out: string;
  service: Service | null;
  version: number;
  released_at: string | null;
  in_use: boolean;
  workspace_off: boolean;
}
export interface Meta {
  count: number;
  using: number;
  can_manage: boolean;
}
/** 会社 1 つ分（ほかの試験の会社を混ぜない） */
export interface World {
  tenantId: string;
  rootScope: string;
  member: Person;
  other: Person;
  admin: Person;
  viewer: Person;
}
export interface SkillSeed {
  name?: string;
  /** その版の中身（distribution_versions.snapshot）。null は版の行を入れない */
  snapshot?: Json | null;
  /** 今の版（distributions.current_version）。既定 1 */
  current?: number;
  /** 作った時刻（並びを決める）。既定は入れた順 */
  createdAt?: string;
  /** kind_id。既定 skill */
  kind?: string | null;
}

export const KEYS = [
  "does",
  "id",
  "in_use",
  "key",
  "name",
  "out",
  "released_at",
  "service",
  "summary",
  "version",
  "workspace_off",
];
export const BARE = ["code", "error"];
export const OPS = [
  "listMySkills",
  "updateMySkill",
  "updateWorkspaceSkill",
  "listMySkillRuns",
  "recordMySkillRun",
] as const;
export const RELEASED = "2026-12-10T03:00:00.000Z";

let f: Fixture;
let seq = 0;

/** 土台を始める（口の上限は試験が当たらない大きさに）。返すのは共通の土台 */
export async function startSkills(): Promise<Fixture> {
  f = await makeFixture([]);
  leafHooks(f, ["member-skills"]);
  for (const op of OPS) f.limits[op] = 100_000;
  return f;
}

export const one = async <R extends Json>(sql: string, p: unknown[] = []): Promise<R> =>
  (await f.admin.query<R>(sql, p)).rows[0]!;
export const count = async (sql: string, p: unknown[] = []): Promise<number> =>
  Number((await one<{ n: string }>(sql, p)).n);
export const call = (who: Person | null, method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  f.req(method, path, {
    headers: { ...(who ? who.auth : {}), ...(headers ?? {}) },
    ...(body === undefined ? {} : { body }),
  });
export const json = async (r: Response): Promise<Json> => (await r.json()) as Json;
export const read = async (who: Person): Promise<{ data: Item[]; meta: Meta }> => {
  const r = await call(who, "GET", "/me/skills");
  expect(r.status, await r.clone().text()).toBe(200);
  return (await r.json()) as { data: Item[]; meta: Meta };
};
export const use = (who: Person | null, id: string, body: unknown) => call(who, "PATCH", `/me/skills/${id}`, body);
export const off = (who: Person | null, id: string, body: unknown) => call(who, "PATCH", `/workspace/skills/${id}`, body);
export const fieldsOf = (j: Json): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
export const ctxOf = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member" });

/** 1 人ずつの値の行（その人・そのスキル） */
export const useRows = (p: Person, skillId: string) =>
  f.admin
    .query<{
      in_use: boolean;
      updated_at: Date;
    }>("select in_use, updated_at from member_skill_uses where tenant_id = $1 and member_id = $2 and distribution_id = $3", [
      p.tenantId,
      p.id,
      skillId,
    ])
    .then((r) => r.rows);
export const allUseRows = (tenantId: string) =>
  count("select count(*) as n from member_skill_uses where tenant_id = $1", [tenantId]);
/** 会社への配りの行 */
export const tdOf = (tenantId: string, skillId: string) =>
  one<{ id: string; enabled: boolean | null; disabled_by: string | null; updated_at: Date }>(
    "select id, enabled, disabled_by, updated_at from tenant_distributions where tenant_id = $1 and distribution_id = $2 and deleted_at is null",
    [tenantId, skillId],
  );
export const audits = (tenantId: string, action: string, targetId?: string) =>
  count(
    `select count(*) as n from audit_events where tenant_id = $1 and action = $2 ${targetId ? "and target_id = $3" : ""}`,
    targetId ? [tenantId, action, targetId] : [tenantId, action],
  );

/** 運営の会社に配るもの（スキル）を 1 つ入れる。返すのは id（口の :id） */
export async function skill(o: SkillSeed = {}): Promise<string> {
  seq += 1;
  const key = `k2021-${seq}-${randomUUID().slice(0, 8)}`;
  const current = o.current ?? 1;
  const { id } = await one<{ id: string }>(
    `insert into distributions (tenant_id, kind_id, key, name, current_version, is_locked, created_at)
     values (app.ops_tenant_id(), $1, $2, $3, $4, false, coalesce($5::timestamptz, now() + ($6 || ' milliseconds')::interval)) returning id`,
    [o.kind === undefined ? "skill" : o.kind, key, o.name ?? `スキル ${seq}`, current, o.createdAt ?? null, String(seq)],
  );
  if (o.snapshot !== null)
    await version(id, current, o.snapshot ?? { summary: `説明 ${seq}`, does: `何をするか ${seq}`, out: "none" });
  return id;
}
/** 版を 1 つ入れる */
export async function version(skillId: string, n: number, snapshot: Json, releasedAt: string = RELEASED): Promise<void> {
  await f.admin.query(
    "insert into distribution_versions (distribution_id, version, snapshot, released_at, change_reason) values ($1, $2, $3, $4, 'K-2021 の試験')",
    [skillId, n, JSON.stringify(snapshot), releasedAt],
  );
}
/** 会社に配る（tenant_distributions の 1 行）。返すのは行の id */
export async function deal(
  tenantId: string,
  skillId: string,
  o: { version?: number | null; enabled?: boolean | null } = {},
): Promise<string> {
  const { id } = await one<{ id: string }>(
    "insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled) values ($1, $2, $3, $4) returning id",
    [tenantId, skillId, o.version === undefined ? 1 : o.version, o.enabled === undefined ? true : o.enabled],
  );
  return id;
}
/** 会社に配ったスキルを 1 つ作る */
export async function dealt(w: World, o: SkillSeed & { enabled?: boolean } = {}): Promise<string> {
  const id = await skill(o);
  await deal(w.tenantId, id, o.enabled === undefined ? {} : { enabled: o.enabled });
  return id;
}
/** 所属の行（役）を入れる・替える */
export async function role(p: Person, r: "admin" | "member" | "viewer"): Promise<void> {
  await f.admin.query("delete from tenant_memberships where tenant_id = $1 and member_id = $2", [p.tenantId, p.id]);
  await f.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, null, $3, 'active')",
    [p.tenantId, p.id, r],
  );
}
export async function world(label: string): Promise<World> {
  const c = await f.company(`${label} ${randomUUID().slice(0, 6)}`, "SK");
  const member = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const other = await f.person(c.tenantId, c.rootScope, { name: "佐藤", ticketAbility: "edit" });
  const admin = await f.person(c.tenantId, c.rootScope, { name: "管理者", ticketAbility: "edit" });
  const viewer = await f.person(c.tenantId, c.rootScope, { name: "見るだけ", ticketAbility: "view" });
  await role(admin, "admin");
  await role(viewer, "viewer");
  return { tenantId: c.tenantId, rootScope: c.rootScope, member, other, admin, viewer };
}
/** 預けたログイン情報を 1 つ入れる。返すのは行の id */
export async function credential(
  w: World,
  name: string,
  o: { layer?: "workspace" | "personal"; owner?: Person } = {},
): Promise<string> {
  const { id } = await one<{ id: string }>(
    "insert into credentials (tenant_id, scope_id, owner_member_id, vault_ref, name, layer) values ($1, $2, $3, $4, $5, $6) returning id",
    [w.tenantId, w.rootScope, (o.owner ?? w.member).id, `sec_k2021_${randomUUID().slice(0, 8)}`, name, o.layer ?? "personal"],
  );
  return id;
}
/** ログイン情報が要るスキルの中身 */
export const withService = (credentialName: string): Json => ({
  summary: "決めた文を投稿する",
  does: "チケットで決めた文を投稿します。",
  out: "approval",
  service: { name: "X（旧 Twitter）", credential_name: credentialName },
});
/** その会社のその操作の証跡を書く時に DB を失敗させる。返す関数で外す（finally で必ず呼ぶ） */
export async function breakAudit(tenantId: string, action: string): Promise<() => Promise<void>> {
  const name = `k2021_break_${randomUUID().slice(0, 8)}`;
  await f.admin.query(
    "create or replace function public.k2021_break() returns trigger language plpgsql as $$ begin raise exception 'k2021 試験が起こした失敗'; end $$",
  );
  await f.admin.query(
    `create trigger ${name} before insert on audit_events for each row
       when (new.tenant_id = '${tenantId}'::uuid and new.action = '${action}') execute function public.k2021_break()`,
  );
  return async () => {
    await f.admin.query(`drop trigger if exists ${name} on audit_events`);
  };
}
/** fn の間の console の出力を貯めて返す */
export async function captureLogs(fn: () => Promise<void>): Promise<string> {
  const out: string[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
    vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void out.push(a.map(String).join(" "))),
  );
  try {
    await fn();
  } finally {
    for (const s of spies) s.mockRestore();
  }
  return out.join("\n");
}
/** その会社にチケットを 1 つ置く（未着手・担当は who）。返すのは id */
export async function ticket(w: World, who: Person, title: string): Promise<string> {
  const { id } = await one<{ id: string }>(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null),
             (select id from ticket_stages where tenant_id = $1 and key = 'todo'), $3, $4, $4) returning id`,
    [w.tenantId, w.rootScope, title, who.id],
  );
  return id;
}
/** 使った記録の行の数（その会社・そのスキル） */
export const runRows = (tenantId: string, skillId: string): Promise<number> =>
  count("select count(*) as n from member_skill_runs where tenant_id = $1 and distribution_id = $2", [tenantId, skillId]);
/** 使った記録を足す口・読む口 */
export const record = (who: Person | null, id: string, body: unknown) => call(who, "POST", `/me/skills/${id}/runs`, body);
export const runs = (who: Person | null, id: string, query = "") => call(who, "GET", `/me/skills/${id}/runs${query}`);
/** 使った記録の 1 行の鍵（ちょうど 5） */
export const RUN_KEYS = ["id", "note", "ticket_id", "ticket_title", "used_at"];
