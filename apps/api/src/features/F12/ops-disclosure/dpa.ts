// 運営：開示資料の DPA の雛形（PDF）を置く・差し替える・開く（K-2063・D-217・関門 C2・C4）。
//   startOpsDpaUpload … 上げ先（関門 C4 が大きさと種類を署名した URL）と 1 回だけの印を出す。体はこの口でなく上げ先へ分けて送る。行が持つのは印の sha256 だけ
//   placeOpsDpaTemplate … 置いた体を読んで確かめ（大きさ・頭の %PDF-・終わり近くの %%EOF）、新しい参照に置き直してから新しい版にする。
//                         上げ先の URL は期限まで使えるので、確かめた後の置き直しで、受けた物を変えさせない（uploads/done-core.ts と同じ順）
//   getOpsDpaFile … 今の雛形の期限つき URL（まだ会社に出していない物も。運営の人なら誰でも）
//   置き場の名前空間は運営の会社。関数が返した参照の会社が運営の会社と違えば、置き場に触らずに 503。
//   ログは場所と種類だけ（名前・中身・印・参照を出さない）
import { createHash, randomBytes } from "node:crypto";
import { OPS_TENANT_ID } from "@kaname/db/id";
import type { TenantContext } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import { filesUrl, parseRef, type ObjectStore } from "@kaname/storage";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { cleanName, tokenHash, UPLOAD_TTL_SEC } from "../inquiries/upload.js";
import { opsDbReply, opsErrorReply, opsInvalid, opsTx, opsTyped } from "../ops/db.js";
import { callFn, down, okReply, WHERE, type FnAnswer, type Json, type OpsDisclosureDeps } from "./read.js";

export const PDF_TYPE = "application/pdf";
/** 開く URL の長さ（秒） */
export const DPA_URL_TTL_SEC = 600;
/** 終わりの印（%%EOF）を探す長さ（PDF の決まりで、終わりの 1024 バイトの中に在る） */
const TAIL_BYTES = 1024;
/** 印の形（32 バイトの乱数の base64url） */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface DpaDeps extends OpsDisclosureDeps {
  objects: Pick<ObjectStore, "presignPut" | "get" | "put" | "delete" | "signUrl">;
  /** 口の住所の頭（config.baseUrl） */
  baseUrl: string;
}
interface Started {
  data?: { upload_ref: string; expires_at: string };
  error?: string;
  max_bytes?: number;
}
interface Peeked {
  upload_ref: string;
  size: number;
  max_bytes: number;
}

const kindOf = (e: unknown): string => (e instanceof Error ? e.name : "Error");
const refuse = (status: 409 | 422, code: string, detail?: Json): HookReply => ({
  status,
  body: { ...kanameError(code).toJSON(), ...(detail ? { detail } : {}) },
});
const notPdf = (): HookReply => refuse(422, "E-DISC-008");
const tooLarge = (max: number): HookReply => refuse(422, "E-DISC-009", { max_bytes: max });
const badToken = (): HookReply => refuse(409, "E-DISC-010");

/** 運営の会社の名前空間で置き場に触る文脈（運営の人の文脈は会社を持たない） */
const storeCtx = (a: HookArgs): TenantContext => ({ tenantId: OPS_TENANT_ID, userId: a.ctx.userId, role: "ops" });
/** 参照が運営の会社の物か（関数の答えも信じ切らない） */
export const isOpsRef = (ref: unknown): ref is string =>
  typeof ref === "string" && parseRef(ref)?.tenantId === OPS_TENANT_ID;

/** 中身が PDF か：頭が %PDF-・終わり近くに %%EOF */
export function isPdf(body: Uint8Array): boolean {
  const b = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  return (
    b.subarray(0, 5).toString("latin1") === "%PDF-" && b.subarray(-TAIL_BYTES).toString("latin1").includes("%%EOF")
  );
}
/** 在る日か（2027-02-30 は false） */
function isDay(v: unknown): v is string {
  const m = typeof v === "string" ? DAY_RE.exec(v) : null;
  if (!m) return false;
  const d = new Date(`${m[0]}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().split("T")[0] === m[0];
}

export function startOpsDpaUploadHook(d: DpaDeps): Hook {
  const base = d.baseUrl.replace(/\/+$/, "");
  return {
    noIdempotency: true, // 答えに 1 回だけの印が入る。器に残さない
    before: async (a) => {
      const type = String(a.input["content_type"]).split(";")[0]!.trim().toLowerCase();
      const size = Number(a.input["size"]);
      const token = randomBytes(32).toString("base64url");
      let v: Started | null;
      try {
        v = await opsTx(d.appPool, a.ctx, async (cl) => {
          // PDF でない名乗りは行を作らずに断る。運営の人でお知らせを持つかは先に見る（持たない人には 403）
          if (type !== PDF_TYPE) {
            await cl.query("select app.ops_require('notice')");
            return { error: "not_pdf" };
          }
          const r = await cl.query<{ v: Started }>("select app.ops_dpa_upload_start($1, $2, $3) as v", [
            cleanName(a.input["name"]),
            size,
            tokenHash(token),
          ]);
          return r.rows[0]?.v ?? null;
        });
      } catch (e) {
        return opsDbReply(e, WHERE);
      }
      if (v?.error === "not_pdf") return notPdf();
      if (v?.error === "too_large") return tooLarge(Number(v.max_bytes));
      if (!v?.data || !isOpsRef(v.data.upload_ref)) return down("dpa_start");
      // 署名が作れない：行は消さない（印が期限で使えなくなる）
      try {
        const s = await d.objects.presignPut(storeCtx(a), v.data.upload_ref, {
          contentType: PDF_TYPE,
          size,
          ttlSec: UPLOAD_TTL_SEC,
          localBase: `${base}/api/uploads/local`,
        });
        if (s.status !== "done") return down(`dpa_presign_${s.status}`);
        return {
          status: 201,
          body: { data: { upload_url: s.value.url, token, expires_at: v.data.expires_at } },
        };
      } catch (e) {
        return down(`dpa_presign_${kindOf(e)}`);
      }
    },
  };
}

/** 置き場の物を消す（消せなくても答えは変えない。誰も読まない物が残るだけ） */
async function discard(d: DpaDeps, ctx: TenantContext, ref: string): Promise<void> {
  try {
    const r = await d.objects.delete(ctx, ref);
    if (r.status !== "done") console.error(`[ops] ${WHERE} の置き場の物を消せなかった（${r.status}）`);
  } catch (e) {
    console.error(`[ops] ${WHERE} の置き場の物を消せなかった（${kindOf(e)}）`);
  }
}

/** 確かめた体を新しい参照に置き直す。置けなければ null */
async function rePut(d: DpaDeps, ctx: TenantContext, body: Uint8Array): Promise<string | null> {
  try {
    const o = await d.objects.put(ctx, body, { contentType: PDF_TYPE });
    if (o.status === "done") return o.value.ref;
    console.error(`[ops] ${WHERE} の雛形を置き直せなかった（${o.status}）`);
  } catch (e) {
    console.error(`[ops] ${WHERE} の雛形を置き直せなかった（${kindOf(e)}）`);
  }
  return null;
}

/** 上げ先の物を読んで確かめる。受けない物は消してから断る。置き場が落ちた時は何も消さない（同じ印でやり直せる） */
async function readChecked(d: DpaDeps, ctx: TenantContext, p: Peeked): Promise<Uint8Array | HookReply> {
  let body: Uint8Array;
  try {
    const g = await d.objects.get(ctx, p.upload_ref);
    if (g.status !== "done") return g.status === "denied" ? down("dpa_get_denied") : badToken(); // まだ上がっていない
    body = g.value.body;
  } catch (e) {
    return down(`dpa_get_${kindOf(e)}`);
  }
  let no: HookReply | null = null;
  if (body.byteLength > Number(p.max_bytes)) no = tooLarge(Number(p.max_bytes));
  else if (!isPdf(body)) no = notPdf();
  else if (body.byteLength !== Number(p.size)) no = badToken(); // 名乗った大きさと違う物が置かれている
  if (!no) return body;
  await discard(d, ctx, p.upload_ref);
  return no;
}

export function createPlaceOpsDpaTemplate(d: DpaDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    // 人が書いた字は打ったまま残す（入口の NFKC で「（）」などを変えない）
    const note = (await opsTyped(a, ["checked_note"]))["checked_note"];
    const day = a.input["checked_on"];
    if (!isDay(day)) return opsInvalid([{ field: "checked_on", message: "在る日" }]);
    // 確かめた日は今日まで（日本の暦。YYYY-MM-DD は字の順が日の順）
    if (String(day) > new Date(Date.now() + 9 * 3600e3).toISOString().split("T")[0]!)
      return opsInvalid([{ field: "checked_on", message: "今日まで" }]);
    const token = String(a.input["token"]);
    const hash = TOKEN_RE.test(token) ? tokenHash(token) : "";
    let p: Peeked | null;
    try {
      p = await opsTx(
        d.appPool,
        a.ctx,
        async (cl) =>
          (await cl.query<{ v: Peeked | null }>("select app.ops_dpa_upload_peek($1) as v", [hash])).rows[0]?.v ?? null,
      );
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
    if (!p) return badToken();
    if (!isOpsRef(p.upload_ref)) return down("dpa_ref");
    const ctx = storeCtx(a);
    const body = await readChecked(d, ctx, p);
    if (!(body instanceof Uint8Array)) return body;
    const ref = await rePut(d, ctx, body);
    if (!ref) return down("dpa_put");
    let r: FnAnswer | null;
    try {
      r = await callFn<FnAnswer>(
        d,
        a,
        "select app.ops_dpa_template_place($1::jsonb, $2, $3, $4, $5, $6::date, $7) as v",
        [hash, ref, body.byteLength, createHash("sha256").update(body).digest("hex"), day, note],
      );
    } catch (e) {
      // 取引は戻り、印も使っていないまま。置き直した物だけ消す（上げ先の物は残るので、同じ印でやり直せる）
      await discard(d, ctx, ref);
      return opsDbReply(e, WHERE);
    }
    if (!r || typeof r.error === "string") {
      await discard(d, ctx, ref);
      return r?.error === "token" ? badToken() : down("dpa_place"); // 同時の 2 回目・確かめている間に期限が切れた
    }
    await discard(d, ctx, p.upload_ref);
    return okReply(r.data);
  };
}

/** 参照 → 期限つき URL。作れなければ null */
export async function dpaUrl(
  d: Pick<DpaDeps, "baseUrl"> & { objects: Pick<ObjectStore, "signUrl"> },
  userId: string | null,
  role: TenantContext["role"],
  ref: string,
): Promise<{ url: string; expires_at: string } | null> {
  if (!isOpsRef(ref)) return null;
  try {
    const s = await d.objects.signUrl({ tenantId: OPS_TENANT_ID, userId, role }, ref, DPA_URL_TTL_SEC);
    if (s.status === "done")
      return { url: filesUrl(d.baseUrl, s.value.url), expires_at: s.value.expiresAt.toISOString() };
  } catch (e) {
    console.error(`[disclosure] 雛形の URL を作れなかった（${kindOf(e)}）`);
  }
  return null;
}

export function createGetOpsDpaFile(d: DpaDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    let ref: string | undefined;
    try {
      ref = await opsTx(
        d.appPool,
        a.ctx,
        async (cl) => (await cl.query<{ v: string }>("select app.ops_dpa_file() as v")).rows[0]?.v,
      );
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
    const url = ref ? await dpaUrl(d, a.ctx.userId, "ops", ref) : null;
    return url ? { status: 200, body: { data: url } } : down("dpa_url");
  };
}
