// 目標の口（K-2053）で共にする「DB の関数の断り → 状態と番号」の表と、行の読み方。
//   見える・直せる・版の確かめは DB の関数が 1 つの取引で持つ。口は断りの言葉を番号に直すだけ（契約の断りと 1 対 1）。
//   断りの体は error と code だけ（どの目標・どのチケットが駄目かを答えない）。ログに題・理由の文を出さない
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, invalidField, unavailable } from "../../F9/settings/fn-reply.js";
import { isObj } from "../../F7/task-day/input.js";
import { gone, inTenant, refuse, type Ask, type Before, type Row, type TaskDayDeps } from "../../F7/task-day/reply.js";

export type { Ask, Before, Row };
export type GoalDeps = TaskDayDeps;

const CONFLICTS: Readonly<Record<string, string>> = {
  stale: "E-GOAL-001",
  parent: "E-GOAL-002",
  owner: "E-GOAL-003",
  unit: "E-GOAL-004",
  allocated: "E-GOAL-005",
  not_waiting: "E-GOAL-006",
  ended: "E-GOAL-007",
  dup: "E-GOAL-008",
  pc: "E-GOAL-009",
  busy: "E-GOAL-010",
  wide: "E-GOAL-011",
  same: "E-GOAL-012",
  ticket: "E-GOAL-013",
  goal: "E-GOAL-013",
};

/** 断りの言葉 → 口の答え。field＝DB が入力の誤りと言った時に返す欄。
 *  1 件を指す口の「見えない・無い」（not_found）は goalFnOn が 404 にする（指す物の無い口＝作る口は 404 を返さない） */
export function goalRefusal(v: Row, field: string): HookReply {
  const why = String(v["error"] ?? "");
  if (why === "forbidden") return forbidden();
  if (why === "input") return invalidField(field);
  const code = CONFLICTS[why];
  return code ? refuse(409, code) : unavailable();
}

/** 目標 1 本を読む口の断り：見えない・無い物は 404（在るかを漏らさない）。DB の読む関数はほかの断りを返さない */
export const goalReadRefusal = (v: Row): HookReply => (v["error"] === "not_found" ? gone() : unavailable());

/** 見ている人に見える目標の全部（親の後に子） */
export async function goalRows(ask: Ask, ended = false): Promise<Row[]> {
  const v = await ask("select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as v from app.goal_rows($1) r", [ended]);
  return v as unknown as Row[];
}

type Params = (a: HookArgs) => unknown[] | HookReply;
type Reply = (v: Row) => HookReply;

/** 人が書いた字の欄。入口の正規化（NFKC）の前の、打ったままの字を残す（チケットの題と同じ決まり・D-128.203）。前後の空白だけ落とす */
const TYPED = ["title", "why", "reason", "note"] as const;

/** 字の欄を打ったままの字に戻した入力。形は入口が契約で確かめ済みで、長すぎる字は DB の関数が断る */
async function asTyped(a: HookArgs): Promise<HookArgs> {
  const keys = TYPED.filter((k) => typeof a.input[k] === "string");
  if (keys.length === 0) return a;
  // 体は入口が読み終えて JSON と確かめた物。読めない時（中からの呼び出しで体が無い）は、入口がそろえた字のまま使う
  const raw = (await a.c.req.json().catch(() => null)) as unknown;
  if (!isObj(raw)) return a;
  const typed = keys.flatMap((k) => (typeof raw[k] === "string" ? [[k, raw[k].trim()] as const] : []));
  return { ...a, input: { ...a.input, ...Object.fromEntries(typed) } };
}

/** 会社の文脈の 1 つの取引で、DB の関数を 1 つ呼んで答えにする */
function callFn(d: GoalDeps, where: string, sql: string, params: Params, ok: Reply, refused: Reply): Before {
  return async (a) => {
    const p = params(await asTyped(a));
    if (!Array.isArray(p)) return p;
    return inTenant(d, a, where, async (ask) => {
      const v = await ask(sql, p);
      return v["ok"] === true ? ok(v) : refused(v);
    });
  };
}

/** 作る口（指す物が無い） */
export function goalFn(d: GoalDeps, where: string, sql: string, params: Params, field: string, ok: Reply): Before {
  return callFn(d, where, sql, params, ok, (v) => goalRefusal(v, field));
}

/** 1 件を指す口：見えない・無い物は 404（在るかを漏らさない） */
export function goalFnOn(d: GoalDeps, where: string, sql: string, params: Params, field: string, ok: Reply): Before {
  return callFn(d, where, sql, params, ok, (v) => (v["error"] === "not_found" ? gone() : goalRefusal(v, field)));
}
