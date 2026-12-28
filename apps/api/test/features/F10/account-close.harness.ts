// K-2027「退会する」の試験の土台（account-close.test.ts・account-close-erase.test.ts・mcp/tools/closure.test.ts が使う）。
//   本物の Postgres・本物の行の守り・口の入口は createApp と契約の op・偽の画面のログイン（:su=<ミリ秒> が本人確認の取り直しの時刻）。
//   口の振る舞いは hooks のファイル apps/api/src/hooks/workspace-closure.ts の register（K-326）。まだ無い間は準備で読まない（it の中で ready()）。
//   会社は 2 つ（T＝退会する会社・O＝別の会社）。人は T に 管理者 2・マネージャー・メンバー・閲覧のみ、O に管理者 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll } from "vitest";
import { migrateAuth } from "@kaname/auth/migrate";
import { createDeviceResolver } from "@kaname/auth/resolver";
import type { TenantContext } from "@kaname/db/context";
import { createRepository } from "@kaname/db/repository";
import { createApp } from "../../../src/app.js";
import type { Hook } from "../../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { withDevice } from "../../../src/middleware/tenant.js";
import { makeFixture, nextIp, quietWrite, type Fixture, type Person } from "../fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SRC = join(HERE, "..", "..", "..", "src");
export const HOOK_FILE = join(SRC, "hooks", "workspace-closure.ts");
export const JOB_FILE = join(SRC, "features", "F10", "account-close", "erase-job.ts");
export const OPS = ["getWorkspaceClosure", "requestWorkspaceClosure", "cancelWorkspaceClosure"] as const;
export const MIN = 60_000;
export const DAY = 86_400_000;
/** 設定の表 app.account_close_settings の最初の値（migration が入れる行。運営が後から変えられる値で、コードには埋めない） */
export const SETTINGS = { grace_days: 30, retry_minutes: 15, batch_limit: 5 } as const;
export type SettingKey = keyof typeof SETTINGS;
/** 取り消せる日数の最初の値（設定の行 grace_days） */
export const GRACE_DAYS = SETTINGS.grace_days;
/** 申し込みで PC の仕事をやめた時に付ける字（チケットの実施事項の字と同じ） */
export const JOB_STOP_TEXT = "ワークスペースが退会の手続きを始めたので、この仕事はやめました";

export type Who = Person & { email: string };
export type Body = Record<string, unknown> & {
  data?: Record<string, unknown>;
  details?: { field: string; message: string }[];
  code?: string;
  retry_after_sec?: number;
};
export interface Company {
  tenantId: string;
  rootScope: string;
}
export interface CloseWorld {
  f: Fixture;
  T: Company;
  O: Company;
  admin: Who;
  admin2: Who;
  mgr: Who;
  member: Who;
  viewer: Who;
  outsider: Who;
  limits: Record<string, number>;
  /** 口の振る舞いを 1 回だけ読む（最初の要求の前に呼ぶ） */
  ready: () => Promise<void>;
  /** 口を叩く。su：取り直しの時刻（ミリ秒）。null は取り直し無し・who が null はログインなし */
  hit: (
    method: "GET" | "POST" | "DELETE",
    who: Person | null,
    o?: { body?: unknown; su?: number | null },
  ) => Promise<Response>;
  json: (r: Response) => Promise<Body>;
  /** 数を 1 つ読む（列の名前は n） */
  n: (sql: string, p?: unknown[]) => Promise<number>;
  /** その会社の今の退会の行（account_events・kind_id close）を新しい順に */
  events: (tenantId?: string) => Promise<Record<string, unknown>[]>;
  /** 設定の行（app.account_close_settings）の値を替える。reset が最初の値に戻す */
  setting: (key: SettingKey, value: number) => Promise<void>;
  /** 手続きの行の始めた時刻を ago だけ前にずらす（取り消せる日数の境を見る。消す日＝始めた時刻＋行の grace_days 日） */
  backdate: (ago: string, tenantId?: string) => Promise<void>;
  /** 取りかかった時刻（updated_at）を ago だけ前にずらす。表の引き金 set_updated_at が今の時刻に戻すので、引き金を通さずに書く */
  takenAgo: (ago: string, tenantId: string) => Promise<void>;
  /** 最後の reset の時刻（DB の時計の字）。記録 audit_events は消せないので、その試験の中で増えた分をこの時刻より後で数える */
  since: string;
  /** 退会の行・セッション・つなぎ・PC の仕事・保管の行を消して最初に戻す（会社の名前と「誰ができるか」も） */
  reset: () => Promise<void>;
  /** 生きている物を作る：画面のセッション・PC（Bridge）のセッション・Claude のつなぎ・PC の仕事 */
  webSession: (p: Person) => Promise<string>;
  pcSession: (p: Person) => Promise<string>;
  grant: (p: Person, client?: string) => Promise<string>;
  pcJob: (p: Person, state?: string) => Promise<string>;
  /** 表への書き込みを 1 回だけわざと落として fn を流す（取引ごと戻るかを見る） */
  failOn: (table: string, cond: string, fn: () => Promise<void>, when?: string) => Promise<void>;
  /** 試験ごとの新しい会社（管理者 1・メンバー 1）。消す仕事の試験は会社を消すので、会社を使い回さない */
  newCompany: (companyName: string) => Promise<{ c: Company; boss: Who; staff: Who }>;
}

const authHead = (p: Person, su: number | null): Record<string, string> => ({
  authorization: `Bearer fake:member:${p.tenantId}:${p.id}${su === null ? "" : `:su=${su}`}`,
});

/** 会社と人を作り、3 つの口を結んだアプリを返す。name は T の会社の名前（確かめに打つ字） */
export function setupClose(name: string): CloseWorld {
  const w = { limits: {} as Record<string, number> } as CloseWorld;
  const hooks: Record<string, Hook> = {};
  let app: ReturnType<typeof createApp>;
  let loading: Promise<void> | null = null;

  w.ready = () =>
    (loading ??= (async () => {
      if (!existsSync(HOOK_FILE)) return;
      const d = { appPool: w.f.pool, repo: await createRepository(w.f.pool) } as unknown as HookDeps;
      Object.assign(hooks, ((await import(HOOK_FILE)) as { register: HookModule }).register.make(d));
    })());
  w.json = async (r) => (await r.clone().json()) as Body;
  w.n = async (sql, p = []) => Number((await w.f.admin.query<{ n: string }>(sql, p)).rows[0]!.n);
  w.hit = async (method, who, o = {}) => {
    await w.ready();
    const su = o.su === undefined ? Date.now() - MIN : o.su;
    return app.request("http://localhost/api/v1/workspace/closure", {
      method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": nextIp(),
        ...(who ? authHead(who, method === "GET" ? null : su) : {}),
      },
      ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
    });
  };
  w.events = async (tenantId = w.T.tenantId) =>
    (
      await w.f.admin.query(
        "select * from account_events where tenant_id = $1 and kind_id = 'close' order by created_at desc, id desc",
        [tenantId],
      )
    ).rows as Record<string, unknown>[];
  w.backdate = async (ago, tenantId = w.T.tenantId) => {
    await w.f.admin.query(
      `update account_events set created_at = now() - interval '${ago}' where tenant_id = $1 and kind_id = 'close' and status_id in ('pending', 'erasing')`,
      [tenantId],
    );
  };
  w.takenAgo = (ago, tenantId) =>
    quietWrite(
      w.f,
      "update account_events set updated_at = now() - $2::interval where tenant_id = $1 and kind_id = 'close'",
      [tenantId, ago],
    );
  w.setting = async (key, value) => {
    const r = await w.f.admin.query("update app.account_close_settings set value = $2 where key = $1", [key, value]);
    if (r.rowCount !== 1) throw new Error(`設定の行 ${key} が無い（migration が入れる行）`);
  };
  w.webSession = async (p) =>
    (
      await w.f.admin.query<{ id: string }>(
        "insert into sessions (tenant_id, member_id, kind_id, auth_session_id) values ($1, $2, 'web', $3) returning id",
        [p.tenantId, p.id, `k2027-web-${randomUUID()}`],
      )
    ).rows[0]!.id;
  w.pcSession = async (p) =>
    (
      await w.f.admin.query<{ id: string }>(
        "insert into sessions (tenant_id, member_id, kind_id, device_label, auth_session_id, alive_at) values ($1, $2, 'bridge', 'K-2027 の PC', $3, now()) returning id",
        [p.tenantId, p.id, `k2027-pc-${randomUUID()}`],
      )
    ).rows[0]!.id;
  w.grant = async (p, client = "Claude Code") =>
    (
      await w.f.admin.query<{ id: string }>(
        `insert into kaname_auth.oauth_grants (tenant_id, member_id, client_id, client_name, scope, resource, created_at, last_used_at)
         values ($1, $2, $3, $4, 'kaname', 'http://127.0.0.1:3001/mcp', now(), now()) returning id`,
        [p.tenantId, p.id, `k2027-${randomUUID()}`, client],
      )
    ).rows[0]!.id;
  w.pcJob = async (p, state = "running") =>
    (
      await w.f.admin.query<{ id: string }>(
        "insert into bridge_jobs (tenant_id, member_id, state_id, prompt) values ($1, $2, $3, 'K-2027 の仕事') returning id",
        [p.tenantId, p.id, state],
      )
    ).rows[0]!.id;
  w.failOn = async (table, cond, fn, when = "insert or update") => {
    const fnName = `k2027_fail_${randomUUID().replaceAll("-", "")}`;
    await w.f.admin.query(
      `create function app.${fnName}() returns trigger language plpgsql as $$ begin if ${cond} then raise exception 'k2027 試験の失敗'; end if; return coalesce(new, old); end $$`,
    );
    await w.f.admin.query(
      `create trigger ${fnName} before ${when} on ${table} for each row execute function app.${fnName}()`,
    );
    try {
      await fn();
    } finally {
      await w.f.admin.query(`drop trigger if exists ${fnName} on ${table}`);
      await w.f.admin.query(`drop function if exists app.${fnName}()`);
    }
  };
  w.reset = async () => {
    const both = [w.T.tenantId, w.O.tenantId];
    await w.f.admin.query("delete from account_events where tenant_id = any($1) and kind_id = 'close'", [both]);
    await w.f.admin.query("delete from bridge_jobs where tenant_id = any($1) and prompt = 'K-2027 の仕事'", [both]);
    await w.f.admin.query("delete from sessions where tenant_id = any($1) and auth_session_id like 'k2027-%'", [both]);
    await w.f.admin.query("delete from kaname_auth.oauth_grants where tenant_id = any($1)", [both]);
    await w.f.admin.query("delete from retention_holds where tenant_id = any($1)", [both]);
    await w.f.admin.query(
      "update tenants set deletion_requested_at = null, who_delete_workspace = 'admin', name = $2 where id = $1",
      [w.T.tenantId, name],
    );
    for (const [key, value] of Object.entries(SETTINGS)) await w.setting(key as SettingKey, value);
    for (const op of OPS) w.limits[op] = 10_000;
    w.since = (await w.f.admin.query<{ t: string }>("select clock_timestamp()::text t")).rows[0]!.t;
  };

  const make = async (key: string, label: string, role: string, c: Company): Promise<Who> => {
    const authUserId = randomUUID();
    const email = `${key}-${authUserId.slice(0, 8)}@k2027.example`;
    await w.f.admin.query(
      'insert into kaname_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt", "twoFactorEnabled") values ($1, $2, $3, true, now(), now(), false)',
      [authUserId, label, email],
    );
    const p = await w.f.person(c.tenantId, c.rootScope, { name: label, authUserId });
    await w.f.admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, $4, 'active')",
      [c.tenantId, p.id, authUserId, role],
    );
    return { ...p, email };
  };
  w.newCompany = async (companyName) => {
    const c = await w.f.company(companyName, `N${randomUUID().slice(0, 4).toUpperCase()}`);
    const boss = await make("boss", "消す会社の管理者", "admin", c);
    const staff = await make("staff", "消す会社のメンバー", "member", c);
    return { c, boss, staff };
  };

  beforeAll(async () => {
    w.f = await makeFixture();
    await migrateAuth(process.env["DATABASE_URL"]!);
    const web = async (hd: Headers) => {
      const m = /^Bearer fake:member:([0-9a-f-]{36}):([0-9a-f-]{36})(?::su=(\d+))?$/.exec(hd.get("authorization") ?? "");
      if (!m) return null;
      const ctx: TenantContext = {
        tenantId: m[1]!,
        userId: m[2]!,
        role: "member",
        stepUpAt: m[3] ? new Date(Number(m[3])) : null,
      };
      return { ctx, termsPending: false, sessionId: "", authUserId: "" };
    };
    Object.assign(hooks, w.f.hooks);
    app = createApp({
      version: "test",
      repo: await createRepository(w.f.pool),
      resolve: withDevice(web, createDeviceResolver(w.f.pool)) as never,
      contract: { hooks, limits: w.limits },
    });
    w.T = await w.f.company(name, "CL");
    w.O = await w.f.company("K-2027 の別の会社", "CO");
    w.admin = await make("admin", "高本 聖斗", "admin", w.T);
    w.admin2 = await make("admin2", "二人目の管理者", "admin", w.T);
    w.mgr = await make("mgr", "佐藤 花子", "manager", w.T);
    w.member = await make("member", "鈴木 一郎", "member", w.T);
    w.viewer = await make("viewer", "山口 健", "viewer", w.T);
    w.outsider = await make("outsider", "別の会社の管理者", "admin", w.O);
    await w.reset();
  }, 120_000);
  afterAll(async () => {
    await w.f?.close();
  });
  return w;
}
