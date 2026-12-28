// 運営のプラン の［プランを足す］：新しいプランの案を出す口（K-1935・契約の口 proposeOpsPlanAdd・関門 C2・D-192.18・D-128.72）。
//   値段の案を持つ運営の人は入口（契約の ops:plan_propose）。知らない欄・型の違いも入口（422）。
//   ここで見る順：① 値の決まり（契約の VALUE_RANGES と同じ字・外れは 422・入口に頼らない 2 層目）→
//   ② opsTx の 1 取引で DB の関数 app.ops_plan_add_propose を 1 回呼ぶ（プランの行＝まだ出ていない形・案＝決める人を待っている・記録を同じ取引で書く）→
//   断り：name_taken → 409 E-OPS-019（欄なし）・元にするプランが無い（P0002）→ 404（欄なし）・値の外（22023）→ 422。作れたら 201 と案の 1 行。
//   人数は null（上限なし）も受ける。上限の行・知らせる % は任意（省くと、決めた時に元にするプランの今の版の値を写す・K-2029）。
//   決める・差し戻すは今ある口（decide.ts）。DB の断りは opsErrorReply（K-947）。ログは場所と SQLSTATE だけ（名前・値段・理由を出さない）
import type pg from "pg";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../../contract/deps.js";
import { opsErrorReply, opsTx, opsTyped } from "../db.js";
import {
  MEMBERS_MAX,
  MEMBERS_MIN,
  NAME_MAX,
  PLAN_KEY,
  PRICE_MAX,
  REASON_MAX,
  TRIAL_MAX,
  TRIAL_MIN,
  TYPED_FIELDS,
  invalid,
  type Answer,
  type Detail,
} from "./write.js";
import { checkShape } from "./shape.js";

const WHERE = "plans";
export { NAME_MAX };
/** 受ける欄（全部が必須） */
export const ADD_FIELDS = ["name", "price_monthly", "member_limit", "trial_days", "base_plan_key", "reason"] as const;

const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isText = (v: unknown, max: number): boolean => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length >= 1 && [...s].length <= max;
};

/** 1 つの欄の値の決まり */
function ok(k: string, v: unknown): boolean {
  if (k === "name") return isText(v, NAME_MAX);
  if (k === "price_monthly") return isInt(v, 0, PRICE_MAX);
  if (k === "member_limit") return v === null || isInt(v, MEMBERS_MIN, MEMBERS_MAX);
  if (k === "trial_days") return isInt(v, TRIAL_MIN, TRIAL_MAX);
  if (k === "base_plan_key") return typeof v === "string" && PLAN_KEY.test(v);
  if (k === "reason") return isText(v, REASON_MAX);
  return false;
}

/** ① 入力。通れば DB に渡す体（名前と理由は前後の空白を落とす） */
export function checkAdd(input: Record<string, unknown>): { body: Record<string, unknown> } | { reply: HookReply } {
  const details: Detail[] = ADD_FIELDS.filter((k) => input[k] === undefined).map((k) => ({
    field: k,
    message: "必須",
  }));
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined || k === "quotas" || k === "notify_percent") continue;
    if (!ok(k, v)) details.push({ field: k, message: "値の決まりの外" });
  }
  const shape = checkShape(input);
  if (!shape.ok) details.push(...shape.details);
  if (details.length || !shape.ok) return { reply: invalid(details) };
  return {
    body: { ...input, ...shape.patch, name: String(input["name"]).trim(), reason: String(input["reason"]).trim() },
  };
}

/** ② DB の関数を 1 回呼ぶ（案の 1 行か、断りの言葉） */
const propose = async (cl: pg.PoolClient, body: Record<string, unknown>): Promise<Answer | undefined> =>
  (await cl.query<{ v: Answer }>("select app.ops_plan_add_propose($1::jsonb) as v", [JSON.stringify(body)])).rows[0]?.v;

export function createProposeOpsPlanAdd(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const c = checkAdd(await opsTyped(a, TYPED_FIELDS));
    if ("reply" in c) return c.reply;
    let r: Answer | undefined;
    try {
      r = await opsTx(appPool, a.ctx, (cl) => propose(cl, c.body));
    } catch (e) {
      const code = (e as { code?: unknown } | null)?.code;
      // 同時に同じ鍵（一意の違反）は後の方を断る
      if (code === "23505") return { status: 409, body: kanameError("E-OPS-019").toJSON() };
      if (code === "22023") return invalid([{ field: "body", message: "値の決まりの外" }]);
      return opsErrorReply(e, WHERE);
    }
    if (r?.error === "name_taken") return { status: 409, body: kanameError("E-OPS-019").toJSON() };
    if (!r || r.error !== undefined || r.data === undefined) {
      console.error(`[ops] ${WHERE} の DB が知らない答えを返した`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
    return { status: 201, body: { data: r.data } };
  };
}
