// K-2024「AI の動かし方」の口の試験 2 本（llm-routes.test.ts・llm-keys.test.ts）と MCP の試験が読む道具。
//   量の行・プランの上限・個別の上限・運営の許可・台帳の行・偽の確かめ・偽の金庫・口の本体を直に呼ぶ形を 1 か所に置く。
//   上限の置き場は運営の葉 K-2025 の形：プランの版の行の「上限の行」（plan_versions.quotas の鍵 llm_managed・万・K-2029）と、個別の表 ops_llm_limits（target_tenant_id・limit_man）。
//   （2026-12-28 PM：書いた時の前提 plans.limits の llm_monthly_man は、12/27 23:28 の決め「上限はプランごとの行で持つ」で K-2025・K-2029 が作った形と違ったので、
//    プランを置く道具 planLimit だけをその形に合わせた。試験の行と期待は変えていない）
//   試験は自分で作ったプランの行（key が k2024- で始まる）だけを使い、共有の free の行を書き換えない。作った行は cleanup で消す。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { SecretsGateway } from "@kaname/secrets";
import type { HookArgs, HookReply } from "../../../src/contract/deps.js";
import type { J, MeHarness, P } from "./me.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SRC = join(HERE, "..", "..", "..", "src");
/** 口の本体・確かめの置き場。準備で読まない（実装の前に、まだ無いファイルを準備で読んで準備ごと落とさない） */
export const FEATURE = join(SRC, "features", "F10", "llm-routes", "index.ts");
export const VERIFY = join(SRC, "features", "F10", "llm-routes", "verify.ts");

export const OPS = [
  "getLlmRoutes",
  "updateLlmRoutes",
  "ackLlmOverage",
  "putLlmKey",
  "revokeLlmKey",
  "ackLlmKeyAlert",
] as const;
export const TOP_KEYS = [
  "default_route",
  "keys",
  "managed_allowed",
  "offline_route",
  "offline_routes",
  "overage_acknowledged",
  "routes",
  "usage",
];
export const MAN = 10_000;
/** 試験が預けるキー（本物の形ではない字。答え・証跡・ログに出ない事を見るための印） */
export const KEY_A = "k2024-test-key-AAAAAAAAAAAAAAAA";
export const KEY_B = "k2024-test-key-BBBBBBBBBBBBBBBB";

export interface RouteRow {
  key: string;
  label: string;
  note: string;
  selectable: boolean;
  reason: string | null;
  needs_allow?: boolean;
  member_side?: boolean;
}
export interface KeyRow {
  provider: string;
  label: string;
  state: "valid" | "none" | "invalid";
  by: string | null;
  since: string | null;
  checked_at: string | null;
  alert_acknowledged: boolean;
}
export interface Answer {
  default_route: string;
  offline_route: string;
  routes: RouteRow[];
  offline_routes: RouteRow[];
  managed_allowed: boolean;
  keys: KeyRow[];
  usage: {
    period_start: string;
    managed: { tokens: number; limit: number | null };
    byok: { provider: string; label: string; tokens: number }[];
  };
  overage_acknowledged: boolean;
}
export interface Feature {
  read: (a: HookArgs) => Promise<HookReply>;
  save: (a: HookArgs) => Promise<HookReply>;
  ackOverage: (a: HookArgs) => Promise<HookReply>;
  putKey: (a: HookArgs) => Promise<HookReply>;
  revokeKey: (a: HookArgs) => Promise<HookReply>;
  ackKeyAlert: (a: HookArgs) => Promise<HookReply>;
}
export type VerifyResult = "ok" | "rejected" | "unreachable";
export interface VerifySpec {
  url: string;
  header: string;
  prefix: string;
  extra: Record<string, string>;
}

/** 日本時間の今月（shift 0）・先月（shift -1）の 1 日（YYYY-MM-DD） */
export const monthStart = (shift = 0): string => {
  const jst = new Date(Date.now() + 9 * 3_600_000);
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth() + shift, 1)).toISOString().slice(0, 10);
};
/** 日本時間の今日（YYYY-MM-DD） */
export const todayJst = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

/** ログインなしの呼び方（土台の Bearer を空にする） */
export const ANON = { headers: { authorization: "" } };

export function kit(h: MeHarness) {
  const made = { plans: [] as string[], kinds: [] as string[], providers: [] as string[] };

  const read = (p: P, anon = false) => h.call(p, "GET", "/llm-routes", anon ? ANON : {});
  const save = (p: P, body: unknown, anon = false) =>
    h.call(p, "PUT", "/llm-routes", anon ? { body, ...ANON } : { body });
  const ack = (p: P, anon = false) => h.call(p, "POST", "/llm-routes/overage-ack", anon ? ANON : {});
  const putKey = (p: P, provider: string, body: unknown, anon = false) =>
    h.call(p, "PUT", `/llm-routes/keys/${provider}`, anon ? { body, ...ANON } : { body });
  const revokeKey = (p: P, provider: string, anon = false) =>
    h.call(p, "DELETE", `/llm-routes/keys/${provider}`, anon ? ANON : {});
  const ackKey = (p: P, provider: string, anon = false) =>
    h.call(p, "POST", `/llm-routes/keys/${provider}/alert-ack`, anon ? ANON : {});
  const dataOf = async (r: Response): Promise<Answer> => (await h.json(r))["data"] as unknown as Answer;

  /** 使用量の行を 1 つ入れる（今月が既定）。limit は読まれない列 limit_value に入れる値 */
  async function meter(
    tenantId: string,
    key: string,
    value: number | null,
    o: { limit?: number | null; period?: string; deleted?: boolean } = {},
  ) {
    await h.f.admin.query(
      `insert into usage_meters (tenant_id, meter_key, period_start, value, limit_value, deleted_at)
       values ($1, $2, $3::date, $4, $5, $6)`,
      [tenantId, key, o.period ?? monthStart(), value, o.limit ?? null, o.deleted ? new Date() : null],
    );
  }
  /** その会社を、試験が作ったプランに結ぶ。man が数ならプランの上限（万）・null なら上限の無いプラン */
  async function planLimit(tenantId: string, man: number | null) {
    const key = `k2024-${randomUUID().slice(0, 8)}`;
    const limits = man === null ? {} : { llm_monthly_man: man };
    const id = (
      await h.f.admin.query<{ id: string }>(
        "insert into plans (key, name, price_monthly, limits) values ($1, $2, 0, $3::jsonb) returning id",
        [key, `試験のプラン ${key}`, JSON.stringify(limits)],
      )
    ).rows[0]!.id;
    made.plans.push(id);
    // K-2025 の関数 app.llm_limit_for が読む形：そのプランの版の行の quotas（鍵 llm_managed・万）
    const quotas =
      man === null
        ? []
        : [{ key: "llm_managed", label: "運営のキーの月の上限", amount: man, unit: "万トークン相当", note: "" }];
    await h.f.admin.query("insert into plan_versions (plan_id, version, quotas) values ($1, 1, $2::jsonb)", [
      id,
      JSON.stringify(quotas),
    ]);
    await h.f.admin.query("update subscriptions set ended_at = now() where tenant_id = $1 and ended_at is null", [
      tenantId,
    ]);
    await h.f.admin.query("insert into subscriptions (tenant_id, plan_id, started_at) values ($1, $2, now())", [
      tenantId,
      id,
    ]);
  }
  /** 運営がその会社だけに決めた上限（万）。K-2025 の表 ops_llm_limits */
  async function customLimit(tenantId: string, man: number) {
    await h.f.admin.query(
      `insert into ops_llm_limits (target_tenant_id, limit_man) values ($1, $2)
       on conflict (target_tenant_id) do update set limit_man = excluded.limit_man`,
      [tenantId, man],
    );
  }
  /** 運営が運営マネージドを許可した形にする（生きた行が無ければ作る） */
  async function allowManaged(tenantId: string, on = true) {
    const n = await h.num("select count(*) as n from llm_routes where tenant_id = $1 and deleted_at is null", [
      tenantId,
    ]);
    if (n === 0) await h.f.admin.query("insert into llm_routes (tenant_id) values ($1)", [tenantId]);
    await h.f.admin.query(
      "update llm_routes set managed_allowed_at = case when $2 then now() end where tenant_id = $1 and deleted_at is null",
      [tenantId, on],
    );
  }
  const liveRows = (tenantId: string) =>
    h.rows<{
      id: string;
      default_kind_id: string | null;
      offline_kind_id: string | null;
      overage_ack_period: string | null;
      updated_by: string | null;
      updated_at: string;
    }>(
      `select id, default_kind_id, offline_kind_id, overage_ack_period::text as overage_ack_period, updated_by, updated_at::text as updated_at
         from llm_routes where tenant_id = $1 and deleted_at is null`,
      [tenantId],
    );
  /** その会社のキーの行（失効した物も） */
  const keyRows = (tenantId: string) =>
    h.rows<{
      id: string;
      provider_key: string;
      vault_ref: string;
      state: string;
      deposited_by: string | null;
      revoked: boolean;
      acked: boolean;
    }>(
      `select id, provider_key, vault_ref, state, deposited_by::text as deposited_by,
              revoked_at is not null as revoked, invalid_ack_at is not null as acked
         from llm_keys where tenant_id = $1 order by created_at, id`,
      [tenantId],
    );
  const lastAudit = (tenantId: string, action: string) =>
    h.one<{
      payload: Record<string, unknown>;
      target_type: string;
      target_id: string | null;
      choke_point_id: string;
      actor_member_id: string;
    }>(
      `select payload, target_type, target_id::text as target_id, choke_point_id, actor_member_id::text as actor_member_id
         from audit_events where tenant_id = $1 and action = $2 order by occurred_at desc limit 1`,
      [tenantId, action],
    );
  /** その会社の証跡の payload を全部つないだ字（キーの値が混ざっていない事を見る） */
  const auditText = async (tenantId: string): Promise<string> =>
    JSON.stringify(
      await h.rows("select action, target_id::text as target_id, payload from audit_events where tenant_id = $1", [
        tenantId,
      ]),
    );

  /** 台帳に道の行を足す（cleanup で消す） */
  async function addKind(key: string, label: string, o: { sort: number; useDefault?: boolean; useOffline?: boolean }) {
    await h.f.admin.query(
      `insert into llm_route_kinds (key, label, note, offline_label, offline_note, use_default, use_offline, sort)
       values ($1, $2, $3, $2, $3, $4, $5, $6)`,
      [key, label, `${label}の説明`, o.useDefault ?? false, o.useOffline ?? false, o.sort],
    );
    made.kinds.push(key);
  }
  /** 台帳に提供者の行を足す（cleanup で消す） */
  async function addProvider(key: string, label: string, sort: number) {
    await h.f.admin.query(
      `insert into llm_providers (key, label, verify_url, verify_header, sort)
       values ($1, $2, $3, 'authorization', $4)`,
      [key, label, `https://${key}.example.test/v1/models`, sort],
    );
    made.providers.push(key);
  }
  const enableKind = (key: string, on: boolean) =>
    h.f.admin.query("update llm_route_kinds set enabled = $2 where key = $1", [key, on]);
  const enableProvider = (key: string, on: boolean) =>
    h.f.admin.query("update llm_providers set enabled = $2 where key = $1", [key, on]);

  /** 試験が足した行を消す（afterAll で呼ぶ） */
  async function cleanup() {
    const a = h.f.admin;
    if (made.kinds.length) {
      await a.query("update llm_routes set default_kind_id = null where default_kind_id = any($1::text[])", [
        made.kinds,
      ]);
      await a.query("update llm_routes set offline_kind_id = null where offline_kind_id = any($1::text[])", [
        made.kinds,
      ]);
      await a.query("delete from llm_route_kinds where key = any($1::text[])", [made.kinds]);
    }
    if (made.providers.length) {
      await a.query("delete from llm_keys where provider_key = any($1::text[])", [made.providers]);
      await a.query("delete from llm_providers where key = any($1::text[])", [made.providers]);
    }
    if (made.plans.length) {
      await a.query("delete from subscriptions where plan_id = any($1::uuid[])", [made.plans]);
      await a.query("delete from ops_llm_limits where plan_id = any($1::uuid[])", [made.plans]);
      await a.query("delete from plan_versions where plan_id = any($1::uuid[])", [made.plans]);
      await a.query("delete from plans where id = any($1::uuid[])", [made.plans]);
    }
    await a.query("update llm_route_kinds set enabled = true where key in ('bridge', 'byok', 'managed', 'wait')");
    await a.query("update llm_providers set enabled = true where key in ('anthropic', 'openai', 'google')");
  }

  /** DB の関数を、その人の会社の文脈で直に呼ぶ（断りは例外で返る） */
  const fn = (p: P, sql: string, params: unknown[] = []) =>
    withTenant(h.f.pool, { tenantId: p.tenantId, userId: p.id, role: "member" }, (cl) => cl.query(sql, params));
  const sqlState = async (run: Promise<unknown>): Promise<string> => {
    try {
      await run;
      return "";
    } catch (e) {
      return String((e as { code?: unknown }).code ?? "no-code");
    }
  };

  const argsOf = (p: P, input: Record<string, unknown> = {}, id: string | null = null): HookArgs =>
    ({ ctx: { tenantId: p.tenantId, userId: p.id, role: "member" }, input, id }) as unknown as HookArgs;
  const bodyOf = (r: HookReply) => r.body as J;
  const answerOf = (r: HookReply): Answer => bodyOf(r)["data"] as unknown as Answer;

  return {
    read,
    save,
    ack,
    putKey,
    revokeKey,
    ackKey,
    dataOf,
    meter,
    planLimit,
    customLimit,
    allowManaged,
    liveRows,
    keyRows,
    lastAudit,
    auditText,
    addKind,
    addProvider,
    enableKind,
    enableProvider,
    cleanup,
    fn,
    sqlState,
    argsOf,
    bodyOf,
    answerOf,
  };
}

/** 偽の確かめ：決めた結果を返し、呼ばれた中身を覚える */
export function fakeVerify(result: VerifyResult | (() => never) = "ok") {
  const calls: { tenantId: string; spec: VerifySpec; apiKey: string }[] = [];
  const state = { result };
  const verifyKey = async (ctx: TenantContext, spec: VerifySpec, apiKey: string): Promise<VerifyResult> => {
    calls.push({ tenantId: ctx.tenantId, spec, apiKey });
    if (typeof state.result === "function") return state.result();
    return state.result;
  };
  return { verifyKey, calls, state };
}

/** 偽の金庫（秘密の関門の、この葉が使う 3 つの口だけ）。置いた物・失効した物を覚え、失敗を差せる */
export function fakeSecrets() {
  const stored = new Map<string, { tenantId: string; kind: string; plaintext: string; revoked: boolean }>();
  const flags = { durable: true, failStore: false, limited: 0, failRevoke: false };
  const count = { store: 0, revoke: 0 };
  const gateway = {
    get durable() {
      return flags.durable;
    },
    store: async (ctx: TenantContext, kind: string, plaintext: string) => {
      count.store += 1;
      if (flags.limited > 0) return { status: "failed", reason: "上限", handoff: "待つ", retryAfterSec: flags.limited };
      if (flags.failStore) return { status: "failed", reason: "置けない", handoff: "もう一度" };
      const ref = `sec_${randomUUID()}`;
      stored.set(ref, { tenantId: ctx.tenantId, kind, plaintext, revoked: false });
      return { status: "done", value: ref };
    },
    revoke: async (ctx: TenantContext, ref: string) => {
      count.revoke += 1;
      if (flags.failRevoke) throw new Error("失効できなかった（試験）");
      const s = stored.get(ref);
      if (!s || s.tenantId !== ctx.tenantId || s.revoked) return false;
      s.revoked = true;
      return true;
    },
  };
  const live = (): string[] => [...stored].filter(([, s]) => !s.revoked).map(([ref]) => ref);
  return { gateway: gateway as unknown as SecretsGateway, stored, flags, count, live };
}

/** 口の本体を、偽の確かめと偽の金庫で作る（HTTP の入口は通さず、口の振る舞いを直に呼ぶ） */
export async function featureWith(
  h: MeHarness,
  o: { verify?: ReturnType<typeof fakeVerify>; secrets?: ReturnType<typeof fakeSecrets>; env?: string } = {},
) {
  const verify = o.verify ?? fakeVerify();
  const secrets = o.secrets ?? fakeSecrets();
  const m = (await import(FEATURE)) as {
    llmRoutesFeature: (d: {
      appPool: unknown;
      secrets: SecretsGateway;
      verifyKey: typeof verify.verifyKey;
      config: { env: string };
    }) => Feature;
  };
  const f = m.llmRoutesFeature({
    appPool: h.f.pool,
    secrets: secrets.gateway,
    verifyKey: verify.verifyKey,
    config: { env: o.env ?? "test" },
  });
  return { f, verify, secrets };
}
