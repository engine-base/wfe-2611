// チケットの本文に付けた物を外す口（K-2066・D-218・removeTicketAttachment・DELETE /api/v1/tickets/:id/attachments/:attachment_id）。
//   入口が「見える・書ける」を確かめた後、DB の関数がもう一度見る。やり取りに付けた物はここでは外せない（書き込みを消した時に一緒に消える）。
//   完了したチケットは 409（E-SEC-005・本文を直す口と同じ）。もう外した物・ほかのチケットの物は 404
import type pg from "pg";
import { isUuid } from "@kaname/contracts";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { bodyReply } from "../body/errors.js";
import { down } from "./refuse.js";

export function createRemoveTicketAttachment(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const id = a.c.req.param("attachment_id") ?? "";
    if (!isUuid(id))
      return {
        status: 422,
        body: {
          error: "validation_failed",
          code: "VALIDATION_ERROR",
          details: [{ field: "attachment_id", message: "uuid" }],
        },
      };
    try {
      const v = await withTenant(
        appPool,
        a.ctx,
        async (cl) =>
          (
            await cl.query<{ v: { id?: string; error?: string } }>(
              "select app.ticket_attachment_remove($1::uuid, $2::uuid) as v",
              [a.id, id],
            )
          ).rows[0]!.v,
      );
      return v.id ? { status: 200, body: { data: { id: v.id } } } : bodyReply(String(v.error));
    } catch (e) {
      return down("外す", e);
    }
  };
}
