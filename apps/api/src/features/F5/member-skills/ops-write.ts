// 運営：スキルを作る・新しい版を出す・プランで配る（K-2021・行為 A59・関門 C2）。
//   createOpsSkill（POST /api/v1/ops/skills）：下書き・版 1。同じ鍵は 409 E-SKILL-004。
//   releaseOpsSkill（POST /api/v1/ops/skills/:id/versions）：版 +1。名前と中身が今の版と同じなら 409 E-SKILL-005。
//   dealOpsSkill（PUT /api/v1/ops/skills/:id/plans）：配るプランの会社に配りを足し、外れた会社の配りを消した印にする。運営のプランに無い id は 422。
//   入口が ops の印・本人確認の取り直し・入力の形を先に見る。関数は頭で ops_require（2 層目）。配るもの・版・配り・運営の記録は 1 つの取引。
//   スキルでない・無い・消した :id は 404（関数の no_data_found）。ログは場所と SQLSTATE だけ
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsDown, opsErrorReply } from "../../F12/ops/db.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { callOps, WHERE } from "./ops-read.js";
import { plainRefusal, refusal, type Refuse, type Row } from "./reply.js";
import { createInput, dealInput, isUuid, releaseInput } from "./shape.js";

type Fn = (a: HookArgs) => Promise<HookReply>;

const isRow = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);

/** 関数の答え → 口の答え。断りの言葉のうち bad_plan は 422（欄 plan_ids） */
function settle(v: unknown, okStatus: number, refuse: Refuse): HookReply {
  if (!isRow(v)) return opsDown(WHERE, "empty");
  if (v["error"] === "bad_plan") return invalidField("plan_ids");
  if ("error" in v) return refuse(v["error"]);
  if (!isRow(v["data"])) return opsDown(WHERE, "shape");
  return { status: okStatus, body: isRow(v["meta"]) ? { data: v["data"], meta: v["meta"] } : { data: v["data"] } };
}

/** 入力を確かめ、関数を 1 回呼んで答える */
function opsWrite(
  appPool: pg.Pool,
  sql: string,
  okStatus: number,
  refuse: Refuse,
  params: (a: HookArgs) => unknown[] | HookReply,
): Fn {
  return async (a) => {
    const p = params(a);
    if (!Array.isArray(p)) return p;
    try {
      return settle(await callOps(appPool, a, sql, p), okStatus, refuse);
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
  };
}

export function createCreateOpsSkill(appPool: pg.Pool): Fn {
  return opsWrite(appPool, "select app.ops_skill_create($1, $2, $3::jsonb, $4) as v", 201, refusal, (a) => {
    const b = createInput(a.input);
    return "snapshot" in b ? [b.key, b.name, JSON.stringify(b.snapshot), b.reason] : b;
  });
}

export function createReleaseOpsSkill(appPool: pg.Pool): Fn {
  return opsWrite(appPool, "select app.ops_skill_release($1, $2, $3::jsonb, $4) as v", 201, refusal, (a) => {
    if (!isUuid(a.id)) return invalidField("id");
    const b = releaseInput(a.input);
    return "snapshot" in b ? [a.id, b.name, JSON.stringify(b.snapshot), b.reason] : b;
  });
}

export function createDealOpsSkill(appPool: pg.Pool): Fn {
  return opsWrite(appPool, "select app.ops_skill_deal($1, $2::uuid[], $3) as v", 200, plainRefusal, (a) => {
    if (!isUuid(a.id)) return invalidField("id");
    const b = dealInput(a.input);
    return "planIds" in b ? [a.id, b.planIds, b.reason] : b;
  });
}
