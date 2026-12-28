// 会社モデルを読む口（K-2020）：getCompanyModel（GET /api/v1/company-model）。読むだけ（書かない・知らせない・証跡を残さない）。
//   管理者かは 2 か所で確かめる（ここと DB の関数 app.company_model_read の中）。管理者でなければ文を流さずに 403。
//   数えるのは会社の全部（見えるグループで絞らない）。行の守りの上の直の読みでは席が子のグループの管理者で数が欠けるので、security definer の関数 1 回で読む
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, isForbidden, sqlStateOf, unavailable } from "./reply.js";

export function createGetCompanyModel(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    try {
      if (!(await a.repo.isAdmin(a.ctx))) return forbidden();
      const v = await withTenant(appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: unknown }>("select app.company_model_read() as v");
        return r.rows[0]?.v;
      });
      if (isForbidden(v)) return forbidden();
      if (!v || typeof v !== "object") throw new Error("答えの形が違う");
      return { status: 200, body: { data: v } };
    } catch (e) {
      console.error(`[company-model] 読む文が落ちた（${sqlStateOf(e)}）`);
      return unavailable();
    }
  };
}
