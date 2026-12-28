// 目標の口（K-2053）で共にする「DB の関数の断り → 状態と番号」の表と、行の読み方。
//   見える・直せる・版の確かめは DB の関数が 1 つの取引で持つ。口は断りの言葉を番号に直すだけ（契約の断りと 1 対 1）。
//   断りの体は error と code だけ（どの目標・どのチケットが駄目かを答えない）。ログに題・理由の文を出さない
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, invalidField, unavailable } from "../../F9/settings/fn-reply.js";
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

/** 断りの言葉 → 口の答え。field＝DB が入力の誤りと言った時に返す欄 */
export function goalRefusal(v: Row, field: string): HookReply {
  const why = String(v["error"] ?? "");
  if (why === "forbidden") return forbidden();
  if (why === "not_found") return gone();
  if (why === "input") return invalidField(field);
  const code = CONFLICTS[why];
  return code ? refuse(409, code) : unavailable();
}

/** 見ている人に見える目標の全部（親の後に子） */
export async function goalRows(ask: Ask, ended = false): Promise<Row[]> {
  const v = await ask("select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as v from app.goal_rows($1) r", [ended]);
  return v as unknown as Row[];
}

/** 会社の文脈の 1 つの取引で、DB の関数を 1 つ呼んで答えにする口 */
export function goalFn(
  d: GoalDeps,
  where: string,
  sql: string,
  params: (a: HookArgs) => unknown[] | HookReply,
  field: string,
  ok: (v: Row) => HookReply,
): Before {
  return async (a) => {
    const p = params(a);
    if (!Array.isArray(p)) return p;
    return inTenant(d, a, where, async (ask) => {
      const v = await ask(sql, p);
      return v["ok"] === true ? ok(v) : goalRefusal(v, field);
    });
  };
}
