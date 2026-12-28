// 運営が会社を触る口から呼ぶ DB の土台（K-947・関門 C2・D-156.3・D-156.12・D-156.17・D-128.108）。
//   運営が別の会社を触る道は security definer の関数 app.ops_<名前> だけ。口はこの opsTx の中で関数を呼び、例外は opsErrorReply で答える。
//   opsTx         … 運営の文脈（role ops・tenantId null・userId は運営の会社の members.id）の 1 つの取引（withTenant）
//   opsAudit      … 運営の記録と指した会社の記録の両方に 1 行（app.record_ops_audit）。呼んだ取引が落ちれば両方戻る
//   opsErrorReply … DB の断り → 口の答え：42501 → 403 FORBIDDEN／P0002 → 404 NOT_FOUND（欄・details なし）／ほか → 503 E-PAGE-003
//                   ログは場所と SQLSTATE だけ（例外の文・値を出さない）
import type pg from "pg";
import { kanameError } from "@kaname/errors";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

/** 運営の文脈の 1 つの取引で fn を流す。運営の文脈でなければ投げる（会社の文脈で運営の関数を呼ばない） */
export async function opsTx<T>(
  pool: pg.Pool,
  ctx: TenantContext,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if (ctx.role !== "ops" || ctx.tenantId !== null || !ctx.userId) {
    throw new Error("opsTx は運営の文脈（role ops・tenantId null・userId あり）でだけ使う");
  }
  return withTenant(pool, ctx, fn);
}

export interface OpsAuditEntry {
  /** 指した会社（その会社の audit_events にも同じ行が残る） */
  readonly tenantId: string;
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly payload?: Record<string, unknown>;
}

/** 運営の記録と会社の記録の両方に 1 行（中を見るの許可 grant は付けない）。返すのは ops_audit_events.id */
export async function opsAudit(client: pg.PoolClient, a: OpsAuditEntry): Promise<string> {
  const r = await client.query<{ id: string }>("select app.record_ops_audit($1, $2, $3, $4, null, $5::jsonb) as id", [
    a.tenantId,
    a.action,
    a.targetType,
    a.targetId,
    JSON.stringify(a.payload ?? {}),
  ]);
  return r.rows[0]!.id;
}

const sqlState = (e: unknown): string => {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? code : "unknown";
};

/** DB の断りを口の答えに直す。どれでもない失敗は止める側に倒す（503） */
export function opsErrorReply(e: unknown, where: string): HookReply {
  const state = sqlState(e);
  // 関数を呼ぶ権限が無い（aclcheck_error・接続の役から EXECUTE が外れた）は止める側（503）。運営の人でない（ops_require の 42501）だけ 403
  if (state === "42501" && (e as { routine?: unknown } | null)?.routine === "aclcheck_error") {
    console.error(`[ops] ${where} の DB の関数を呼べない（42501）`);
    return { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
  }
  if (state === "42501") return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  if (state === "P0002") return { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
  console.error(`[ops] ${where} の DB が失敗した（${state}）`);
  return { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
}

/** 字の前後の空白だけを落とす（並び・物の中も）。中の字は変えない */
function trimmed(v: unknown): unknown {
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) return v.map(trimmed);
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, trimmed(x)]));
  return v;
}

/** 入力のうち keys の欄を、打ったままの字に替えた物。入口は字を NFKC で揃えるので「（月）」が「(月)」に変わる。
 *  人が読む字（プランの名前・上限の行・目的・スキルの中身・理由）は打ったまま残す（K-2025 の理由と同じ）。形は入口が先に見ている */
export async function opsTyped(a: HookArgs, keys: readonly string[]): Promise<Record<string, unknown>> {
  const raw = (await a.c.req.json().catch(() => null)) as unknown;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return a.input;
  const sent = raw as Record<string, unknown>;
  const typed = keys.filter((k) => a.input[k] !== undefined && sent[k] !== undefined);
  return { ...a.input, ...Object.fromEntries(typed.map((k) => [k, trimmed(sent[k])])) };
}

/** 運営の口の 503（E-PAGE-003）。ログは場所と訳の言葉だけ（理由の字・会社の名前を出さない） */
export function opsDown(where: string, why: string): HookReply {
  console.error(`[ops] ${where} の DB が失敗した（${why}）`);
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
}

/** DB の誤りの SQLSTATE（無ければ null） */
export function sqlStateOf(e: unknown): string | null {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

/** DB の断り → 答え。形の 2 層目（22023）だけ 422 に読み替え、ほかは運営の口の共通の読み替え（opsErrorReply） */
export function opsDbReply(e: unknown, where: string): HookReply {
  if (sqlStateOf(e) === "22023") {
    console.error(`[ops] ${where} の形の 2 層目が断った（22023）`);
    return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [] } };
  }
  return opsErrorReply(e, where);
}

/** 取り合いの断り（changed）→ 409 E-OPS-027。detail は { by_name, at }（欄と details は付けない） */
export function opsChangedReply(r: { by_name?: string | null; at?: string | null }): HookReply {
  return {
    status: 409,
    body: { ...kanameError("E-OPS-027").toJSON(), detail: { by_name: r.by_name ?? null, at: r.at ?? null } },
  };
}

/** 関数が返した断りの言葉をログに出せる形にする（英小文字と _ だけ。ほかは unknown） */
export const opsErrorWord = (error: unknown): string => (/^[a-z_]+$/.test(String(error)) ? String(error) : "unknown");

/** 入力の形が合わない（422）。details は欄と訳の並び */
export const opsInvalid = (details: readonly { field: string; message: string }[]): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [...details] },
});
