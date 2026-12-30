// 付ける決まりを読む口（K-2066・D-218・getAttachmentRules・GET /api/v1/attachments/settings）。
//   大きさと合計は、会社のプランの行（attachment_max・attachment_total）が先で、無ければ表 attachment_settings の値（合計は上限なし＝null）。読む所は DB の app.attachment_rules_of だけ
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { down } from "./refuse.js";

export interface AttachmentRules {
  readonly max_bytes: number;
  readonly max_files: number;
  readonly unattached_days: number;
  readonly blocked_extensions: readonly string[];
  readonly total_bytes_limit: number | null;
  readonly total_bytes_used: number;
}
export const readRules = async (cl: pg.PoolClient): Promise<AttachmentRules> => {
  const v = (await cl.query<{ v: AttachmentRules | null }>("select app.attachment_rules() as v")).rows[0]?.v;
  if (!v) throw new Error("付ける決まりの行が無い");
  return v;
};

export function createGetAttachmentRules(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    try {
      return { status: 200, body: { data: await withTenant(appPool, a.ctx, readRules) } };
    } catch (e) {
      return down("決まりを読む", e);
    }
  };
}
