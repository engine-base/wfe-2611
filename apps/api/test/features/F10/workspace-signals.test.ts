// K-1957「印を出す日数を会社が決める」の口の試験（本物の DB・本物の行の守り・口の入口は createApp と契約の op）。
//   行 ID（K1957-API-…）は 11_tickets/K-1957.md の表と 1 対 1。口の振る舞いは apps/api/src/hooks/workspace-signals.ts の register。
//   updateWorkspaceSignals PATCH /workspace/signals ← { due_soon_days?, stuck_hold_days?, stuck_reply_days? }（1 つ以上・1〜90 の整数）→ 200 { data: 今の 3 つの値 }
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HookDeps } from "../../../src/hooks/registry.js";
import { register } from "../../../src/hooks/workspace-signals.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;
let T: { tenantId: string; rootScope: string };
let O: { tenantId: string; rootScope: string };
let admin: Person, mgr: Person, member: Person, viewer: Person, outsider: Person;
type J = { data?: Record<string, unknown>; details?: { field: string }[]; code?: string };
const json = async (r: Response) => (await r.clone().json()) as J;
const FIRST = { due_soon_days: 2, stuck_hold_days: 7, stuck_reply_days: 3 };

beforeAll(async () => {
  f = await makeFixture();
  Object.assign(f.hooks, register.make({ appPool: f.pool } as unknown as HookDeps));
  f.limits["updateWorkspaceSignals"] = 10_000;
  T = await f.company("株式会社K1957", "EG");
  O = await f.company("k1957 の別の会社", "OT");
  const make = async (name: string, role: string, tenant = T): Promise<Person> => {
    const p = await f.person(tenant.tenantId, tenant.rootScope, { name });
    await f.admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, $4, 'active')",
      [tenant.tenantId, p.id, randomUUID(), role],
    );
    return p;
  };
  admin = await make("高本 聖斗", "admin");
  mgr = await make("佐藤 花子", "manager");
  member = await make("鈴木 一郎", "member");
  viewer = await make("山口 健", "viewer");
  outsider = await make("別の会社の管理者", "admin", O);
}, 120_000);
afterAll(async () => {
  await f?.close();
});

const patch = (p: Person | null, body: unknown) =>
  f.req("PATCH", "/workspace/signals", { body, headers: p ? p.auth : {} });
const row = async (id = T.tenantId) =>
  (await f.admin.query("select due_soon_days, stuck_hold_days, stuck_reply_days from tenants where id = $1", [id]))
    .rows[0] as Record<string, number>;
const reset = () =>
  f.admin.query("update tenants set due_soon_days = 2, stuck_hold_days = 7, stuck_reply_days = 3 where id = $1", [
    T.tenantId,
  ]);
const audits = async () =>
  (
    await f.admin.query<{ payload: { changes: unknown[] } }>(
      "select payload from audit_events where tenant_id = $1 and action = 'workspace.signals_changed' order by occurred_at desc",
      [T.tenantId],
    )
  ).rows;

describe("K-1957 印を出す日数を変える（updateWorkspaceSignals）", () => {
  it("K1957-API-001 正常 × 初めは 2・7・3。期限間近だけ 5 に → 200・答えは今の 3 つの値・送らない欄は変わらない・記録 1 行に前と後。別の会社の値は変わらない", async () => {
    await reset();
    expect(await row()).toEqual(FIRST);
    const before = (await audits()).length;
    const r = await patch(admin, { due_soon_days: 5 });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data).toEqual({ ...FIRST, due_soon_days: 5 });
    expect(await row()).toEqual({ ...FIRST, due_soon_days: 5 });
    const a = await audits();
    expect(a.length).toBe(before + 1);
    expect(a[0]!.payload.changes).toEqual([{ key: "due_soon_days", from: 2, to: 5 }]);
    expect(await row(O.tenantId)).toEqual(FIRST);
  });

  it("K1957-API-002 状態 × 同じ値・3 つ同時・境目の 1 と 90：同じ値は 200 で記録を書かない・3 つ同時は記録 1 行に 3 つ・境目は通る", async () => {
    await reset();
    const before = (await audits()).length;
    expect((await patch(admin, FIRST)).status).toBe(200);
    expect((await audits()).length).toBe(before);
    const r = await patch(admin, { due_soon_days: 1, stuck_hold_days: 90, stuck_reply_days: 14 });
    expect((await json(r)).data).toEqual({ due_soon_days: 1, stuck_hold_days: 90, stuck_reply_days: 14 });
    const a = await audits();
    expect(a.length).toBe(before + 1);
    expect(a[0]!.payload.changes).toHaveLength(3);
  });

  it("K1957-API-003 入力 × 空の体・0・91・小数・字・null・知らない欄・片方だけ悪い：422 で何も変わらない", async () => {
    await reset();
    for (const b of [
      {},
      { due_soon_days: 0 },
      { due_soon_days: 91 },
      { stuck_hold_days: 1.5 },
      { stuck_hold_days: "7" },
      { stuck_reply_days: null },
      { days: 3 },
      { due_soon_days: 3, days: 3 },
      { due_soon_days: 3, stuck_hold_days: 0 },
    ]) {
      const r = await patch(admin, b);
      expect(r.status, JSON.stringify(b)).toBe(422);
      expect((await json(r)).code).toBe("VALIDATION_ERROR");
    }
    expect(await row()).toEqual(FIRST);
  });

  it("K1957-API-004 利用者の状態 × ログインなしは 401・マネージャー・メンバー・閲覧のみは 403・別の会社の管理者は自分の会社だけが変わる", async () => {
    await reset();
    expect((await patch(null, { due_soon_days: 5 })).status).toBe(401);
    for (const p of [mgr, member, viewer]) expect((await patch(p, { due_soon_days: 5 })).status).toBe(403);
    expect((await patch(outsider, { due_soon_days: 9 })).status).toBe(200);
    expect(await row()).toEqual(FIRST);
    expect((await row(O.tenantId))["due_soon_days"]).toBe(9);
    await f.admin.query("update tenants set due_soon_days = 2 where id = $1", [O.tenantId]);
  });

  it("K1957-API-005 失敗 × 記録の表への書き込みが落ちる：503・E-PAGE-003 で値も記録も残らない。ログは場所と例外の番号だけ", async () => {
    await reset();
    const before = (await audits()).length;
    const name = `k1957_fail_${randomUUID().replaceAll("-", "")}`;
    await f.admin.query(
      `create function app.${name}() returns trigger language plpgsql as $$ begin if new.action = 'workspace.signals_changed' then raise exception 'k1957 試験の失敗'; end if; return new; end $$`,
    );
    await f.admin.query(
      `create trigger ${name} before insert on audit_events for each row execute function app.${name}()`,
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await patch(admin, { due_soon_days: 5 });
      expect(r.status).toBe(503);
      expect((await json(r)).code).toBe("E-PAGE-003");
      expect(log.mock.calls.flat().join("\n")).not.toContain("k1957 試験の失敗");
    } finally {
      log.mockRestore();
      await f.admin.query(`drop trigger if exists ${name} on audit_events`);
      await f.admin.query(`drop function if exists app.${name}()`);
    }
    expect(await row()).toEqual(FIRST);
    expect((await audits()).length).toBe(before);
  });
});
