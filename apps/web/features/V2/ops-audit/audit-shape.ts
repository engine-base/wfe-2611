// 運営の記録（K-2033）：口 listOpsAudit の答え → 下見と同じ部品 OpsAuditView に渡す値。純粋な関数だけ（口は呼ばない・@/ を読まない）。
//   時刻は日本時間（年が今と違う時だけ年を付ける）。上限を変えた行の言い方は「AI の動かし方と使用量」と同じ関数
//   役とできることの字は「運営の人」の画面と同じ関数（features/F12/ops/team-shape.ts）
import { CAP_KEYS, capLabelOf, roleOf } from "../../F12/ops/team-shape";
import { NO_REASON, limitChangeText } from "../ops-llm/limit-change";
import type { AuditLogRow, AuditPlace, OpsPersonRow, SecurityRow, SecurityState } from "./views";

interface PlaceFields {
  workspace_id: string | null;
  workspace_name: string | null;
  /** その会社の詳細を開けるか（消した会社・作りかけは開けない） */
  workspace_open: boolean;
}
export interface OpsAuditLog extends PlaceFields {
  id: string;
  at: string;
  /** null は仕組みが自分でした事 */
  actor_name: string | null;
  action: string;
  action_label: string;
  target_label: string | null;
  reason: string | null;
  from_man: number | null;
  to_man: number | null;
}
export interface OpsAuditSecurity extends PlaceFields {
  id: string;
  at: string;
  kind: string;
  label: string;
  person_name: string | null;
  handled: string;
  state: string;
}
export interface OpsAuditPerson {
  member_id: string;
  name: string;
  caps: string[];
  is_self: boolean;
}
export interface OpsAudit {
  logs: OpsAuditLog[];
  logs_total: number;
  logs_next: string | null;
  security: OpsAuditSecurity[];
  security_waiting: number;
  security_next: string | null;
  people: OpsAuditPerson[];
}
/** 続きを読める区画（口の part） */
export type AuditPart = "log" | "security";

export const TEAM_PATH = "/ops/team";
const EVERY_WORKSPACE = "全部のワークスペース";
const AUTO = "自動";
const EVERY_CAP = "全部";
const NOBODY = "—";
const LIMIT_RESET = "llm.limit_reset";

/** 答えの形か（形が違う答えは信じない） */
export function isAudit(d: unknown): d is OpsAudit {
  if (typeof d !== "object" || d === null) return false;
  const a = d as Record<string, unknown>;
  return (
    ["logs", "security", "people"].every((k) => Array.isArray(a[k])) &&
    ["logs_total", "security_waiting"].every((k) => typeof a[k] === "number")
  );
}

const JST_MS = 9 * 60 * 60 * 1000;
const two = (n: number): string => String(n).padStart(2, "0");
/** 日本時間の「12/26 09:10」。年が今と違えば「2025/12/09 10:00」 */
export function auditTime(iso: string, now: Date): string {
  const d = new Date(new Date(iso).getTime() + JST_MS);
  const thisYear = new Date(now.getTime() + JST_MS).getUTCFullYear();
  const day = `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  return d.getUTCFullYear() === thisYear ? day : `${d.getUTCFullYear()}/${day}`;
}

function placeOf(r: PlaceFields): AuditPlace {
  if (r.workspace_id === null) return { name: EVERY_WORKSPACE };
  const name = r.workspace_name ?? "";
  return r.workspace_open ? { name, href: `/ops/tenants/${r.workspace_id}?tab=log` } : { name };
}

function whatOf(r: OpsAuditLog): string {
  if (r.from_man !== null && r.to_man !== null)
    return limitChangeText({ from: r.from_man, to: r.to_man, reset: r.action === LIMIT_RESET });
  return r.target_label ? `${r.action_label}（${r.target_label}）` : r.action_label;
}

const logRow = (r: OpsAuditLog, now: Date): AuditLogRow => ({
  id: r.id,
  at: auditTime(r.at, now),
  who: r.actor_name ?? AUTO,
  place: placeOf(r),
  what: whatOf(r),
  reason: r.reason || NO_REASON,
});

const stateOf = (s: string): SecurityState => (s === "waiting" ? "waiting" : "done");
const securityRow = (r: OpsAuditSecurity, now: Date): SecurityRow => ({
  id: r.id,
  at: auditTime(r.at, now),
  what: r.label,
  place: placeOf(r),
  person: r.person_name || NOBODY,
  handled: r.handled,
  state: stateOf(r.state),
});

const capsText = (caps: readonly string[]): string => {
  if (CAP_KEYS.every((k) => caps.includes(k))) return EVERY_CAP;
  return (
    CAP_KEYS.filter((k) => caps.includes(k))
      .map(capLabelOf)
      .join("・") || NOBODY
  );
};
const personRow = (m: OpsAuditPerson): OpsPersonRow => ({
  id: m.member_id,
  name: m.name,
  role: roleOf(m.caps) || NOBODY,
  can: capsText(m.caps),
  self: m.is_self,
});

export interface OpsAuditProps {
  logs: AuditLogRow[];
  security: SecurityRow[];
  people: OpsPersonRow[];
  logTotal: number;
  waitingTotal: number;
  teamHref: string;
}
export function toAuditProps(a: OpsAudit, now: Date): OpsAuditProps {
  return {
    logs: a.logs.map((r) => logRow(r, now)),
    security: a.security.map((r) => securityRow(r, now)),
    people: a.people.map(personRow),
    logTotal: a.logs_total,
    waitingTotal: a.security_waiting,
    teamHref: TEAM_PATH,
  };
}

/** 後ろに足す（もう在る id は足さない） */
const append = <T extends { id: string }>(now: readonly T[], next: readonly T[]): T[] => {
  const seen = new Set(now.map((r) => r.id));
  return [...now, ...next.filter((r) => !seen.has(r.id))];
};
/** 運営の記録の続きを足す */
export const addLogs = (now: OpsAudit, next: OpsAudit): OpsAudit => ({
  ...now,
  logs: append(now.logs, next.logs),
  logs_total: next.logs_total,
  logs_next: next.logs_next,
});
/** セキュリティの出来事の続きを足す */
export const addSecurity = (now: OpsAudit, next: OpsAudit): OpsAudit => ({
  ...now,
  security: append(now.security, next.security),
  security_waiting: next.security_waiting,
  security_next: next.security_next,
});
