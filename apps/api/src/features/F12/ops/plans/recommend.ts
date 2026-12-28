// プランのおすすめを付け替える口（K-2029・契約の口 recommendOpsPlan・POST /api/v1/ops/plans/:plan_key/recommend・関門 C2・D-128.72）。
//   値段を決めるを持つ運営の人は入口（契約の ops:plan_decide）と DB の関数（app.ops_require）の両方が見る。本人確認の取り直しは要らない。
//   ここで見る順：① 道の plan_key の形（入口に頼らない 2 層目・外は 422）→ ② opsTx の 1 取引で DB の関数 app.ops_plan_recommend を 1 回呼ぶ
//   （印を 1 つだけにする・運営の記録 plan.recommend を同じ取引で書く。もうおすすめなら何も書かない）→ 200 とそのプランの 1 行。
//   断り：無い鍵・消したプラン・まだ決めていない新しいプラン（P0002）→ 404・関数を呼べない（aclcheck_error）→ 503 E-PAGE-003・
//   ほかは opsErrorReply（K-947）。ログは場所と SQLSTATE だけ
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../../contract/deps.js";
import { opsErrorReply, opsTx } from "../db.js";
import { PLAN_KEY } from "./write.js";

const WHERE = "plans";

const unavailable = (word: string): HookReply => {
  console.error(`[ops] ${WHERE} のおすすめの DB が失敗した（${word}）`);
  return { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
};

export function createRecommendOpsPlan(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const key = a.c.req.param("plan_key");
    if (typeof key !== "string" || !PLAN_KEY.test(key))
      return {
        status: 422,
        body: {
          error: "validation_failed",
          code: "VALIDATION_ERROR",
          details: [{ field: "plan_key", message: "値の決まりの外" }],
        },
      };
    try {
      const j = await opsTx(
        appPool,
        a.ctx,
        async (cl) => (await cl.query<{ j: unknown }>("select app.ops_plan_recommend($1) as j", [key])).rows[0]?.j,
      );
      if (typeof j !== "object" || j === null) return unavailable("empty");
      return { status: 200, body: { data: j } };
    } catch (e) {
      const err = e as { code?: unknown; routine?: unknown } | null;
      if (err?.code === "42501" && err.routine === "aclcheck_error") return unavailable("42501");
      if (err?.code === "P0002") return { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
      return opsErrorReply(e, WHERE);
    }
  };
}
