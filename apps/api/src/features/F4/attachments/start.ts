// 上げ先を求める口（K-2066・D-218・startAttachmentUpload・POST /api/v1/attachments/uploads・201）。
//   体はこの口でなく上げ先へ分けて送る（K-2063）：行と 1 回だけの印を作り、関門 C4 が大きさと種類を署名した上げ先（upload_url）と、上げ終わりの受け口（done_url）を返す。
//   確かめる順：形（422）→ 空（E-ATT-003）→ 断る拡張子（E-ATT-002）→ グループ（404）→ 大きさ（E-ATT-001）→ 会社の合計（409 E-ATT-004）。後ろの 3 つは DB の関数が 1 本ずつ数える。
//   印はここで 1 回だけ返す（冪等の器に残さない）。ログに名前・印を出さない
import { randomBytes } from "node:crypto";
import type pg from "pg";
import type { ObjectStore } from "@kaname/storage";
import { withTenant } from "@kaname/db/context";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { afterReply } from "../../F1/password-reset/after-reply.js";
import { cleanName, tokenHash, UPLOAD_TTL_SEC } from "../../F12/inquiries/upload.js";
import { blockedName } from "../../F9/knowledge-upload/rules.js";
import { attachmentUploadKind } from "./done.js";
import { down, notFound, refuse } from "./refuse.js";
import { readRules } from "./rules.js";
import { sweepAttachments } from "./sweep.js";

export interface AttachmentDeps {
  appPool: pg.Pool;
  objects: Pick<ObjectStore, "presignPut" | "signUrl" | "delete">;
  /** 口の住所の頭（config.baseUrl） */
  baseUrl: string;
}
interface Started {
  data?: { id: string; upload_ref: string; expires_at: string; max_bytes: number };
  error?: string;
  max_bytes?: number;
}
type Ready = NonNullable<Started["data"]>;

async function begin(cl: pg.PoolClient, a: HookArgs, hash: string): Promise<HookReply | Ready> {
  const { scope_id, name: raw, mime, size } = a.input as { scope_id?: string | null } & Record<string, unknown>;
  if (size === 0) return refuse("empty");
  const name = cleanName(String(raw));
  if (blockedName(name, (await readRules(cl)).blocked_extensions)) return refuse("blocked");
  const v = (
    await cl.query<{ v: Started }>("select app.attachment_upload_start($1::uuid, $2, $3, $4::bigint, $5) as v", [
      scope_id ?? null,
      name,
      mime,
      size,
      hash,
    ])
  ).rows[0]!.v;
  if (v.data) return v.data;
  if (v.error === "gone") return notFound();
  if (v.error === "too_large") return refuse("too_large", { max_bytes: v.max_bytes });
  if (v.error === "total") return refuse("total");
  throw new Error("app.attachment_upload_start の知らない答え");
}

export function startAttachmentUploadHook(d: AttachmentDeps): Hook {
  const base = d.baseUrl.replace(/\/+$/, "");
  return {
    contractAtEntry: true, // 欄が無い・空白だけ・長すぎる・負の大きさは入口が 422 で断る
    noIdempotency: true, // 答えに 1 回だけの印（done_url）が入る。器に残さない
    before: async (a: HookArgs): Promise<HookReply> => {
      const token = randomBytes(32).toString("base64url");
      let v: HookReply | Ready;
      try {
        v = await withTenant(d.appPool, a.ctx, (cl) => begin(cl, a, tokenHash(token)));
      } catch (e) {
        return down("上げる行を作る", e);
      }
      if ("status" in v) return v;
      const s = await d.objects.presignPut(a.ctx, v.upload_ref, {
        contentType: String(a.input["mime"]),
        size: Number(a.input["size"]),
        ttlSec: UPLOAD_TTL_SEC,
        localBase: `${base}/api/uploads/local`,
      });
      // 署名が作れない：行は消さない（印が期限で使えなくなり、片付けが消す）
      if (s.status !== "done") return down("上げ先を作る", s.status);
      afterReply(sweepAttachments(d, a.ctx));
      return {
        status: 201,
        body: {
          data: {
            upload_url: s.value.url,
            done_url: `${base}/api/uploads/${attachmentUploadKind.path}/${token}/done`,
            expires_at: new Date(v.expires_at).toISOString(),
            max_bytes: Number(v.max_bytes),
          },
        },
      };
    },
  };
}
