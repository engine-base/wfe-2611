// 上げ終わりの受け口の芯（K-950 で作った順を、K-2034 で種類ごとに差し替えられる形に出した・D-156.11）。
//   問い合わせの添付とナレッジのアップロードは、道・印の読み方・断り方・受け方だけが違い、順は同じ：
//   ① 印の行を鍵を取らずに読む → ② 関門 C4 で置き場の物を読む（DB の接続を持たない）→ ③ 照らす（大きさ・頭のバイト）
//   → ④ 照らした体を関門 C4 の put で新しい参照に置き直す（上げ先の URL は期限まで使えるので、照らした後の置き直しで受けた物を変えさせない）
//   → ⑤ 1 つの取引で受ける（同時の 2 回目は null＝404）→ ⑥ commit の後に上げ先の物を消す。
//   ③ で受けないときは上げ先の物を消す。② ④ が落ちたら何も消さず 503（印は残る＝やり直せる）。⑤ が落ちたら置き直した物だけ消して 503（案 A）。
//   セッションは見ない（印だけで判定）。ログに名前・中身・印を出さない
import type { Context } from "hono";
import type pg from "pg";
import { KanameError } from "@kaname/errors";
import type { ObjectStore } from "@kaname/storage";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { readBytesLimited } from "../contract/op.js";
import { tokenHash } from "../features/F12/inquiries/upload.js";

/** 印の形（32 バイトの乱数の base64url） */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export interface UploadDeps {
  appPool: pg.Pool;
  objects: Pick<ObjectStore, "get" | "put" | "delete" | "acceptSignedPut" | "signedPutBytes">;
}
/** 印から読んだ行（どの種類でも在る欄） */
export interface Peeked {
  id: string;
  tenant_id: string;
  member_id: string;
  mime: string;
  size: number;
  upload_ref: string;
}
export type RejectStatus = 400 | 409 | 413 | 415;
export interface Rejected {
  status: RejectStatus;
  body: Readonly<Record<string, unknown>>;
}
/** 上げる物の種類 1 つ */
export interface UploadKind<P extends Peeked = Peeked> {
  /** 道の 1 段（/api/uploads/<path>/:token/done）とログの頭 */
  readonly path: string;
  readonly log: string;
  /** 印の hash で行を読む文（$1・答えの列は v） */
  readonly peekSql: string;
  /** 照らす。受けないなら断り、受けるなら null */
  readonly reject: (p: P, body: Uint8Array) => Rejected | null;
  /** 取引の中で受ける。答えに載せる id・取れなければ null（同時の 2 回目・もう受けた）・受けない（量の上限など。置いた物は消す）なら断り */
  readonly accept: (
    cl: pg.PoolClient,
    hash: string,
    p: P,
    ref: string,
    size: number,
  ) => Promise<string | Rejected | null>;
  /** 答えの data の形。無ければ { id, size } */
  readonly reply?: (p: P, id: string, size: number) => Readonly<Record<string, unknown>>;
}

const kindOf = (e: unknown): string => (e instanceof Error ? e.name : "Error");
const down = (c: Context): Response => c.json(new KanameError("E-PAGE-003").toJSON(), 503);
const notFound = (c: Context): Response => c.json({ error: "not_found", code: "E-PAGE-001" }, 404);

/** 置き場の物を消す（消せなくても答えは変えない・記録は関門 C4 が残す）。what はログの字 */
async function discard(d: UploadDeps, log: string, ctx: TenantContext, ref: string, what: string): Promise<void> {
  try {
    await d.objects.delete(ctx, ref);
  } catch (e) {
    console.error(`[${log}] ${what}を置き場から消せなかった（${kindOf(e)}）`);
  }
}

async function peek<P extends Peeked>(d: UploadDeps, k: UploadKind<P>, hash: string): Promise<P | null> {
  return (await d.appPool.query<{ v: P | null }>(k.peekSql, [hash])).rows[0]?.v ?? null;
}

/** 印がまだ受けられていないか（読めなければ開いている扱い＝この後の断りに任せる） */
async function stillOpen<P extends Peeked>(d: UploadDeps, k: UploadKind<P>, hash: string): Promise<boolean> {
  try {
    return (await peek(d, k, hash)) !== null;
  } catch (e) {
    console.error(`[${k.log}] 上げ終わりの印を読み直せなかった（${kindOf(e)}）`);
    return true;
  }
}

/** ② 関門 C4 で上げ先の物を読む。置いていなければ空の体・置き場が落ちて投げたら null（503・何も消さない） */
async function readPlaced(
  d: UploadDeps,
  log: string,
  ctx: TenantContext,
  ref: string,
): Promise<{ body: Uint8Array; placed: boolean } | null> {
  try {
    const g = await d.objects.get(ctx, ref);
    return g.status === "done" ? { body: g.value.body, placed: true } : { body: new Uint8Array(0), placed: false };
  } catch (e) {
    console.error(`[${log}] 上げ先の物を読めなかった（${kindOf(e)}）`);
    return null;
  }
}

/** ④ 照らした体を新しい参照に置き直す。failed・denied を返すときも投げるときも null（value を読まない・何も消さない） */
async function rePut(
  d: UploadDeps,
  log: string,
  ctx: TenantContext,
  p: Peeked,
  body: Uint8Array,
): Promise<string | null> {
  try {
    const o = await d.objects.put(ctx, body, { contentType: p.mime });
    if (o.status === "done") return o.value.ref;
    console.error(`[${log}] 照らした物を置き直せなかった（${p.id}・${o.status}）`);
  } catch (e) {
    console.error(`[${log}] 照らした物を置き直せなかった（${p.id}・${kindOf(e)}）`);
  }
  return null;
}

/** 上げ終わりを 1 回受ける */
export async function uploadDone<P extends Peeked>(d: UploadDeps, k: UploadKind<P>, c: Context): Promise<Response> {
  const token = c.req.param("token") ?? "";
  if (!TOKEN_RE.test(token)) return notFound(c);
  const hash = tokenHash(token);
  let p: P | null;
  try {
    p = await peek(d, k, hash);
  } catch (e) {
    console.error(`[${k.log}] 上げ終わりの印を読めなかった（${kindOf(e)}）`);
    return down(c);
  }
  if (!p) return notFound(c);
  const ctx: TenantContext = { tenantId: p.tenant_id, userId: p.member_id, role: "member" };
  const got = await readPlaced(d, k.log, ctx, p.upload_ref);
  if (!got) return down(c);
  // 置いていない：同時の 2 回目が、勝った側の ⑥ の後に読んだ形でもある。印がもう受けられていれば 404（400 にしない）
  if (!got.placed && !(await stillOpen(d, k, hash))) return notFound(c);
  const no = k.reject(p, got.body);
  if (no) {
    if (got.placed) await discard(d, k.log, ctx, p.upload_ref, "受けない物");
    return c.json(no.body, no.status);
  }
  const ref = await rePut(d, k.log, ctx, p, got.body);
  if (!ref) return down(c);
  const row = p;
  let id: string | Rejected | null;
  try {
    id = await withTenant(d.appPool, ctx, (cl) => k.accept(cl, hash, row, ref, got.body.byteLength));
  } catch (e) {
    // 案 A：取引は戻り印も行も検査前のまま。置き直した物だけ消し、上げ先の物は残す（同じ上げ終わりでやり直せる）
    console.error(`[${k.log}] 上げ終わりを記録できなかった（${p.id}・${kindOf(e)}）`);
    await discard(d, k.log, ctx, ref, "置き直した物");
    return down(c);
  }
  // 同時の 2 回目・もう受けた：自分が置き直した物だけ消す（上げ先の物は勝った側が消す）
  if (!id) {
    await discard(d, k.log, ctx, ref, "置き直した物");
    return notFound(c);
  }
  if (typeof id !== "string") {
    await discard(d, k.log, ctx, ref, "置き直した物");
    await discard(d, k.log, ctx, p.upload_ref, "受けない物");
    return c.json(id.body, id.status);
  }
  // ⑥ 上げ先の物を消す。落ちても 200（受けた物は新しい参照に在る・上げ先の物は誰も読まない）
  await discard(d, k.log, ctx, p.upload_ref, "受けた物の上げ先の物");
  const size = got.body.byteLength;
  return c.json({ data: k.reply ? k.reply(p, id, size) : { id, size } }, 200);
}

/** もう終わった上げ先（受けた・消した・期限切れ）なら、その行の持ち主。まだ受けられるなら null */
async function closedBy(d: UploadDeps, ref: string): Promise<TenantContext | null> {
  const v = (
    await d.appPool.query<{ v: { tenant_id: string; member_id: string; role: "member" | "ops" } | null }>(
      "select app.upload_closed($1) as v",
      [ref],
    )
  ).rows[0]?.v;
  return v ? { tenantId: v.tenant_id, userId: v.member_id, role: v.role } : null;
}

/** 上げ先の受け口（K-950・K-2063。外の置き場が在っても無くても通る）：署名どおりの大きさと種類の体だけを置く。違えば 403。
 *  体を読む前に署名を確かめ、署名した大きさを超えて読まない。
 *  受けた後の上げ先は、URL の期限の内でも 403（どの行も指さない物を置き場に残さない・K-2066）。置いている間に上げ終わりが受けた時は、置いた後にもう 1 度見て消す */
export async function localPut(d: UploadDeps, c: Context): Promise<Response> {
  const forbidden = (): Response => c.json({ error: "forbidden", code: "SIGNATURE_INVALID" }, 403);
  const query = c.req.query();
  const bytes = d.objects.signedPutBytes(query);
  if (bytes === null) return forbidden();
  const ref = query["ref"]!; // 署名が合った参照
  try {
    if (await closedBy(d, ref)) return forbidden();
    const body = await readBytesLimited(c, bytes);
    if (!body) return forbidden();
    const r = await d.objects.acceptSignedPut(query, body, c.req.header("content-type") ?? null);
    if (r.status !== "done") return r.status === "denied" ? forbidden() : down(c);
    const late = r.value.complete ? await closedBy(d, ref) : null;
    if (!late) return c.body(null, 200);
    await discard(d, "uploads", late, ref, "受けた後に置かれた物");
    return forbidden();
  } catch (e) {
    console.error(`[uploads] 上げ先が使えるかを確かめられなかった（${kindOf(e)}）`);
    return down(c);
  }
}
