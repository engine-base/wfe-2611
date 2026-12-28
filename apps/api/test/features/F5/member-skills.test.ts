// K-2021「運営が配ったスキルの一覧を読み、自分のAI で使うかを切り替える」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K2021-API-…・K2021-DB-…）は 11_tickets/K-2021.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 土台は apps/api/test/features/fixture.ts の makeFixture（本物の Postgres・本物の口の入口・画面のログインだけ偽）。
//   口の振る舞いは葉の hooks のファイル apps/api/src/hooks/member-skills.ts の register を、最初の要求の前に 1 回だけ読む（leafHooks）。
//   運営の配る側は作らない葉なので、配るもの（distributions の kind_id = 'skill'）・版（distribution_versions）・会社への配り
//   （tenant_distributions）は DB に直に入れる（行の守りの外・admin）。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2021.py で作る）:
//   listMySkills          GET   /api/v1/me/skills             200 { data: SkillItem[], meta: { count, using, can_manage } }
//   updateMySkill         PATCH /api/v1/me/skills/:id         体 { use: boolean }（strict）  200 { data: SkillItem }
//   updateWorkspaceSkill  PATCH /api/v1/workspace/skills/:id  体 { off: boolean }（strict）  200 { data: SkillItem }（管理者だけ）
//   SkillItem の鍵はちょうど 11：id・key・name・summary・does・out・service・version・released_at・in_use・workspace_off
//   断り：401／403 FORBIDDEN（閲覧のみ・ゲスト・全員の切り替えは管理者でない人）／404 NOT_FOUND（今の会社に配られたスキルでない）／
//         409 E-SKILL-001（全員に使わせないのスキルを使うにする）／409 E-SKILL-002（ログイン情報を預けていないスキルを使うにする）／
//         422（use・off が無い・boolean でない・知らない欄・:id が uuid でない）／429／503 E-PAGE-003（DB が落ちた。何も残らない）
//   1 人ずつの値は表 member_skill_uses（tenant_id・member_id・distribution_id・in_use）。証跡は skill.use・skill.workspace_off（相手は tenant_distributions の行）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { leafHooks } from "../F3/leaf-hooks.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

type Json = Record<string, unknown>;
interface Service {
  name: string;
  linked: boolean;
}
interface Item {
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
interface Meta {
  count: number;
  using: number;
  can_manage: boolean;
}
/** 会社 1 つ分（ほかの試験の会社を混ぜない） */
interface World {
  tenantId: string;
  rootScope: string;
  member: Person;
  other: Person;
  admin: Person;
  viewer: Person;
}
interface SkillSeed {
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

const KEYS = [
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
const BARE = ["code", "error"];
const OPS = ["listMySkills", "updateMySkill", "updateWorkspaceSkill"] as const;
const RELEASED = "2026-12-10T03:00:00.000Z";

let f: Fixture;
let seq = 0;

const one = async <R extends Json>(sql: string, p: unknown[] = []): Promise<R> =>
  (await f.admin.query<R>(sql, p)).rows[0]!;
const count = async (sql: string, p: unknown[] = []): Promise<number> =>
  Number((await one<{ n: string }>(sql, p)).n);
const call = (who: Person | null, method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  f.req(method, path, {
    headers: { ...(who ? who.auth : {}), ...(headers ?? {}) },
    ...(body === undefined ? {} : { body }),
  });
const json = async (r: Response): Promise<Json> => (await r.json()) as Json;
const read = async (who: Person): Promise<{ data: Item[]; meta: Meta }> => {
  const r = await call(who, "GET", "/me/skills");
  expect(r.status, await r.clone().text()).toBe(200);
  return (await r.json()) as { data: Item[]; meta: Meta };
};
const use = (who: Person | null, id: string, body: unknown) => call(who, "PATCH", `/me/skills/${id}`, body);
const off = (who: Person | null, id: string, body: unknown) => call(who, "PATCH", `/workspace/skills/${id}`, body);
const fieldsOf = (j: Json): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const ctxOf = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member" });

/** 1 人ずつの値の行（その人・そのスキル） */
const useRows = (p: Person, skillId: string) =>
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
const allUseRows = (tenantId: string) =>
  count("select count(*) as n from member_skill_uses where tenant_id = $1", [tenantId]);
/** 会社への配りの行 */
const tdOf = (tenantId: string, skillId: string) =>
  one<{ id: string; enabled: boolean | null; disabled_by: string | null; updated_at: Date }>(
    "select id, enabled, disabled_by, updated_at from tenant_distributions where tenant_id = $1 and distribution_id = $2 and deleted_at is null",
    [tenantId, skillId],
  );
const audits = (tenantId: string, action: string, targetId?: string) =>
  count(
    `select count(*) as n from audit_events where tenant_id = $1 and action = $2 ${targetId ? "and target_id = $3" : ""}`,
    targetId ? [tenantId, action, targetId] : [tenantId, action],
  );

/** 運営の会社に配るもの（スキル）を 1 つ入れる。返すのは id（口の :id） */
async function skill(o: SkillSeed = {}): Promise<string> {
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
async function version(skillId: string, n: number, snapshot: Json, releasedAt: string = RELEASED): Promise<void> {
  await f.admin.query(
    "insert into distribution_versions (distribution_id, version, snapshot, released_at, change_reason) values ($1, $2, $3, $4, 'K-2021 の試験')",
    [skillId, n, JSON.stringify(snapshot), releasedAt],
  );
}
/** 会社に配る（tenant_distributions の 1 行）。返すのは行の id */
async function deal(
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
async function dealt(w: World, o: SkillSeed & { enabled?: boolean } = {}): Promise<string> {
  const id = await skill(o);
  await deal(w.tenantId, id, o.enabled === undefined ? {} : { enabled: o.enabled });
  return id;
}
/** 所属の行（役）を入れる・替える */
async function role(p: Person, r: "admin" | "member" | "viewer"): Promise<void> {
  await f.admin.query("delete from tenant_memberships where tenant_id = $1 and member_id = $2", [p.tenantId, p.id]);
  await f.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, null, $3, 'active')",
    [p.tenantId, p.id, r],
  );
}
async function world(label: string): Promise<World> {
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
async function credential(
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
const withService = (credentialName: string): Json => ({
  summary: "決めた文を投稿する",
  does: "チケットで決めた文を投稿します。",
  out: "approval",
  service: { name: "X（旧 Twitter）", credential_name: credentialName },
});
/** その会社のその操作の証跡を書く時に DB を失敗させる。返す関数で外す（finally で必ず呼ぶ） */
async function breakAudit(tenantId: string, action: string): Promise<() => Promise<void>> {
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
async function captureLogs(fn: () => Promise<void>): Promise<string> {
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

let w: World; // 会社 A
let wb: World; // 会社 B（別の会社）

beforeAll(async () => {
  f = await makeFixture([]);
  leafHooks(f, ["member-skills"]);
  for (const op of OPS) f.limits[op] = 100_000;
  w = await world("K2021 会社 A");
  wb = await world("K2021 会社 B");
}, 60_000);

afterAll(async () => {
  await f?.close();
});

describe("K-2021 スキルの一覧を読む（listMySkills）", () => {
  it("K2021-API-001 配られたスキル 3 つ：200・作った順・鍵はちょうど 11・meta は count 3・using 0・can_manage false・in_use は全部 false・service の無い行は null", async () => {
    const x = await world("K2021 一覧");
    const a = await dealt(x, { name: "チケットを作る", createdAt: "2026-12-01T00:00:00Z" });
    const b = await dealt(x, { name: "メールを送る", createdAt: "2026-12-02T00:00:00Z" });
    const c = await dealt(x, { name: "台帳に入れる", createdAt: "2026-12-03T00:00:00Z" });
    const { data, meta } = await read(x.member);
    expect(data.map((s) => [s.id, s.name])).toEqual([
      [a, "チケットを作る"],
      [b, "メールを送る"],
      [c, "台帳に入れる"],
    ]);
    for (const s of data) expect(Object.keys(s).sort()).toEqual(KEYS);
    expect(meta).toEqual({ count: 3, using: 0, can_manage: false });
    expect(data.map((s) => s.in_use)).toEqual([false, false, false]);
    expect(data.map((s) => s.workspace_off)).toEqual([false, false, false]);
    expect(data.map((s) => s.service)).toEqual([null, null, null]);
    expect(data.map((s) => s.out)).toEqual(["none", "none", "none"]);
    expect(data[0]!.version).toBe(1);
    expect(new Date(data[0]!.released_at!).toISOString()).toBe(RELEASED);
  });

  it("K2021-API-002 配りの行が無い会社（運営の配る口ができるまでの本番の形）：200・data は []・meta は count 0・using 0・can_manage false", async () => {
    const x = await world("K2021 空");
    await skill({ name: "どの会社にも配っていない" });
    const { data, meta } = await read(x.member);
    expect(data).toEqual([]);
    expect(meta).toEqual({ count: 0, using: 0, can_manage: false });
  });

  it("K2021-API-003 出さない物：別の会社にだけ配った物・配りを消した物・スキルを消した物・種別のひな形の配り（kind_id が skill でない）は一覧にも数にも出ない", async () => {
    const x = await world("K2021 出さない");
    const shown = await dealt(x, { name: "出る" });
    await dealt(wb, { name: "別の会社にだけ" });
    const droppedDeal = await dealt(x, { name: "配りを消した" });
    await f.admin.query("update tenant_distributions set deleted_at = now() where tenant_id = $1 and distribution_id = $2", [
      x.tenantId,
      droppedDeal,
    ]);
    const droppedSkill = await dealt(x, { name: "スキルを消した" });
    await f.admin.query("update distributions set deleted_at = now() where id = $1", [droppedSkill]);
    const notSkill = await skill({ name: "スキルでない配るもの", kind: null });
    await deal(x.tenantId, notSkill);
    const { data, meta } = await read(x.member);
    expect(data.map((s) => s.id)).toEqual([shown]);
    expect(meta.count).toBe(1);
  });

  it("K2021-API-004 版：使っている版が 1 で今の版が 2 → 版 1 の中身／使っている版が null → 今の版 2／版の行が無い → released_at は null・summary と does は空の字／out が決まりの外 → approval", async () => {
    const x = await world("K2021 版");
    const two = await skill({ name: "版が 2 つ", current: 2, snapshot: null });
    await version(two, 1, { summary: "版 1 の説明", does: "版 1 の中身", out: "none" }, "2026-11-01T00:00:00.000Z");
    await version(two, 2, { summary: "版 2 の説明", does: "版 2 の中身", out: "approval" }, "2026-12-20T00:00:00.000Z");
    await deal(x.tenantId, two, { version: 1 });
    const latest = await skill({ name: "今の版", current: 2, snapshot: null });
    await version(latest, 2, { summary: "今の説明", does: "今の中身", out: "approval" }, "2026-12-21T00:00:00.000Z");
    await deal(x.tenantId, latest, { version: null });
    const bare = await skill({ name: "版の行が無い", current: 3, snapshot: null });
    await deal(x.tenantId, bare, { version: 3 });
    const odd = await dealt(x, { name: "out が決まりの外", snapshot: { summary: "s", does: "d", out: "public" } });
    const byId = Object.fromEntries((await read(x.member)).data.map((s) => [s.id, s]));
    expect([byId[two]!.version, byId[two]!.summary, byId[two]!.does, byId[two]!.out]).toEqual([
      1,
      "版 1 の説明",
      "版 1 の中身",
      "none",
    ]);
    expect(new Date(byId[two]!.released_at!).toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect([byId[latest]!.version, byId[latest]!.summary, byId[latest]!.out]).toEqual([2, "今の説明", "approval"]);
    expect([byId[bare]!.version, byId[bare]!.released_at, byId[bare]!.summary, byId[bare]!.does]).toEqual([
      3,
      null,
      "",
      "",
    ]);
    expect(byId[odd]!.out).toBe("approval");
  });

  it("K2021-API-005 操作できるか：本人の個人の物 → true／ほかの人の個人の物 → false／ワークスペースの物 → true／失効した物 → false／消した物 → false", async () => {
    const x = await world("K2021 預けた物");
    const mine = await dealt(x, { name: "本人の物", snapshot: withService("K2021_MINE") });
    const theirs = await dealt(x, { name: "ほかの人の物", snapshot: withService("K2021_THEIRS") });
    const shared = await dealt(x, { name: "ワークスペースの物", snapshot: withService("K2021_SHARED") });
    const revoked = await dealt(x, { name: "失効した物", snapshot: withService("K2021_REVOKED") });
    const removed = await dealt(x, { name: "消した物", snapshot: withService("K2021_REMOVED") });
    await credential(x, "K2021_MINE");
    await credential(x, "K2021_THEIRS", { owner: x.other });
    await credential(x, "K2021_SHARED", { layer: "workspace", owner: x.admin });
    const r = await credential(x, "K2021_REVOKED");
    await f.admin.query("update credentials set revoked_at = now() where id = $1", [r]);
    const d = await credential(x, "K2021_REMOVED");
    await f.admin.query("update credentials set deleted_at = now() where id = $1", [d]);
    const byId = Object.fromEntries((await read(x.member)).data.map((s) => [s.id, s.service]));
    expect(byId[mine]).toEqual({ name: "X（旧 Twitter）", linked: true });
    expect(byId[theirs]).toEqual({ name: "X（旧 Twitter）", linked: false });
    expect(byId[shared]).toEqual({ name: "X（旧 Twitter）", linked: true });
    expect(byId[revoked]).toEqual({ name: "X（旧 Twitter）", linked: false });
    expect(byId[removed]).toEqual({ name: "X（旧 Twitter）", linked: false });
  });

  it("K2021-API-027 管理者が自分の一覧を読む：meta.can_manage が true・行の鍵は同じ 11", async () => {
    const x = await world("K2021 管理者の一覧");
    await dealt(x);
    const { data, meta } = await read(x.admin);
    expect(meta).toEqual({ count: 1, using: 0, can_manage: true });
    expect(Object.keys(data[0]!).sort()).toEqual(KEYS);
  });

  it("K2021-API-028 配られたスキルが 1 件：200・data 1 件・count 1", async () => {
    const x = await world("K2021 1 件");
    const id = await dealt(x, { name: "1 つだけ" });
    const { data, meta } = await read(x.member);
    expect(data.map((s) => s.id)).toEqual([id]);
    expect(meta.count).toBe(1);
  });
});

describe("K-2021 自分のAI で使うかを切り替える（updateMySkill）", () => {
  it("K2021-API-006 use を true：200・in_use が true・本人の行が 1 つ・読む口でも true で using 1・ほかの人は false のまま・証跡 skill.use が 1（相手は配りの行）", async () => {
    const x = await world("K2021 使う");
    const id = await dealt(x, { name: "見積の下書きを作る" });
    const td = await tdOf(x.tenantId, id);
    const r = await use(x.member, id, { use: true });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await json(r))["data"] as Item;
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect([d.id, d.in_use, d.workspace_off]).toEqual([id, true, false]);
    expect((await useRows(x.member, id)).map((u) => u.in_use)).toEqual([true]);
    const mine = await read(x.member);
    expect(mine.data[0]!.in_use).toBe(true);
    expect(mine.meta.using).toBe(1);
    const theirs = await read(x.other);
    expect(theirs.data[0]!.in_use).toBe(false);
    expect(theirs.meta.using).toBe(0);
    expect(await audits(x.tenantId, "skill.use", td.id)).toBe(1);
  });

  it("K2021-API-007 true の後に false：200・in_use false・行は 1 つのまま・証跡 2／同じ値をもう一度：200・行の updated_at が変わらない・証跡は増えない", async () => {
    const x = await world("K2021 外す");
    const id = await dealt(x);
    expect((await use(x.member, id, { use: true })).status).toBe(200);
    const r = await use(x.member, id, { use: false });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(((await json(r))["data"] as Item).in_use).toBe(false);
    const rows = await useRows(x.member, id);
    expect(rows.map((u) => u.in_use)).toEqual([false]);
    expect(await audits(x.tenantId, "skill.use")).toBe(2);
    const again = await use(x.member, id, { use: false });
    expect(again.status, await again.clone().text()).toBe(200);
    expect(((await json(again))["data"] as Item).in_use).toBe(false);
    const after = await useRows(x.member, id);
    expect(after.length).toBe(1);
    expect(after[0]!.updated_at.getTime()).toBe(rows[0]!.updated_at.getTime());
    expect(await audits(x.tenantId, "skill.use")).toBe(2);
  });

  it("K2021-API-008 全員に使わせないのスキル：use true は 409・体は error と code（E-SKILL-001）だけ・行も証跡も増えない／use false は 200", async () => {
    const x = await world("K2021 使わせない");
    const id = await dealt(x, { enabled: false });
    const r = await use(x.member, id, { use: true });
    expect(r.status, await r.clone().text()).toBe(409);
    const j = await json(r);
    expect(Object.keys(j).sort()).toEqual(BARE);
    expect(j["code"]).toBe("E-SKILL-001");
    expect(await useRows(x.member, id)).toEqual([]);
    expect(await audits(x.tenantId, "skill.use")).toBe(0);
    expect((await use(x.member, id, { use: false })).status).toBe(200);
  });

  it("K2021-API-009 ログイン情報が要るスキル：預ける前の true は 409・E-SKILL-002・行は増えない／預けた後は 200／その後に失効しても in_use は true のまま service.linked が false・false は 200", async () => {
    const x = await world("K2021 ログイン情報");
    const id = await dealt(x, { name: "X に投稿する", snapshot: withService("K2021_X_LOGIN") });
    const before = await use(x.member, id, { use: true });
    expect(before.status, await before.clone().text()).toBe(409);
    const j = await json(before);
    expect(Object.keys(j).sort()).toEqual(BARE);
    expect(j["code"]).toBe("E-SKILL-002");
    expect(await useRows(x.member, id)).toEqual([]);
    const cred = await credential(x, "K2021_X_LOGIN");
    const ok = await use(x.member, id, { use: true });
    expect(ok.status, await ok.clone().text()).toBe(200);
    expect(((await json(ok))["data"] as Item).service).toEqual({ name: "X（旧 Twitter）", linked: true });
    await f.admin.query("update credentials set revoked_at = now() where id = $1", [cred]);
    const s = (await read(x.member)).data[0]!;
    expect([s.in_use, s.service]).toEqual([true, { name: "X（旧 Twitter）", linked: false }]);
    expect((await use(x.member, id, { use: false })).status).toBe(200);
  });

  it("K2021-API-010 :id が、無い uuid・別の会社にだけ配った物・配りを消した物・種別のひな形の配るもの：どれも 404・体は error と code（NOT_FOUND）だけ・行が増えない", async () => {
    const x = await world("K2021 無い");
    const elsewhere = await dealt(wb, { name: "別の会社にだけ" });
    const dropped = await dealt(x, { name: "配りを消した" });
    await f.admin.query("update tenant_distributions set deleted_at = now() where tenant_id = $1 and distribution_id = $2", [
      x.tenantId,
      dropped,
    ]);
    const kind = await one<{ id: string }>(
      "select id from distributions where tenant_id = app.ops_tenant_id() and key = 'kind' and deleted_at is null",
    );
    for (const id of [randomUUID(), elsewhere, dropped, kind.id]) {
      const r = await use(x.member, id, { use: true });
      expect(r.status, `${id} ${await r.clone().text()}`).toBe(404);
      const j = await json(r);
      expect(Object.keys(j).sort()).toEqual(BARE);
      expect(j["code"]).toBe("NOT_FOUND");
    }
    expect(await allUseRows(x.tenantId)).toBe(0);
    expect(await allUseRows(wb.tenantId)).toBe(0);
  });

  it("K2021-API-011 ログインなしは 401・閲覧のみの人は 403・ゲストの役の頭は 403（読む口も切り替える口も）・行は増えない", async () => {
    const x = await world("K2021 役");
    const id = await dealt(x);
    expect((await call(null, "GET", "/me/skills")).status).toBe(401);
    expect((await use(null, id, { use: true })).status).toBe(401);
    const listed = await call(x.viewer, "GET", "/me/skills");
    expect(listed.status, await listed.clone().text()).toBe(403);
    expect((await json(listed))["code"]).toBe("FORBIDDEN");
    const set = await use(x.viewer, id, { use: true });
    expect(set.status, await set.clone().text()).toBe(403);
    const guest = f.as(x.member, "client");
    expect((await call(null, "GET", "/me/skills", undefined, guest)).status).toBe(403);
    expect((await call(null, "PATCH", `/me/skills/${id}`, { use: true }, guest)).status).toBe(403);
    expect(await allUseRows(x.tenantId)).toBe(0);
  });

  it("K2021-API-012 入力の形：use が無い・文字の true・null・数・知らない欄は 422（欄 use か知らない欄の名前）・:id が uuid でないは 422（欄 id）・行は増えない", async () => {
    const x = await world("K2021 入力");
    const id = await dealt(x);
    for (const body of [{}, { use: "true" }, { use: null }, { use: 1 }]) {
      const r = await use(x.member, id, body);
      expect(r.status, `${JSON.stringify(body)} ${await r.clone().text()}`).toBe(422);
      expect(fieldsOf(await json(r))).toContain("use");
    }
    const extra = await use(x.member, id, { use: true, memo: "x" });
    expect(extra.status, await extra.clone().text()).toBe(422);
    const bad = await use(x.member, "not-a-uuid", { use: true });
    expect(bad.status, await bad.clone().text()).toBe(422);
    expect(fieldsOf(await json(bad))).toContain("id");
    expect(await allUseRows(x.tenantId)).toBe(0);
  });

  it("K2021-API-018 メンバーが一覧を読んだ後に管理者が使わせないにする：その後の use true は 409・E-SKILL-001・行は増えない", async () => {
    const x = await world("K2021 後から止めた");
    const id = await dealt(x);
    expect((await read(x.member)).data[0]!.workspace_off).toBe(false);
    expect((await off(x.admin, id, { off: true })).status).toBe(200);
    const r = await use(x.member, id, { use: true });
    expect(r.status, await r.clone().text()).toBe(409);
    expect((await json(r))["code"]).toBe("E-SKILL-001");
    expect(await useRows(x.member, id)).toEqual([]);
  });

  it("K2021-API-019 同時：同じ人が同じスキルに true を 2 本 → どちらも 200・行は 1 つ／true と false を同時 → どちらも 200・行は 1 つ・読む口の in_use は行の値と同じ", async () => {
    const x = await world("K2021 同時");
    const id = await dealt(x);
    const both = await Promise.all([use(x.member, id, { use: true }), use(x.member, id, { use: true })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await useRows(x.member, id)).map((u) => u.in_use)).toEqual([true]);
    const mixed = await Promise.all([use(x.member, id, { use: true }), use(x.member, id, { use: false })]);
    expect(mixed.map((r) => r.status)).toEqual([200, 200]);
    const rows = await useRows(x.member, id);
    expect(rows.length).toBe(1);
    expect((await read(x.member)).data[0]!.in_use).toBe(rows[0]!.in_use);
  });

  it("K2021-API-020 上限 2 で 3 回送る：3 回目が 429・体に retry_after_sec（数）", async () => {
    const x = await world("K2021 上限");
    const id = await dealt(x);
    f.limits["updateMySkill"] = 2;
    try {
      const got: number[] = [];
      let last: Response | null = null;
      for (const v of [true, false, true]) {
        last = await use(x.other, id, { use: v });
        got.push(last.status);
      }
      expect(got).toEqual([200, 200, 429]);
      expect(typeof (await json(last!))["retry_after_sec"]).toBe("number");
    } finally {
      f.limits["updateMySkill"] = 100_000;
    }
  });

  it("K2021-API-022 会社 A の人が切り替えても、同じスキルを配った会社 B の一覧（in_use・workspace_off・using）は変わらない", async () => {
    const xa = await world("K2021 境 A");
    const xb = await world("K2021 境 B");
    const id = await skill({ name: "2 社に配った" });
    await deal(xa.tenantId, id);
    await deal(xb.tenantId, id);
    expect((await use(xa.member, id, { use: true })).status).toBe(200);
    expect((await off(xa.admin, id, { off: true })).status).toBe(200);
    const b = await read(xb.member);
    expect([b.data[0]!.in_use, b.data[0]!.workspace_off, b.meta.using]).toEqual([false, false, 0]);
    expect(await allUseRows(xb.tenantId)).toBe(0);
  });

  it("K2021-API-023 実行の側（スキルを実行に渡す・使ったチケットを残す）が無い間：答えの行に recent の鍵が無い（鍵は 11 のまま）・切り替えで足される行は member_skill_uses と証跡だけ", async () => {
    const x = await world("K2021 値だけ");
    const id = await dealt(x);
    const jobsBefore = await count("select count(*) as n from action_runs where tenant_id = $1", [x.tenantId]);
    const notesBefore = await count("select count(*) as n from notifications where tenant_id = $1", [x.tenantId]);
    const r = await use(x.member, id, { use: true });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await json(r))["data"] as Json;
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect("recent" in d).toBe(false);
    expect(await allUseRows(x.tenantId)).toBe(1);
    expect(await count("select count(*) as n from action_runs where tenant_id = $1", [x.tenantId])).toBe(jobsBefore);
    expect(await count("select count(*) as n from notifications where tenant_id = $1", [x.tenantId])).toBe(notesBefore);
  });

  it("K2021-API-024 切り替えた直後に読む：入り直さず・待たずに新しい値（in_use・using）が返る", async () => {
    const x = await world("K2021 直後");
    const a = await dealt(x, { createdAt: "2026-12-01T00:00:00Z" });
    const b = await dealt(x, { createdAt: "2026-12-02T00:00:00Z" });
    expect((await use(x.member, a, { use: true })).status).toBe(200);
    expect((await use(x.member, b, { use: true })).status).toBe(200);
    const on = await read(x.member);
    expect([on.data.map((s) => s.in_use), on.meta.using]).toEqual([[true, true], 2]);
    expect((await use(x.member, a, { use: false })).status).toBe(200);
    const after = await read(x.member);
    expect([after.data.map((s) => s.in_use), after.meta.using]).toEqual([[false, true], 1]);
  });

  it("K2021-API-025 断りの体と記録：403・404・409 の体は error と code だけ（スキルの名前・id を返さない）・503 の時の記録にスキルの名前が出ない", async () => {
    const x = await world("K2021 漏らさない");
    const secret = "外に出さない名前のスキル";
    const stopped = await dealt(x, { name: secret, enabled: false });
    const open = await dealt(x, { name: secret });
    const replies = [
      await use(x.viewer, open, { use: true }),
      await use(x.member, randomUUID(), { use: true }),
      await use(x.member, stopped, { use: true }),
    ];
    expect(replies.map((r) => r.status)).toEqual([403, 404, 409]);
    for (const r of replies) {
      const text = await r.clone().text();
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(stopped);
    }
    const undo = await breakAudit(x.tenantId, "skill.use");
    try {
      const logs = await captureLogs(async () => {
        expect((await use(x.member, open, { use: true })).status).toBe(503);
      });
      expect(logs).not.toContain(secret);
    } finally {
      await undo();
    }
  });

  it("K2021-API-026 同意し直しが要るセッション：読む口も切り替える口も 403・行は増えない", async () => {
    const x = await world("K2021 同意");
    const id = await dealt(x);
    const pending = f.pending(x.member);
    expect((await call(null, "GET", "/me/skills", undefined, pending)).status).toBe(403);
    expect((await call(null, "PATCH", `/me/skills/${id}`, { use: true }, pending)).status).toBe(403);
    expect(await allUseRows(x.tenantId)).toBe(0);
  });
});

describe("K-2021 ワークスペースの全員に使わせないを切り替える（updateWorkspaceSkill）", () => {
  it("K2021-API-013 管理者が off を true、続けて false：enabled・disabled_by・メンバーの一覧・using・証跡が切り替わり、メンバーが入れていた値は残る", async () => {
    const x = await world("K2021 全員");
    const id = await dealt(x);
    expect((await use(x.member, id, { use: true })).status).toBe(200);
    const r = await off(x.admin, id, { off: true });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await json(r))["data"] as Item;
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect(d.workspace_off).toBe(true);
    const td = await tdOf(x.tenantId, id);
    expect([td.enabled, td.disabled_by]).toEqual([false, x.admin.id]);
    const stopped = await read(x.member);
    expect([stopped.data[0]!.workspace_off, stopped.data[0]!.in_use, stopped.meta.using]).toEqual([true, true, 0]);
    expect(await audits(x.tenantId, "skill.workspace_off", td.id)).toBe(1);
    const back = await off(x.admin, id, { off: false });
    expect(back.status, await back.clone().text()).toBe(200);
    expect(((await json(back))["data"] as Item).workspace_off).toBe(false);
    const td2 = await tdOf(x.tenantId, id);
    expect([td2.enabled, td2.disabled_by]).toEqual([true, null]);
    const resumed = await read(x.member);
    expect([resumed.data[0]!.workspace_off, resumed.data[0]!.in_use, resumed.meta.using]).toEqual([false, true, 1]);
    expect((await useRows(x.member, id)).map((u) => u.in_use)).toEqual([true]);
    expect(await audits(x.tenantId, "skill.workspace_off", td.id)).toBe(2);
  });

  it("K2021-API-014 全員の切り替え：管理者でない人は 403・閲覧のみは 403・ログインなしは 401・別の会社の管理者は 404・enabled は変わらない・証跡は増えない", async () => {
    const x = await world("K2021 全員の権限");
    const id = await dealt(x);
    const plain = await off(x.member, id, { off: true });
    expect(plain.status, await plain.clone().text()).toBe(403);
    expect((await json(plain))["code"]).toBe("FORBIDDEN");
    expect((await off(x.viewer, id, { off: true })).status).toBe(403);
    expect((await off(null, id, { off: true })).status).toBe(401);
    const outsider = await off(wb.admin, id, { off: true });
    expect(outsider.status, await outsider.clone().text()).toBe(404);
    expect(Object.keys(await json(outsider)).sort()).toEqual(BARE);
    expect((await tdOf(x.tenantId, id)).enabled).toBe(true);
    expect(await audits(x.tenantId, "skill.workspace_off")).toBe(0);
  });

  it("K2021-API-015 全員の切り替えの入力：off が無い・文字・知らない欄は 422（欄 off）・:id が uuid でないは 422（欄 id）・enabled は変わらない", async () => {
    const x = await world("K2021 全員の入力");
    const id = await dealt(x);
    for (const body of [{}, { off: "true" }, { off: null }]) {
      const r = await off(x.admin, id, body);
      expect(r.status, `${JSON.stringify(body)} ${await r.clone().text()}`).toBe(422);
      expect(fieldsOf(await json(r))).toContain("off");
    }
    expect((await off(x.admin, id, { off: true, use: true })).status).toBe(422);
    const bad = await off(x.admin, "not-a-uuid", { off: true });
    expect(bad.status, await bad.clone().text()).toBe(422);
    expect(fieldsOf(await json(bad))).toContain("id");
    expect((await tdOf(x.tenantId, id)).enabled).toBe(true);
  });

  it("K2021-API-016 全員の切り替えを同じ値でもう一度：200・配りの行の updated_at が変わらない・証跡は増えない", async () => {
    const x = await world("K2021 全員の同じ値");
    const id = await dealt(x);
    expect((await off(x.admin, id, { off: true })).status).toBe(200);
    const before = await tdOf(x.tenantId, id);
    const again = await off(x.admin, id, { off: true });
    expect(again.status, await again.clone().text()).toBe(200);
    expect(((await json(again))["data"] as Item).workspace_off).toBe(true);
    const after = await tdOf(x.tenantId, id);
    expect(after.updated_at.getTime()).toBe(before.updated_at.getTime());
    expect(await audits(x.tenantId, "skill.workspace_off")).toBe(1);
  });

  it("K2021-API-017 管理者の役を外した直後は入り直さなくても 403／管理者にした直後は 200", async () => {
    const x = await world("K2021 役の切り替わり");
    const id = await dealt(x);
    expect((await off(x.admin, id, { off: true })).status).toBe(200);
    await role(x.admin, "member");
    const r = await off(x.admin, id, { off: false });
    expect(r.status, await r.clone().text()).toBe(403);
    expect((await tdOf(x.tenantId, id)).enabled).toBe(false);
    await role(x.other, "admin");
    const ok = await off(x.other, id, { off: false });
    expect(ok.status, await ok.clone().text()).toBe(200);
    expect((await tdOf(x.tenantId, id)).enabled).toBe(true);
  });

  it("K2021-API-021 証跡を書く所で DB が落ちる：自分の切り替えも全員の切り替えも 503・E-PAGE-003・member_skill_uses に行が無い・enabled は前のまま", async () => {
    const x = await world("K2021 失敗");
    const id = await dealt(x);
    const undoUse = await breakAudit(x.tenantId, "skill.use");
    try {
      const r = await use(x.member, id, { use: true });
      expect(r.status, await r.clone().text()).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await undoUse();
    }
    expect(await useRows(x.member, id)).toEqual([]);
    const undoOff = await breakAudit(x.tenantId, "skill.workspace_off");
    try {
      const r = await off(x.admin, id, { off: true });
      expect(r.status, await r.clone().text()).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await undoOff();
    }
    const td = await tdOf(x.tenantId, id);
    expect([td.enabled, td.disabled_by]).toEqual([true, null]);
    expect((await read(x.member)).data[0]!.in_use).toBe(false);
  });
});

describe("K-2021 DB の守り", () => {
  it("K2021-DB-001 kaname_app の文脈で member_skill_uses に直に insert・update・delete はできない／ほかの人の行は読めない（自分の行だけ）", async () => {
    const x = await world("K2021 行の守り");
    const id = await dealt(x);
    expect((await use(x.member, id, { use: true })).status).toBe(200);
    expect((await use(x.other, id, { use: true })).status).toBe(200);
    const asMember = <R>(sql: string, args: unknown[]): Promise<R[]> =>
      withTenant(f.pool, ctxOf(x.member), async (cl) => (await cl.query(sql, args)).rows as R[]);
    await expect(
      asMember("insert into member_skill_uses (tenant_id, member_id, distribution_id, in_use) values ($1, $2, $3, true)", [
        x.tenantId,
        x.viewer.id,
        id,
      ]),
    ).rejects.toThrow();
    await expect(
      asMember("update member_skill_uses set in_use = false where distribution_id = $1", [id]),
    ).rejects.toThrow();
    await expect(asMember("delete from member_skill_uses where distribution_id = $1", [id])).rejects.toThrow();
    const seen = await asMember<{ member_id: string }>(
      "select member_id from member_skill_uses where distribution_id = $1",
      [id],
    );
    expect(seen.map((r) => r.member_id)).toEqual([x.member.id]);
    expect(await allUseRows(x.tenantId)).toBe(2);
  });

  it("K2021-DB-002 関数の権限：kaname_app が実行できるのは app.member_skills・app.member_skill_set・app.workspace_skill_set の 3 つだけ・5 つとも search_path に pg_temp が在る", async () => {
    const rows = (
      await f.admin.query<{ name: string; can: boolean; config: string[] | null }>(
        `select p.proname as name, has_function_privilege('kaname_app', p.oid, 'execute') as can, p.proconfig as config
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'app'
            and p.proname in ('member_skills', 'member_skill_set', 'workspace_skill_set', 'member_skill_row', 'member_skill_can')
          order by p.proname`,
      )
    ).rows;
    expect(rows.map((r) => [r.name, r.can])).toEqual([
      ["member_skill_can", false],
      ["member_skill_row", false],
      ["member_skill_set", true],
      ["member_skills", true],
      ["workspace_skill_set", true],
    ]);
    for (const r of rows) expect((r.config ?? []).join(" "), r.name).toContain("pg_temp");
  });

  it("K2021-DB-003 スキルの配りに新しい版の知らせの値を入れても、管理者が読むひな形の新しい版の一覧（app.kind_template_updates）にスキルの行は出ない", async () => {
    const x = await world("K2021 ひな形と混ざらない");
    const id = await skill({ name: "新しい版の知らせが在るスキル", current: 2, snapshot: null });
    await version(id, 1, { summary: "前", does: "前", out: "none" });
    await version(id, 2, { summary: "今", does: "今", out: "none" });
    const td = await deal(x.tenantId, id, { version: 1 });
    await f.admin.query("update tenant_distributions set offered_version = 2, offered_at = now() where id = $1", [td]);
    const v = await withTenant(
      f.pool,
      ctxOf(x.admin),
      async (cl) => (await cl.query<{ v: { data: { id: string }[] } }>("select app.kind_template_updates() as v")).rows[0]!.v,
    );
    expect(v.data.map((r) => r.id)).not.toContain(td);
    expect(JSON.stringify(v)).not.toContain("新しい版の知らせが在るスキル");
  });
});
