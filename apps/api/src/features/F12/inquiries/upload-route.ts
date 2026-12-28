// 問い合わせの添付の上げ終わり（POST /api/uploads/inquiry/:token/done・契約の口の外・K-950・D-156.11）。
//   順と守りは apps/api/src/uploads/done-core.ts（K-2034 で種類ごとに差し替えられる形に出した）。ここは問い合わせだけの物：
//   大きさ＝400／413 E-INQ-004・種類が違う＝415 E-INQ-003・受けると検査の印・新しい参照・証跡を書く
import { Hono } from "hono";
import { KanameError } from "@kaname/errors";
import type { HookDeps } from "../../../hooks/registry.js";
import { localPut, uploadDone, type RejectStatus, type Rejected, type UploadKind } from "../../../uploads/done-core.js";
import { sniffOk } from "./sniff.js";

/** 1 つの添付の上限（D-156.26） */
export const INQUIRY_MAX_BYTES = 10 * 1024 * 1024;

const refuse = (status: RejectStatus, code: string): Rejected => ({
  status,
  body: { ...new KanameError(code).toJSON() },
});

export const inquiryUploadKind: UploadKind = {
  path: "inquiry",
  log: "inquiries",
  peekSql: "select app.inquiry_attachment_peek($1) as v",
  reject: (p, body) => {
    if (body.byteLength > INQUIRY_MAX_BYTES) return refuse(413, "E-INQ-004");
    if (body.byteLength !== Number(p.size)) return refuse(400, "E-INQ-004");
    return sniffOk(p.mime, body.subarray(0, 16)) ? null : refuse(415, "E-INQ-003");
  },
  accept: async (cl, hash, p, ref, size) => {
    const t = await cl.query<{ id: string | null }>("select app.inquiry_attachment_take($1) as id", [hash]);
    if (t.rows[0]?.id !== p.id) return null;
    const r = await cl.query<{ ok: boolean }>("select app.inquiry_attachment_done($1, $2, $3) as ok", [
      p.id,
      ref,
      size,
    ]);
    return r.rows[0]?.ok === true ? p.id : null;
  },
};

/** 問い合わせの受け口だけの形（server.ts はナレッジも束ねた uploads/route.ts を差す） */
export function inquiryUploadRoute(deps: Pick<HookDeps, "appPool" | "objects">): Hono {
  const app = new Hono();
  app.post("/inquiry/:token/done", (c) => uploadDone(deps, inquiryUploadKind, c));
  if (!deps.objects.hasExternalPut()) app.put("/local", (c) => localPut(deps, c));
  return app;
}
