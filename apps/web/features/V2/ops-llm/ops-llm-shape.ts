// 運営：AI の動かし方と使用量（/ops/llm・K-2025）の、口の答え → 部品の値。状態を持たない（口を呼ぶのは頁の入れ物 app/(ops)/ops/llm）。
//   口の答え（getOpsLlm・getOpsLlmLimit）の形を使う前に確かめ、下絵と同じ計算（limits.ts の permitRows・costRows・meteredNotices）に渡す形へ直す。
//   上限・個別の印・届いたか・従量の値段・知らせる % は口の値をそのまま使う（ここで数を決めない）
import type { LimitChange } from "./limit-change";
import { costRows, meteredNotices, parseLimit, permitRows, type LimitOverrides, type LlmCompany } from "./limits";
import type { CostRow, MeteredNotice, PermitRow, PermitStatus, PlanLimit, ProviderUsageRow } from "./views";

export interface OpsLlmCompany {
  tenant_id: string;
  name: string;
  plan_key: string | null;
  plan_name: string | null;
  route: string | null;
  route_closed: string | null;
  provider: string | null;
  status: PermitStatus;
  allowed_on: string | null;
  used_man: number | null;
  reached: boolean;
  plan_limit_man: number | null;
  limit_man: number | null;
  custom: boolean;
  metered_yen_per_man: number | null;
  warn_percent: number | null;
  told_by: string | null;
}
export interface OpsLlmProvider {
  provider: string;
  companies: number;
  used_man: number;
  cost_yen: number | null;
}
export interface OpsLlmPlanLimit {
  plan_key: string;
  name: string;
  limit_man: number;
}
export interface OpsLlmData {
  month: string;
  can_edit: boolean;
  plan_limits: OpsLlmPlanLimit[];
  companies: OpsLlmCompany[];
  providers: OpsLlmProvider[];
}
export interface OpsLlmLimitChange {
  id: string;
  at: string;
  actor_name: string | null;
  from_man: number;
  to_man: number;
  reset: boolean;
  reason: string;
}
export interface OpsLlmLimitDetail {
  tenant_id: string;
  name: string;
  plan_key: string | null;
  plan_name: string | null;
  plan_limit_man: number | null;
  limit_man: number | null;
  custom: boolean;
  can_edit: boolean;
  history: OpsLlmLimitChange[];
}
/** 上限を変える口に送る体（limit_man が null＝プランの値に戻す） */
export interface LimitBody {
  limit_man: number | null;
  expected_limit_man: number;
  reason: string;
}
export type BodyOf = { kind: "invalid" } | { kind: "same" } | { kind: "send"; body: LimitBody };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const strOrNull = (v: unknown): v is string | null => v === null || str(v);
const int = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const intOrNull = (v: unknown): v is number | null => v === null || int(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
const listOf = (v: unknown, ok: (x: unknown) => boolean): boolean => Array.isArray(v) && v.every(ok);
const STATUSES: readonly string[] = ["allowed", "requested", "unneeded"];

function isCompany(v: unknown): boolean {
  if (!isRec(v)) return false;
  return (
    str(v["tenant_id"]) &&
    str(v["name"]) &&
    strOrNull(v["plan_key"]) &&
    strOrNull(v["plan_name"]) &&
    strOrNull(v["route"]) &&
    strOrNull(v["route_closed"]) &&
    strOrNull(v["provider"]) &&
    str(v["status"]) &&
    STATUSES.includes(v["status"]) &&
    strOrNull(v["allowed_on"]) &&
    intOrNull(v["used_man"]) &&
    bool(v["reached"]) &&
    intOrNull(v["plan_limit_man"]) &&
    intOrNull(v["limit_man"]) &&
    bool(v["custom"]) &&
    intOrNull(v["metered_yen_per_man"]) &&
    intOrNull(v["warn_percent"]) &&
    strOrNull(v["told_by"])
  );
}
const isProvider = (v: unknown): boolean =>
  isRec(v) && str(v["provider"]) && int(v["companies"]) && int(v["used_man"]) && intOrNull(v["cost_yen"]);
const isPlanLimit = (v: unknown): boolean => isRec(v) && str(v["plan_key"]) && str(v["name"]) && int(v["limit_man"]);
const isChange = (v: unknown): boolean =>
  isRec(v) &&
  str(v["id"]) &&
  str(v["at"]) &&
  !Number.isNaN(Date.parse(v["at"])) &&
  strOrNull(v["actor_name"]) &&
  int(v["from_man"]) &&
  int(v["to_man"]) &&
  bool(v["reset"]) &&
  str(v["reason"]);

/** getOpsLlm の答えの形か（欄の型と、許可の 3 つの値まで見る） */
export function isOpsLlm(d: unknown): d is OpsLlmData {
  if (!isRec(d)) return false;
  return (
    str(d["month"]) &&
    /^\d{4}-\d{2}$/.test(d["month"]) &&
    bool(d["can_edit"]) &&
    listOf(d["plan_limits"], isPlanLimit) &&
    listOf(d["companies"], isCompany) &&
    listOf(d["providers"], isProvider)
  );
}

/** getOpsLlmLimit・updateOpsLlmLimit の答えの形か */
export function isLimitDetail(d: unknown): d is OpsLlmLimitDetail {
  if (!isRec(d)) return false;
  return (
    str(d["tenant_id"]) &&
    str(d["name"]) &&
    strOrNull(d["plan_key"]) &&
    strOrNull(d["plan_name"]) &&
    intOrNull(d["plan_limit_man"]) &&
    intOrNull(d["limit_man"]) &&
    bool(d["custom"]) &&
    bool(d["can_edit"]) &&
    listOf(d["history"], isChange)
  );
}

const PROVIDER_NAMES: Readonly<Record<string, string>> = { anthropic: "Anthropic", openai: "OpenAI", google: "Google" };
/** 提供者の鍵 → 名前（知らない鍵は鍵のまま。提供者が増えても行は出る） */
export function providerName(key: string): string {
  return PROVIDER_NAMES[key] ?? key;
}

/** 動かし方の字。運営のキー（managed）は、許可の前は効かない（いつもの側は本人の PC・閉じている側は待つ） */
export function routeText(
  kind: string | null,
  provider: string | null,
  allowed: boolean,
  side: "default" | "closed",
): string {
  const fallback = side === "default" ? "本人の PC" : "待つ";
  if (kind === null || kind === "wait") return fallback;
  if (kind === "bridge") return "本人の PC";
  if (kind === "byok") return provider === null ? "自分のキー" : `自分のキー（${providerName(provider)}）`;
  if (kind === "managed") return allowed ? "運営のキー" : fallback;
  return "—";
}

/** 許可した日 "2026-12-01" → 「12/1」 */
export function sinceOf(day: string): string {
  const [, m, d] = day.split("-");
  return `${Number(m)}/${Number(d)}`;
}

/** 今月 "2026-12" → 超過を載せる請求書の日（翌月の 1 日）「1/1」 */
export function billOnOf(month: string): string {
  const m = Number(month.split("-")[1]);
  return `${(m % 12) + 1}/1`;
}

/** 提供者ごとの今月の使用量の行 */
export function usageRows(providers: readonly OpsLlmProvider[]): ProviderUsageRow[] {
  return providers.map((p) => ({
    provider: providerName(p.provider),
    companies: p.companies,
    tokens: p.used_man.toLocaleString("ja-JP"),
    cost: p.cost_yen === null ? "—" : `${p.cost_yen.toLocaleString("ja-JP")} 円`,
  }));
}

/** 口の会社 → 下絵と同じ計算に渡す会社の行（プランの鍵は会社ごとに引く：同じプランでも会社で版が違いうる） */
function companyOf(c: OpsLlmCompany): LlmCompany {
  const allowed = c.status === "allowed";
  const row: LlmCompany = {
    id: c.tenant_id,
    company: c.name,
    planKey: c.tenant_id,
    planName: c.plan_name ?? c.plan_key ?? "—",
    route: routeText(c.route, c.provider, allowed, "default"),
    routeClosed: routeText(c.route_closed, c.provider, allowed, "closed"),
    status: c.status,
    used: c.used_man,
    toldBy: c.told_by === null ? null : `${c.told_by}のAI`,
    meteredYenPerMan: c.metered_yen_per_man,
    reached: c.reached,
    warnPercent: c.warn_percent,
  };
  return c.allowed_on === null ? row : { ...row, since: sinceOf(c.allowed_on) };
}

export interface OpsLlmViewValues {
  permits: PermitRow[];
  usage: ProviderUsageRow[];
  costs: CostRow[];
  metered: MeteredNotice[];
  planLimits: PlanLimit[];
}

/** 口の答え → 画面の 3 つの表・知らせ・プランの上限の字 */
export function viewOf(data: OpsLlmData): OpsLlmViewValues {
  const companies = data.companies.map(companyOf);
  // 会社ごとのプランの上限（上限を数えない会社は並びに入れない＝棒も費用の行も出ない）
  const limits: PlanLimit[] = data.companies.flatMap((c) =>
    c.limit_man === null
      ? []
      : [{ key: c.tenant_id, name: c.plan_name ?? c.plan_key ?? "—", limit: c.plan_limit_man ?? c.limit_man }],
  );
  const overrides: LimitOverrides = Object.fromEntries(
    data.companies.flatMap((c) => (c.custom && c.limit_man !== null ? [[c.tenant_id, c.limit_man] as const] : [])),
  );
  return {
    permits: permitRows(companies, limits, overrides),
    usage: usageRows(data.providers),
    costs: costRows(companies, limits, overrides, null, billOnOf(data.month)),
    metered: meteredNotices(companies, limits, overrides),
    planLimits: data.plan_limits.map((p) => ({ key: p.plan_key, name: p.name, limit: p.limit_man })),
  };
}

const two = (n: number): string => String(n).padStart(2, "0");
/** ISO の時刻 → 日本時間の「12/26 14:30」 */
function stampJst(iso: string): string {
  const d = new Date(Date.parse(iso) + 9 * 60 * 60 * 1000);
  return `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** 1 社の上限の答えの履歴 → 小窓の履歴に渡す記録の並び（新しい順のまま） */
export function changesOf(detail: OpsLlmLimitDetail): LimitChange[] {
  return detail.history.map((h) => ({
    id: h.id,
    at: stampJst(h.at),
    who: h.actor_name ?? "—",
    companyId: detail.tenant_id,
    company: detail.name,
    from: h.from_man,
    to: h.to_man,
    reset: h.reset,
    reason: h.reason,
  }));
}

/** 小窓の「決める」→ 送る体。数でない・範囲の外は invalid・今と同じ数は same・プランの値と同じ数は「戻す」と同じ体 */
export function saveBody(value: string, current: number, planLimit: number, reason: string): BodyOf {
  const n = parseLimit(value);
  if (n === null) return { kind: "invalid" };
  if (n === current) return { kind: "same" };
  return { kind: "send", body: { limit_man: n === planLimit ? null : n, expected_limit_man: current, reason } };
}

/** 小窓の「プランの値に戻す」→ 送る体。個別でない会社は same（送らない） */
export function resetBody(current: number, custom: boolean, reason: string): BodyOf {
  if (!custom) return { kind: "same" };
  return { kind: "send", body: { limit_man: null, expected_limit_man: current, reason } };
}
