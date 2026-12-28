// 仮説と施策・自分の目標・ふりかえり（K-2054）の口で共にする「DB の関数の答え → 口の答え」。
//   関数の答えは { ok, data, made? } か { error, field? }。断りの言葉 → 状態と番号：
//   not_found → 404（在るかを漏らさない）／forbidden → 403／stale → 409 E-HYP-001／state → E-HYP-002／pc → E-HYP-003／busy → E-HYP-004／
//   no_data → E-HYP-005／bad_goal → 422 E-HYP-006／bad_owner → E-HYP-007／bad_measure・bad_key → 422（欄だけ）／ほか・例外 → 503 E-PAGE-003。
//   ログに仮説の中身・金額を出さない（口の名前と例外の種類だけ・fnCaller）
import type { HookReply } from "../../../contract/deps.js";
import { conflict, fnCaller, forbidden, invalidField, unavailable, type Outcome } from "../../F9/settings/fn-reply.js";
import { invalidCoded, notFound } from "../records/reply.js";

const CONFLICTS: Readonly<Record<string, string>> = {
  stale: "E-HYP-001",
  state: "E-HYP-002",
  pc: "E-HYP-003",
  busy: "E-HYP-004",
  no_data: "E-HYP-005",
};
/** 断りの言葉 → [番号, 関数が欄を返さなかった時の欄] */
const INVALIDS: Readonly<Record<string, readonly [string, string]>> = {
  bad_goal: ["E-HYP-006", "goal_id"],
  bad_owner: ["E-HYP-007", "owner_id"],
};
const OWNER_FIELD = /(^|\.)owner_id$/u;

function refusal(error: string, field: string | undefined): HookReply {
  if (error === "forbidden") return forbidden();
  const code = CONFLICTS[error];
  if (code) return conflict(code);
  const invalid = INVALIDS[error];
  if (invalid) return invalidCoded(invalid[0], field ?? invalid[1]);
  // 施策の断りは欄だけ。担当の欄の時は「担当にできる人が見つからない」と同じ番号
  if (error === "bad_measure" && field && OWNER_FIELD.test(field)) return invalidCoded("E-HYP-007", field);
  if (error === "bad_measure" || error === "bad_key") return invalidField(field ?? "body");
  return unavailable();
}

type Answer = (v: Outcome | undefined) => HookReply;

/** 作ったチケットの id（made）が在れば meta に付ける */
const bodyOf = (v: { readonly data: unknown; readonly made?: unknown }): Record<string, unknown> =>
  v.made === undefined ? { data: v.data } : { data: v.data, meta: { made: v.made } };

/** 読む・直す口の答え（200） */
export function gotOf(v: Outcome | undefined): HookReply {
  if (!v) return unavailable();
  return "data" in v ? { status: 200, body: bodyOf(v) } : refusal(v.error, v.field);
}

/** 足す・頼む口の答え（201） */
export function madeOf(v: Outcome | undefined): HookReply {
  if (!v) return unavailable();
  return "data" in v ? { status: 201, body: bodyOf(v) } : refusal(v.error, v.field);
}

/** 1 件を指す口：見えない・無い物は 404（在るかを漏らさない）。ほかの答えは next のまま */
export const foundOr =
  (next: Answer): Answer =>
  (v) =>
    v && !("data" in v) && v.error === "not_found" ? notFound() : next(v);

export const hypFn = fnCaller("hypotheses");
export const reviewFn = fnCaller("goal-review");
