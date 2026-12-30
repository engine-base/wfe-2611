// 上げ先（関門 C4 の中だけ・K-950・K-2063）：Kaname の鍵で署名した URL を作る・確かめる・体を受けて置く。
//   ブラウザは外の置き場へ直に送らない（画面の CSP の connect-src に在るのは Kaname の口だけ）。
//   関数の体の上限（Vercel 4.5MB・画面の入口の中継 4MB）に収まるよう、大きい物は URL の chunk の大きさに分けて part・parts を付けて送る。
//   部分は会社の名前空間の外（upload-parts/…）に期限つきで置くので、参照（tenants/<会社>/<物>）からは読めない。
//   全部そろったら、つないで本来の鍵に 1 回で置き、部分を消す（本来の鍵に欠けた物が現れることは無い）
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ObjectMeta, StorageDriver } from "./index.js";

/** 1 回に送る大きさ。URL に載せて署名するので、画面と口の版がずれても同じ値で分ける */
export const PART_BYTES = 3 * 1024 * 1024;
export const PARTS_PREFIX = "upload-parts/";
/** 期限を過ぎた部分を消すまでの余白（期限の間際に受けて、つないでいる途中の物を消さない） */
const SWEEP_GRACE_SEC = 300;
const SWEEP_LIMIT = 100;
const COUNT_RE = /^[1-9]\d{0,4}$/;

export interface SignedPut {
  ref: string;
  contentType: string;
  size: number;
  exp: number;
  chunk: number;
}
interface Part {
  n: number;
  of: number;
}
export interface PutRequest {
  put: SignedPut;
  /** 分けて送った物の番号。1 回で送る形なら null */
  part: Part | null;
  /** この要求の体のちょうどの大きさ */
  bytes: number;
}
type Query = Record<string, string | undefined>;
export type Placed = "placed" | "waiting" | "refused";

const typeOf = (v: string | null): string => (v ?? "").split(";")[0]!.trim().toLowerCase();
const warn = (what: string, e: unknown): void =>
  console.error(`[storage] ${what}（${e instanceof Error ? e.name : "Error"}）`);

function signatureOf(secret: string, p: SignedPut): string {
  return createHmac("sha256", secret)
    .update(`put\n${p.ref}\n${p.contentType}\n${p.size}\n${p.exp}\n${p.chunk}`)
    .digest("base64url");
}
/** 上げ先の URL */
export function signedPutUrl(secret: string, base: string, p: SignedPut): string {
  const q = new URLSearchParams({
    ref: p.ref,
    ct: p.contentType,
    size: String(p.size),
    exp: String(p.exp),
    chunk: String(p.chunk),
    sig: signatureOf(secret, p),
  });
  return `${base.replace(/\/$/, "")}?${q.toString()}`;
}

/** 部分の番号。付いていなければ null・形や数が大きさと合わなければ "bad" */
function partOf(q: Query, p: SignedPut): Part | null | "bad" {
  if (q["part"] === undefined && q["parts"] === undefined) return null;
  if (!COUNT_RE.test(q["part"] ?? "") || !COUNT_RE.test(q["parts"] ?? "")) return "bad";
  const n = Number(q["part"]);
  const of = Number(q["parts"]);
  return of === Math.ceil(p.size / p.chunk) && n <= of ? { n, of } : "bad";
}
const partSize = (p: SignedPut, n: number): number => Math.min(p.chunk, p.size - (n - 1) * p.chunk);

/** 署名・期限・部分の番号を確かめる（体を読む前に呼べる）。合わなければ null */
export function readSignedPut(secret: string, q: Query, now: number): PutRequest | null {
  const put: SignedPut = {
    ref: q["ref"] ?? "",
    contentType: q["ct"] ?? "",
    size: Number(q["size"]),
    exp: Number(q["exp"]),
    chunk: Number(q["chunk"]),
  };
  if (!put.contentType || !Number.isInteger(put.size) || put.size < 1) return null;
  if (!Number.isInteger(put.chunk) || put.chunk < 1) return null;
  if (!Number.isInteger(put.exp) || put.exp * 1000 < now) return null;
  const want = Buffer.from(signatureOf(secret, put));
  const got = Buffer.from(q["sig"] ?? "");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const part = partOf(q, put);
  if (part === "bad") return null;
  return { put, part, bytes: part ? partSize(put, part.n) : put.size };
}

const partKey = (p: SignedPut, n: number): string => `${PARTS_PREFIX}${p.exp}/${p.ref}/${n}`;
const partKeys = (p: SignedPut, of: number): string[] => Array.from({ length: of }, (_, i) => partKey(p, i + 1));

export async function metaOf(driver: StorageDriver, key: string): Promise<ObjectMeta | null> {
  return driver.head ? driver.head(key) : ((await driver.get(key))?.meta ?? null);
}
/** 部分を消す（消せなくても答えは変えない。残った物は期限の後の後始末が消す） */
async function dropKeys(driver: StorageDriver, keys: readonly string[]): Promise<void> {
  const rs = await Promise.allSettled(keys.map((k) => driver.delete(k)));
  const bad = rs.find((r) => r.status === "rejected");
  if (bad) warn("上げた部分を消せなかった", bad.reason);
}

/** 途中でやめた上げの後始末：期限を過ぎた部分を消す（鍵の頭が期限なので、並びの先頭が古い物）。落ちても上げるのは止めない */
export async function sweepParts(driver: StorageDriver, now: number): Promise<void> {
  if (!driver.list) return;
  try {
    const keys = await driver.list(PARTS_PREFIX, SWEEP_LIMIT);
    const old = keys.filter((k) => {
      const exp = Number(k.slice(PARTS_PREFIX.length).split("/")[0]);
      return Number.isInteger(exp) && (exp + SWEEP_GRACE_SEC) * 1000 < now;
    });
    await dropKeys(driver, old);
  } catch (e) {
    warn("期限を過ぎた部分を片付けられなかった", e);
  }
}

/** もう全部置き終わった後の送り直し：同じ中身なら置き終わり・違う中身なら断る（置いた物を変えない）。まだなら null */
async function resent(driver: StorageDriver, p: SignedPut, n: number, body: Uint8Array): Promise<Placed | null> {
  if ((await metaOf(driver, p.ref))?.size !== p.size) return null;
  const whole = await driver.get(p.ref);
  if (!whole) return null;
  const at = (n - 1) * p.chunk;
  return Buffer.compare(whole.body.subarray(at, at + body.byteLength), body) === 0 ? "placed" : "refused";
}

/** 全部そろっていれば、つないで本来の鍵に置く */
async function join(driver: StorageDriver, p: SignedPut, of: number): Promise<Placed> {
  const keys = partKeys(p, of);
  // 順に送る画面では最後の部分が最後に届く。後ろから見れば、途中の要求は 1 回見るだけで「まだ」と分かる
  for (const key of [...keys].reverse()) if (!(await metaOf(driver, key))) return "waiting";
  const got = await Promise.all(keys.map((k) => driver.get(k)));
  const whole = new Uint8Array(p.size);
  for (const [i, g] of got.entries()) {
    if (!g) return "waiting"; // 同時に届いた別の要求が先につないで、部分を消した
    if (g.body.byteLength !== partSize(p, i + 1)) {
      await dropKeys(driver, keys);
      return "refused";
    }
    whole.set(g.body, i * p.chunk);
  }
  await driver.put(p.ref, whole, { size: p.size, contentType: p.contentType, expiresAt: null });
  await dropKeys(driver, keys);
  return "placed";
}

/** 確かめた要求の体を置く。大きさ・種類が署名と違えば何も置かずに断る。置き場が落ちたら例外のまま返す */
export async function placeSignedPut(
  driver: StorageDriver,
  r: PutRequest,
  body: Uint8Array,
  contentType: string | null,
  now: number,
): Promise<Placed> {
  const { put: p, part } = r;
  if (body.byteLength !== r.bytes || typeOf(contentType) !== typeOf(p.contentType)) return "refused";
  if (!part) {
    await driver.put(p.ref, body, { size: p.size, contentType: p.contentType, expiresAt: null });
    return "placed";
  }
  if (part.n === 1) await sweepParts(driver, now);
  const again = await resent(driver, p, part.n, body);
  if (again) return again;
  await driver.put(partKey(p, part.n), body, {
    size: body.byteLength,
    contentType: p.contentType,
    expiresAt: new Date(p.exp * 1000),
  });
  return join(driver, p, part.of);
}
