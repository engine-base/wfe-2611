// 付けるファイルの上げ終わり（POST /api/uploads/attachments/:token/done・契約の口の外・K-2066）。順と守りは uploads/done-core.ts。
//   照らす：大きすぎ 413 E-ATT-001・空か求めた大きさと違う 400 E-ATT-003・実行形式の頭 415 E-ATT-002。上げている間に会社の合計を超えたら 409 E-ATT-004。
//   受けた物はまだどこにも付いていない（上げた本人だけが、決まった日数の内に付けられる）。答えは { data: { attachment } }
import { BLOCKED_MAGIC } from "../../F11/portal/attachment-check.js";
import type { Peeked, UploadKind } from "../../../uploads/done-core.js";
import { refusalBody } from "./refuse.js";

interface AttachmentPeeked extends Peeked {
  name: string;
  /** 画面に出す種類（置く時の種類 mime は、開いた時に中身が動かない物に直してある） */
  shown_mime: string;
  /** 今その会社に効く 1 つの大きさの上限 */
  max_bytes: number;
}

/** 中身の頭が、実行できる形式の印か */
export const isExecutable = (body: Uint8Array): boolean =>
  BLOCKED_MAGIC.some((m) => body.byteLength >= m.length && m.every((b, i) => body[i] === b));

export const attachmentUploadKind: UploadKind<AttachmentPeeked> = {
  path: "attachments",
  log: "attachments",
  peekSql: "select app.attachment_upload_peek($1) as v",
  reject: (p, body) => {
    if (body.byteLength > Number(p.max_bytes))
      return { status: 413, body: refusalBody("too_large", { max_bytes: Number(p.max_bytes) }) };
    if (body.byteLength === 0 || body.byteLength !== Number(p.size)) return { status: 400, body: refusalBody("empty") };
    return isExecutable(body) ? { status: 415, body: refusalBody("blocked") } : null;
  },
  accept: async (cl, hash, _p, ref, size) => {
    const v = (
      await cl.query<{ v: { id?: string; error?: string } | null }>(
        "select app.attachment_upload_done($1, $2, $3::bigint) as v",
        [hash, ref, size],
      )
    ).rows[0]?.v;
    if (v?.error === "total") return { status: 409, body: refusalBody("total") };
    return v?.id ?? null;
  },
  reply: (p, id, size) => ({ attachment: { id, name: p.name, mime: p.shown_mime, size } }),
};
