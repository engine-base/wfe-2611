// いまの定義をテンプレとして保存する口（K-2020）：saveCompanyModelTemplate（POST /api/v1/company-model/templates）。体は読まない。
//   管理者かは 2 か所で確かめる（ここと DB の関数 app.company_model_template_save の中）。
//   テンプレの行と証跡は DB の関数が 1 つの取引で書く（落ちたら両方戻る）。同じ版の行が在ればその行を返す（増えない）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, isForbidden, sqlStateOf, unavailable } from "./reply.js";

export function createSaveCompanyModelTemplate(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    try {
      if (!(await a.repo.isAdmin(a.ctx))) return forbidden();
      const v = await withTenant(appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: unknown }>("select app.company_model_template_save() as v");
        return r.rows[0]?.v;
      });
      if (isForbidden(v)) return forbidden();
      const data = v && typeof v === "object" ? (v as { data?: unknown }).data : undefined;
      if (!data || typeof data !== "object") throw new Error("答えの形が違う");
      return { status: 200, body: { data } };
    } catch (e) {
      console.error(`[company-model] 保存する文が落ちた（${sqlStateOf(e)}）`);
      return unavailable();
    }
  };
}
