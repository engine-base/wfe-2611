// 関門 C4 ファイル／オブジェクト：objectStore.<op>(ref, ctx) だけ。fs／S3 SDK はこのパッケージの外では使えない（CI G19。Bridge の作業フォルダは例外 X-001）。
// 関門の中で 1 回だけ：権限（テナント・スコープ）→ サイズ・形式（何でも受け取る・D-029。上限だけ）→ 保持期間 → 署名 URL の発行と検証 → 証跡。
import { createHmac, timingSafeEqual } from "node:crypto";
import type { TenantContext } from "@kaname/db/context";
import type { Repository } from "@kaname/db/repository";
import { UUID_RE, uuidv7 } from "@kaname/db/id";
import { metaOf, PART_BYTES, placeSignedPut, readSignedPut, signedPutUrl } from "./signed-put.js";
import { markOf, partHeaders, partOf, type Part } from "./part.js";
import { servedAs } from "./served.js";
import { noTailSlash } from "./slash.js";

export interface ObjectMeta {
  size: number;
  contentType: string;
  expiresAt?: Date | null; // 保持期間（無ければ残す）
}
/** 実体の置き場（S3 互換／ローカル）。ドライバは関門の中だけで使う */
export interface StorageDriver {
  put(key: string, body: Uint8Array, meta: ObjectMeta): Promise<void>;
  get(key: string): Promise<{ body: Uint8Array; meta: ObjectMeta } | null>;
  delete(key: string): Promise<boolean>;
  /** from から to まで（to も含む）だけを読む。物が無ければ null。持たなければ get で全部読んで切る（K-2066） */
  part?(key: string, from: number, to: number): Promise<Uint8Array | null>;
  /** 中身を読まずに大きさと種類を見る。無ければ get で見る */
  head?(key: string): Promise<ObjectMeta | null>;
  /** 頭が prefix の鍵を、名前の順に limit 個まで。途中でやめた上げの後始末だけが使う */
  list?(prefix: string, limit: number): Promise<string[]>;
}
export interface StoreOptions {
  maxBytes?: number; // 既定 50MB（E-LIM-002）
  signingSecret: string;
  defaultRetentionDays?: number | null;
  /** 外の置き場の期限つき URL を、置き場の仕組み（S3 の署名つき URL）で作る口（D-128.160）。無ければ外の置き場の URL は出さない */
  externalSigner?: ExternalSigner;
}
/** 外の置き場（S3 互換）のファイルの期限つき URL を、置き場自身の署名（SigV4）で作る。置き場の外の URL なら null（作らない） */
export interface ExternalSigner {
  presignGet(url: URL, ttlSeconds: number): Promise<string | null>;
  /** 置き場の鍵（参照）の物を、ブラウザや PC が直に読む期限つきの URL（大きい物を口の答えに載せない・K-2063）。
   *  置き場の名前（バケット）を知らない signer は持たない（そのときは口が体を返す） */
  presignRead?(key: string, o: PresignReadOptions): Promise<string>;
}
/** disposition は送り先が返す Content-Disposition（servedAs が作る）。無ければ、fileName（英数字）でその場で開く形 */
export interface PresignReadOptions {
  contentType: string;
  fileName: string;
  ttlSec: number;
  disposition?: string;
}
/** 上げ先を出すときの指定（K-950）。localBase は上げ先の受け口の住所（口の /api/uploads/local） */
export interface PresignPutOptions {
  contentType: string;
  size: number;
  ttlSec: number;
  localBase: string;
}
export type Outcome<T> =
  | { status: "done"; value: T; auditId?: string | undefined }
  | { status: "denied" | "failed"; reason: string; handoff: string; auditId?: string | undefined };
/** open の答え：置き場の期限つき URL・頼まれた範囲が物の外（物の大きさ）・体（partial なら部分） */
export type Opened =
  | { redirect: string }
  | { outside: number }
  | { body: Uint8Array; meta: ObjectMeta; headers: Record<string, string>; partial?: true };
export interface OpenOptions {
  ttlSec: number;
  actorFrom?: "last_sign";
  fileName?: string | null;
  download?: boolean;
  /** 要求の Range の頭。読める形なら、大きさに依らず部分を体で返す（置き場へ送らない） */
  range?: string | null | undefined;
}
/** 中身の頭の印を見るのに要る大きさ（PDF の印は頭の 1024 バイトの内・served.ts） */
const HEAD_BYTES = 1024;
export const MAX_BYTES_DEFAULT = 50 * 1024 * 1024;
/** 外の置き場の署名 URL の既定の期限（5 分・D-128.153） */
export const EXTERNAL_TTL_SEC = 300;
/** 口の答えに体を載せる上限（Vercel の関数の答えは 4.5MB まで）。超える物は置き場の期限つき URL へ送る。
 *  小さい物を送らないのは、画面の CSP の img-src が送り先の置き場を許さず、顔・ロゴの絵が出なくなるため */
export const INLINE_MAX_BYTES = 4_400_000;
const EXTERNAL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/;

/** 期限つき URL の期限：署名の時刻（X-Amz-Date）＋長さ（X-Amz-Expires）。読めなければ呼んだ時刻＋ttl */
function expiresOf(url: string, at: number, ttl: number): Date {
  try {
    const q = new URL(url).searchParams;
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(q.get("X-Amz-Date") ?? "");
    const sec = Number(q.get("X-Amz-Expires"));
    if (m && Number.isInteger(sec) && sec > 0)
      return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) + sec * 1000);
  } catch {
    // 下で呼んだ時刻から出す
  }
  return new Date(at + ttl * 1000);
}

/** 受け口（GET /files/:ref）の置き場所。apps/api の app.ts が agentRoutes を /api/auth-ext の下に置く */
export const FILES_MOUNT = "/api/auth-ext";
/** signUrl の道（/files/<ref>?exp=&sig=）に口の住所と受け口の置き場所を付けた、口の答えの url。
 *  口の住所が空（口の住所を持たない試験の土台だけ）なら道のまま。住所の末尾の / は全部外す */
export function filesUrl(base: string | null | undefined, path: string): string {
  if (!base) return path;
  return `${noTailSlash(base)}${FILES_MOUNT}${path}`;
}

/** 参照は必ずテナントの名前空間の中（tenants/<tenant_id>/<uuid>）。文字列連結で他社の鍵を作れない */
export function refOf(tenantId: string, id: string): string {
  return `tenants/${tenantId}/${id}`;
}
/** 参照を会社と物に分ける。会社も物も正式な uuid（@kaname/db/id の UUID_RE・契約の isUuid と同じ決まり・K-145）でなければ null（denied） */
export function parseRef(ref: string): { tenantId: string; id: string } | null {
  const parts = ref.split("/");
  if (parts.length !== 3 || parts[0] !== "tenants") return null;
  const [, tenantId, id] = parts as [string, string, string];
  return UUID_RE.test(tenantId) && UUID_RE.test(id) ? { tenantId, id } : null;
}

export class ObjectStore {
  constructor(
    private readonly repo: Repository,
    private readonly driver: StorageDriver,
    private readonly o: StoreOptions,
  ) {}
  private allowed(ref: string, ctx: TenantContext): boolean {
    const p = parseRef(ref);
    return !!p && !!ctx.tenantId && p.tenantId === ctx.tenantId;
  }
  private async audit(
    ctx: TenantContext,
    action: string,
    ref: string | null,
    payload: Record<string, unknown> = {},
  ): Promise<string | undefined> {
    return ctx.tenantId ? this.repo.audit(ctx, `object.${action}`, "object", ref, "C4", payload) : undefined;
  }

  /** 置く。参照を渡さなければ新しい参照を作る。参照を渡すなら、その会社の名前空間の中だけ（上げ先で決めた参照に置く・K-950） */
  async put(
    ctx: TenantContext,
    body: Uint8Array,
    meta: { contentType?: string; retentionDays?: number | null },
  ): Promise<Outcome<{ ref: string; size: number }>>;
  async put(
    ctx: TenantContext,
    ref: string,
    body: Uint8Array,
    meta: { contentType?: string; retentionDays?: number | null },
  ): Promise<Outcome<{ ref: string; size: number }>>;
  async put(
    ctx: TenantContext,
    a: Uint8Array | string,
    b: Uint8Array | { contentType?: string; retentionDays?: number | null },
    c?: { contentType?: string; retentionDays?: number | null },
  ): Promise<Outcome<{ ref: string; size: number }>> {
    const given = typeof a === "string" ? a : null;
    const body = (typeof a === "string" ? b : a) as Uint8Array;
    const meta = (typeof a === "string" ? c : b) as { contentType?: string; retentionDays?: number | null };
    if (!ctx.tenantId) return { status: "denied", reason: "文脈が無い", handoff: "ログインし直す" };
    if (given !== null && !this.allowed(given, ctx))
      return {
        status: "denied",
        reason: "ここには置けません",
        handoff: "権限のある人に頼む",
        auditId: await this.audit(ctx, "denied", given, { reason: "cross_tenant_or_bad_ref" }),
      };
    const max = this.o.maxBytes ?? MAX_BYTES_DEFAULT;
    if (body.byteLength > max)
      return {
        status: "denied",
        reason: `このファイルは大きすぎます（${Math.round(max / 1024 / 1024)}MB まで）。分けるか、圧縮してください`,
        handoff: "分けるか圧縮して上げ直す",
        auditId: await this.audit(ctx, "denied", null, { size: body.byteLength, reason: "too_large" }),
      };
    const ref = given ?? refOf(ctx.tenantId, uuidv7());
    const days = meta.retentionDays === undefined ? (this.o.defaultRetentionDays ?? null) : meta.retentionDays;
    const m: ObjectMeta = {
      size: body.byteLength,
      contentType: meta.contentType ?? "application/octet-stream",
      expiresAt: days ? new Date(Date.now() + days * 86400e3) : null,
    };
    try {
      await this.driver.put(ref, body, m);
    } catch (e) {
      return {
        status: "failed",
        reason: "保存先に書けませんでした",
        handoff: "少し待ってやり直す。続くなら運営に問い合わせる",
        auditId: await this.audit(ctx, "failed", ref, { reason: String(e) }),
      };
    }
    return {
      status: "done",
      value: { ref, size: m.size },
      auditId: await this.audit(ctx, "put", ref, { size: m.size, contentType: m.contentType, expiresAt: m.expiresAt }),
    };
  }

  /** opts.actorFrom：証跡の主が開いた人でなく「その参照の url を最後に受け取った人」のとき、その印を object.get の payload に残す（D-192.9） */
  async get(
    ctx: TenantContext,
    ref: string,
    opts?: { actorFrom?: "last_sign" },
  ): Promise<Outcome<{ body: Uint8Array; meta: ObjectMeta }>> {
    if (!this.allowed(ref, ctx))
      return {
        status: "denied",
        reason: "このファイルは見られません",
        handoff: "共有した人に頼む",
        auditId: await this.audit(ctx, "denied", ref, { reason: "cross_tenant_or_bad_ref" }),
      };
    const r = await this.driver.get(ref);
    if (!r) return { status: "failed", reason: "ファイルが無い（消えたか、保持期間を過ぎた）", handoff: "上げ直す" };
    if (r.meta.expiresAt && r.meta.expiresAt.getTime() < Date.now())
      return {
        status: "failed",
        reason: "保持期間を過ぎています",
        handoff: "上げ直す",
        auditId: await this.audit(ctx, "expired", ref),
      };
    await this.auditGet(ctx, ref, r.meta.size, opts?.actorFrom);
    return { status: "done", value: r };
  }

  /** 署名 URL の受け口が返す物。外の置き場が在り、口の答えに載らない大きさなら、置き場の期限つき URL（redirect）。ほかは体。
   *  権限・保持期間・証跡（object.get）は get と同じ。種類・名前・その場で開くか保存かは servedAs が決め、体の時は headers をそのまま答えに付ける。
   *  fileName は元のファイル名（無ければ参照の id）、download は開ける種類でも保存にする（K-2066） */
  async open(ctx: TenantContext, ref: string, o: OpenOptions): Promise<Outcome<Opened>> {
    const id = parseRef(ref)?.id ?? "file";
    const serve = { name: o.fileName, fallback: id, download: o.download };
    const direct = async () => {
      const r = await this.get(ctx, ref, o.actorFrom ? { actorFrom: o.actorFrom } : undefined);
      if (r.status !== "done") return r;
      const { body, meta } = r.value;
      const { headers } = servedAs({ ...serve, contentType: meta.contentType, body });
      return { ...r, value: { body, meta, headers } };
    };
    const presign = this.o.externalSigner?.presignRead?.bind(this.o.externalSigner);
    if (!this.allowed(ref, ctx) || (!presign && !o.range)) return direct();
    const meta = await metaOf(this.driver, ref);
    if (o.range && meta && !(meta.expiresAt && meta.expiresAt.getTime() < Date.now())) {
      const part = partOf(o.range, meta.size);
      if (part === "outside") return { status: "done", value: { outside: meta.size } };
      if (part) return this.openPart(ctx, ref, part, meta, serve, o.actorFrom);
    }
    if (!presign) return direct();
    // 無い・保持期間を過ぎた・答えに載る大きさは、今までどおり get が決める
    if (!meta || meta.size <= INLINE_MAX_BYTES || (meta.expiresAt && meta.expiresAt.getTime() < Date.now()))
      return direct();
    const as = servedAs({ ...serve, contentType: meta.contentType });
    const redirect = await presign(ref, {
      contentType: as.contentType,
      fileName: as.contentType === "application/pdf" ? `${id}.pdf` : id,
      disposition: as.disposition,
      ttlSec: Math.min(Math.max(Math.floor(o.ttlSec), 10), EXTERNAL_TTL_SEC),
    });
    return { status: "done", value: { redirect }, auditId: await this.auditGet(ctx, ref, meta.size, o.actorFrom) };
  }
  /** 部分を体で返す。種類と守りは全体と同じ決まり（中身の頭の印も、毎回頭を読んで確かめる）。証跡には、どこを読んだかも残す */
  private async openPart(
    ctx: TenantContext,
    ref: string,
    p: Part,
    meta: ObjectMeta,
    serve: { name: string | null | undefined; fallback: string; download: boolean | undefined },
    actorFrom?: "last_sign",
  ): Promise<Outcome<Opened>> {
    const body = await this.readPart(ref, p);
    const headTo = Math.min(HEAD_BYTES, meta.size) - 1;
    const head = p.from === 0 && p.to >= headTo ? body : await this.readPart(ref, { from: 0, to: headTo });
    if (!body || !head)
      return { status: "failed", reason: "ファイルが無い（消えたか、保持期間を過ぎた）", handoff: "上げ直す" };
    const { headers } = servedAs({ ...serve, contentType: meta.contentType, body: head });
    return {
      status: "done",
      value: {
        body,
        meta,
        headers: { ...headers, ...partHeaders(p, meta.size, markOf(ref, meta.size)) },
        partial: true,
      },
      auditId: await this.auditGet(ctx, ref, meta.size, actorFrom, p),
    };
  }
  private async readPart(ref: string, p: Part): Promise<Uint8Array | null> {
    if (!this.driver.part) return (await this.driver.get(ref))?.body.subarray(p.from, p.to + 1) ?? null;
    const body = await this.driver.part(ref, p.from, p.to);
    // 欠けた部分をつなぐと壊れた物になるので、頼んだ大きさでなければ返さない
    if (body && body.byteLength !== p.to - p.from + 1) throw new Error("置き場が、頼んだ範囲と違う大きさを返した");
    return body;
  }
  private auditGet(
    ctx: TenantContext,
    ref: string,
    size: number,
    actorFrom?: "last_sign",
    part?: Part,
  ): Promise<string | undefined> {
    return this.audit(ctx, "get", ref, { size, ...(actorFrom ? { actor_from: actorFrom } : {}), ...(part ?? {}) });
  }

  async delete(ctx: TenantContext, ref: string): Promise<Outcome<boolean>> {
    if (!this.allowed(ref, ctx))
      return {
        status: "denied",
        reason: "このファイルは消せません",
        handoff: "権限のある人に頼む",
        auditId: await this.audit(ctx, "denied", ref, { reason: "cross_tenant_or_bad_ref" }),
      };
    const ok = await this.driver.delete(ref);
    return { status: "done", value: ok, auditId: await this.audit(ctx, "delete", ref, { ok }) };
  }

  /** 署名 URL：期限つき。誰に出したかを証跡に残す。検証は verifySigned。
   *  答えは受け口の道（/files/<ref>?exp=&sig=）。口の答えにするときは filesUrl で口の住所を付ける */
  async signUrl(ctx: TenantContext, ref: string, ttlSeconds = 600): Promise<Outcome<{ url: string; expiresAt: Date }>> {
    if (!this.allowed(ref, ctx))
      return {
        status: "denied",
        reason: "このファイルは共有できません",
        handoff: "権限のある人に頼む",
        auditId: await this.audit(ctx, "denied", ref, { reason: "cross_tenant_or_bad_ref" }),
      };
    const exp = Math.floor(Date.now() / 1000) + Math.min(Math.max(ttlSeconds, 10), 86400);
    const sig = this.sign(ref, exp);
    const url = `/files/${encodeURIComponent(ref)}?exp=${exp}&sig=${sig}`;
    return {
      status: "done",
      value: { url, expiresAt: new Date(exp * 1000) },
      auditId: await this.audit(ctx, "sign", ref, { exp }),
    };
  }
  /** 外の置き場（運営の配布物・BRIDGE_RELEASE_BASE）のファイルへの短い期限の URL（D-128.153）。
   *  署名は Kaname の鍵ではなく置き場の仕組み（S3 の期限つき URL）で作る（D-128.160）。
   *  名前は目録に載ったものだけを呼び手が渡す（英数と . _ - だけ）。誰に出したかを証跡に残す */
  async signExternal(
    ctx: TenantContext,
    base: string,
    name: string,
    ttlSeconds = EXTERNAL_TTL_SEC,
    opts: { audit?: boolean } = {},
  ): Promise<Outcome<{ url: string; expiresAt: Date }>> {
    if (!base || !EXTERNAL_NAME.test(name) || name.includes(".."))
      return { status: "denied", reason: "このファイルは渡せません", handoff: "運営に問い合わせる" };
    if (!this.o.externalSigner)
      return { status: "failed", reason: "外の置き場の URL を作れません", handoff: "運営に問い合わせる" };
    const ttl = Math.min(Math.max(Math.floor(ttlSeconds), 10), 3600);
    let target: URL;
    try {
      target = new URL(`${base.replace(/\/$/, "")}/${encodeURIComponent(name)}`);
    } catch {
      return { status: "denied", reason: "このファイルは渡せません", handoff: "運営に問い合わせる" };
    }
    const at = Date.now();
    const url = await this.o.externalSigner.presignGet(target, ttl);
    // 置き場の頭（BRIDGE_RELEASE_BASE）が置き場の出どころの下に無い・path-style でない＝設定の誤り。配っていない（404）と混ぜず、届かない側に倒す
    if (!url)
      return {
        status: "failed",
        reason: "外の置き場の設定が置き場と合いません",
        handoff: "運営が置き場の設定を確かめる",
      };
    return {
      status: "done",
      value: { url, expiresAt: expiresOf(url, at, ttl) },
      // 目録（運営の中身）を読むための署名は証跡を残さない（D-138.2・K-133）。入れ物を渡すときは残す
      auditId: opts.audit === false ? undefined : await this.audit(ctx, "sign_external", null, { name, ttl }),
    };
  }
  /** 上げ先（K-950・K-2063）：Kaname の受け口（localBase）の、期限つきの URL。参照・大きさ・種類・分ける大きさを署名に入れる（違う体は断る）。
   *  外の置き場が在っても、その住所は出さない（画面の CSP が許すのは Kaname の口だけ）。受けるのは acceptSignedPut。
   *  誰に出したかを証跡に残す（名前は入れない） */
  async presignPut(
    ctx: TenantContext,
    ref: string,
    o: PresignPutOptions,
  ): Promise<Outcome<{ url: string; expiresAt: Date }>> {
    if (!this.allowed(ref, ctx))
      return {
        status: "denied",
        reason: "ここには置けません",
        handoff: "権限のある人に頼む",
        auditId: await this.audit(ctx, "denied", ref, { reason: "cross_tenant_or_bad_ref" }),
      };
    const max = this.o.maxBytes ?? MAX_BYTES_DEFAULT;
    if (!Number.isInteger(o.size) || o.size < 1 || o.size > max || !o.contentType)
      return { status: "denied", reason: "このファイルは置けません", handoff: "分けるか圧縮して上げ直す" };
    const ttl = Math.min(Math.max(Math.floor(o.ttlSec), 10), 3600);
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const url = signedPutUrl(this.o.signingSecret, o.localBase, {
      ref,
      contentType: o.contentType,
      size: o.size,
      exp,
      chunk: PART_BYTES,
    });
    return {
      status: "done",
      value: { url, expiresAt: new Date(exp * 1000) },
      auditId: await this.audit(ctx, "presign_put", ref, { size: o.size, mime: o.contentType }),
    };
  }
  /** 上げ先への要求の体の、ちょうどの大きさ（体を読む前に署名・期限・部分の番号を確かめる）。使えない上げ先なら null */
  signedPutBytes(query: Record<string, string | undefined>, now = Date.now()): number | null {
    return this.readPut(query, now)?.bytes ?? null;
  }
  private readPut(query: Record<string, string | undefined>, now: number): ReturnType<typeof readSignedPut> {
    return parseRef(query["ref"] ?? "") ? readSignedPut(this.o.signingSecret, query, now) : null;
  }
  /** 上げ先の受け口：署名・期限・体の大きさ・種類が署名どおりなら置く。part・parts が付いていれば部分として置き、そろったらつなぐ。
   *  違えば denied（受け口が 403・何も置かない）。セッションは見ない（署名だけで判定）。complete は本来の鍵に置き終わったか */
  async acceptSignedPut(
    query: Record<string, string | undefined>,
    body: Uint8Array,
    contentType: string | null,
    now = Date.now(),
  ): Promise<Outcome<{ ref: string; size: number; complete: boolean }>> {
    const deny = { status: "denied" as const, reason: "この上げ先は使えません", handoff: "もう一度ファイルを選ぶ" };
    const r = this.readPut(query, now);
    if (!r) return deny;
    try {
      const at = await placeSignedPut(this.driver, r, body, contentType, now);
      if (at === "refused") return deny;
      return { status: "done", value: { ref: r.put.ref, size: r.put.size, complete: at === "placed" } };
    } catch (e) {
      console.error(`[storage] 上げた物を置けなかった（${e instanceof Error ? e.name : "Error"}）`);
      return { status: "failed", reason: "保存先に書けませんでした", handoff: "少し待ってやり直す" };
    }
  }
  private sign(ref: string, exp: number): string {
    return createHmac("sha256", this.o.signingSecret).update(`${ref}\n${exp}`).digest("base64url");
  }
  /** 署名の検証（URL を受け取った側＝ダウンロードの入口） */
  verifySigned(ref: string, exp: number, sig: string, now = Date.now()): boolean {
    if (!Number.isFinite(exp) || exp * 1000 < now) return false;
    const want = Buffer.from(this.sign(ref, exp));
    const got = Buffer.from(sig);
    return want.length === got.length && timingSafeEqual(want, got);
  }
}

export { dispositionOf, fileNameOf, servedAs, type Served, type ServeInput } from "./served.js";
export {
  s3Client,
  s3Driver,
  s3Presigner,
  ensureBucket,
  bucketPublicUrl,
  checkBucketPrivate,
  provisionBucket,
  type S3Settings,
  type S3Like,
  type PrivateCheck,
} from "./s3.js";
