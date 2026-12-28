// 運営の記録を、全部のワークスペースをまたいで読む口（K-2033・関門 C2・D-042・D-074.4・D-075.6・D-200.16）：
//   listOpsAudit（GET /api/v1/ops/audit）… 運営の記録・セキュリティの出来事・運営の人 の 3 つの区画
//   読むだけ（DB に書かない）。振る舞いの本体は DB の関数 app.ops_audit_read（20261228220000_ops_audit_read.sql）。
//   続きの印は、会社の記録（K-823）と同じ作り（時刻のマイクロ秒と id を base64url にした字）。区画（part）と組で受ける
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { decodeAuditCursor, encodeAuditCursor } from "../../F10/audit/patterns.js";
import { opsDbReply, opsInvalid, opsTx } from "./db.js";
import { AUDIT_LIMIT_DEFAULT, AUDIT_LIMIT_MAX } from "./workspace-log.js";

/** 1 つだけ読める区画（契約の QUERY_RANGES と同じ並び） */
export const OPS_AUDIT_PARTS = ["log", "security"] as const;
export type OpsAuditPart = (typeof OPS_AUDIT_PARTS)[number];

interface Key {
  at: string;
  id: string;
}
export interface OpsAuditQuery {
  part: OpsAuditPart | null;
  after: Key | null;
  limit: number;
}
type Issue = { field: string; message: string };

const KEYS: ReadonlySet<string> = new Set(["part", "cursor", "limit"]);

/** 問い合わせの値を整える。空の値は指定なし */
export function parseOpsAuditQuery(
  raw: Record<string, string>,
): { ok: true; value: OpsAuditQuery } | { ok: false; details: Issue[] } {
  const get = (k: string): string | null => (raw[k] === undefined || raw[k] === "" ? null : raw[k]!);
  const details: Issue[] = Object.keys(raw)
    .filter((k) => !KEYS.has(k))
    .map((field) => ({ field, message: "知らない問い合わせ" }));
  const partRaw = get("part");
  const part = OPS_AUDIT_PARTS.find((p) => p === partRaw) ?? null;
  if (partRaw !== null && part === null) details.push({ field: "part", message: OPS_AUDIT_PARTS.join("・") });
  const limitRaw = get("limit");
  const limit = limitRaw === null ? AUDIT_LIMIT_DEFAULT : /^[0-9]{1,3}$/.test(limitRaw) ? Number(limitRaw) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > AUDIT_LIMIT_MAX)
    details.push({ field: "limit", message: `1〜${AUDIT_LIMIT_MAX} の整数` });
  const cursorRaw = get("cursor");
  const after = cursorRaw === null ? null : decodeAuditCursor(cursorRaw);
  if (cursorRaw !== null && after === null) details.push({ field: "cursor", message: "続きの印の形" });
  else if (cursorRaw !== null && part === null) details.push({ field: "part", message: "続きの印は part と組で送る" });
  return details.length ? { ok: false, details } : { ok: true, value: { part, after, limit } };
}

interface Answer {
  logs_next: Key | null;
  security_next: Key | null;
  [k: string]: unknown;
}
const cursorOf = (k: Key | null): string | null => (k ? encodeAuditCursor(k.at, k.id) : null);

export function createListOpsAudit(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const parsed = parseOpsAuditQuery(a.c.req.query());
    if (!parsed.ok) return opsInvalid(parsed.details);
    const { part, after, limit } = parsed.value;
    try {
      const data = await opsTx(appPool, a.ctx, async (cl: pg.PoolClient) => {
        const r = await cl.query<{ j: Answer }>(
          "select app.ops_audit_read($1::text, $2::timestamptz, $3::uuid, $4::integer) as j",
          [part, after?.at ?? null, after?.id ?? null, limit],
        );
        return r.rows[0]!.j;
      });
      return {
        status: 200,
        body: { data: { ...data, logs_next: cursorOf(data.logs_next), security_next: cursorOf(data.security_next) } },
      };
    } catch (e) {
      return opsDbReply(e, "audit");
    }
  };
}
