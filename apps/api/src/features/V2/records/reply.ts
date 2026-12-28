// 台帳の 1 件の口（K-2019）で共にする「DB の関数を呼ぶ → 口の答えにする」部品。
//   関数の答えは { ok: true, … } か { error, field? }。断りの言葉 → 状態と番号：
//   not_found → 404（体は error と code だけ・在るかを漏らさない）／forbidden → 403／
//   stale → 409 E-REC-020／same_stage → E-REC-021／no_stages → E-REC-022／no_pc → E-REC-030／busy → E-REC-031／bad_draft → E-REC-032／
//   no_stuck → E-REC-033／gone → E-REC-034／linked → E-REC-041／
//   bad_key → 422 E-REC-003／bad_value → E-REC-004／bad_owner → E-REC-005／bad_stage → E-REC-006／bad_ticket → E-REC-040／
//   bad_group → E-REC-050／bad_dispatch → E-REC-051（欄は関数の field）／too_many・bad_result → 422（欄だけ）／ほか・例外 → 503 E-PAGE-003。
//   ログに 1 件の名前・金額・行の中身を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, invalidField, kindOf, unavailable } from "../../F9/settings/fn-reply.js";

export type Row = Record<string, unknown>;

const CONFLICTS: Readonly<Record<string, string>> = {
  stale: "E-REC-020",
  same_stage: "E-REC-021",
  no_stages: "E-REC-022",
  no_pc: "E-REC-030",
  busy: "E-REC-031",
  bad_draft: "E-REC-032",
  no_stuck: "E-REC-033",
  gone: "E-REC-034",
  linked: "E-REC-041",
};
/** 断りの言葉 → [番号, 関数が欄を返さなかった時の欄] */
const INVALIDS: Readonly<Record<string, readonly [string, string]>> = {
  bad_key: ["E-REC-003", "data"],
  bad_value: ["E-REC-004", "data"],
  bad_owner: ["E-REC-005", "owner_id"],
  bad_stage: ["E-REC-006", "stage_id"],
  bad_ticket: ["E-REC-040", "ticket_id"],
  bad_group: ["E-REC-050", "shares"],
  bad_dispatch: ["E-REC-051", "dispatch_ids"],
};
const PLAIN_INVALIDS: readonly string[] = ["too_many", "bad_result"];

export function notFound(): HookReply {
  return { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
}

/** 正本の番号つきの断り。文は正本のまま（体は error・code・message。欄が在れば details） */
function coded(kind: "conflict" | "validation_failed", code: string, field?: string): HookReply {
  const message = kanameError(code).entry.message;
  const base = { error: kind, code, message };
  if (kind === "conflict") return { status: 409, body: base };
  return { status: 422, body: field === undefined ? base : { ...base, details: [{ field, message }] } };
}

/** 入力の断り（422・正本の番号つき） */
export function invalidCoded(code: string, field: string): HookReply {
  return coded("validation_failed", code, field);
}

/** 関数の断り → 口の答え（読む口・409 を返さない口。知らない言葉は 503） */
export function refusal(out: Row): HookReply {
  const v = { error: String(out["error"]), field: typeof out["field"] === "string" ? out["field"] : undefined };
  if (v.error === "not_found") return notFound();
  if (v.error === "forbidden") return forbidden();
  const invalid = INVALIDS[v.error];
  if (invalid) return invalidCoded(invalid[0], v.field ?? invalid[1]);
  if (PLAIN_INVALIDS.includes(v.error)) return invalidField(v.field ?? "body");
  return unavailable();
}

/** 関数の断り → 口の答え（409 を契約に持つ口。ぶつかりの言葉は 409、ほかは refusal と同じ） */
export function conflictRefusal(out: Row): HookReply {
  const conflict = CONFLICTS[String(out["error"])];
  return conflict ? coded("conflict", conflict) : refusal(out);
}

type Params = (a: HookArgs) => unknown[] | HookReply;
type Before = (a: HookArgs) => Promise<HookReply>;

function call(
  appPool: pg.Pool,
  where: string,
  sql: string,
  params: Params,
  ok: (v: Row) => HookReply,
  no: (v: Row) => HookReply,
): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    const p = params(a);
    if (!Array.isArray(p)) return p;
    try {
      const v = await withTenant(appPool, a.ctx, async (cl) => (await cl.query<{ v: Row | null }>(sql, p)).rows[0]?.v);
      if (!v) return unavailable();
      return v["ok"] === true ? ok(v) : no(v);
    } catch (e) {
      console.error(`[ledger-records] ${where}できなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}

/** DB の関数を 1 つの取引で呼ぶ口を作る（409 を返さない口）。例外（commit の例外も）は 503（何も残らない） */
export function recFn(appPool: pg.Pool, where: string, sql: string, params: Params, ok: (v: Row) => HookReply): Before {
  return call(appPool, where, sql, params, ok, (v) => refusal(v));
}

/** 同じ形で、ぶつかり（409）を契約に持つ口を作る */
export function recWrite(
  appPool: pg.Pool,
  where: string,
  sql: string,
  params: Params,
  ok: (v: Row) => HookReply,
): Before {
  return call(appPool, where, sql, params, ok, (v) => conflictRefusal(v));
}

/** 1 件（Detail）を返す口の答え */
export const detailReply =
  (st: 200 | 201) =>
  (v: Row): HookReply => ({ status: st, body: { data: v["record"] } });
