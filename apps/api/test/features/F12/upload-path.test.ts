// K-2063 上げる道と下りの道を、外の置き場が在る形（staging・本番と同じ s3Driver と s3Presigner）で確かめる。本物の DB・本物の口と受け口。
//   置き場は試験の偽の S3（fake-s3.ts：期限つき URL の署名を計算し直して確かめる）。行 ID は 11_tickets/K-2063.md の表
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { createRepository } from "@kaname/db/repository";
import { FILES_MOUNT, filesUrl, ObjectStore, refOf, s3Client, s3Driver, s3Presigner } from "@kaname/storage";
import { contentSecurityPolicy } from "../../../../web/lib/security-headers.js";
import { agentRoutes } from "../../../src/auth/agent.js";
import { register } from "../../../src/hooks/inquiry-upload.js";
import type { HookDeps } from "../../../src/hooks/registry.js";
import { uploadRoute } from "../../../src/uploads/route.js";
import { FAKE_S3, startFakeS3, type FakeS3 } from "../../fake-s3.js";
import { API_BASE, startInquiries, type Inquiries, type World } from "./inquiry.harness.js";

const BUCKET = "kaname-test";
const UPLOADS = `${API_BASE}/api/uploads`;
const MB = 1024 * 1024;
const TYPE = "application/pdf";
const types = new Map<string, string>();
let t: Inquiries;
let w: World;
let s3: FakeS3;
let store: ObjectStore;
let receiver: Hono;

/** S3 の命令を、偽の S3 の中身に当てる（偽の S3 の HTTP の口は読むだけなので、書く側はここで受ける） */
const client = {
  async send(cmd: unknown): Promise<unknown> {
    const { constructor: c, input } = cmd as { constructor: { name: string }; input: Record<string, unknown> };
    const key = `${BUCKET}/${String(input["Key"])}`;
    const found = s3.objects.get(key);
    const missing = Object.assign(new Error("無い"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
    switch (c.name) {
      case "PutObjectCommand":
        s3.objects.set(key, { body: Buffer.from(input["Body"] as Uint8Array) });
        types.set(key, String(input["ContentType"]));
        return {};
      case "HeadObjectCommand":
        if (!found) throw missing;
        return { ContentLength: found.body.length, ContentType: types.get(key) };
      case "GetObjectCommand":
        if (!found) throw Object.assign(missing, { name: "NoSuchKey" });
        return {
          Body: { transformToByteArray: async () => new Uint8Array(found.body) },
          ContentLength: found.body.length,
          ContentType: types.get(key),
        };
      case "DeleteObjectCommand":
        s3.objects.delete(key);
        return {};
      case "ListObjectsV2Command": {
        const head = `${BUCKET}/${String(input["Prefix"])}`;
        const keys = [...s3.objects.keys()].filter((k) => k.startsWith(head)).sort();
        return { Contents: keys.map((k) => ({ Key: k.slice(BUCKET.length + 1) })) };
      }
      default:
        throw new Error(`知らない命令 ${c.name}`);
    }
  },
};

beforeAll(async () => {
  s3 = await startFakeS3();
  t = await startInquiries("k2063up", []);
  w = await t.world("上げる道");
  const real = s3Client({ endpoint: s3.endpoint, bucket: BUCKET, ...FAKE_S3 });
  store = new ObjectStore(await createRepository(t.f.pool), s3Driver(client, BUCKET), {
    signingSecret: "k2063-upload-path",
    externalSigner: s3Presigner(real, s3.endpoint, BUCKET),
  });
  const deps = { appPool: t.f.pool, objects: store, config: { baseUrl: API_BASE } } as unknown as HookDeps;
  Object.assign(t.f.hooks, register.make(deps));
  receiver = uploadRoute(deps);
});
afterAll(async () => {
  await t?.close();
  await s3?.close();
});

interface Begun {
  id: string;
  upload_url: string;
  done_url: string;
}
const pdf = (size: number): Buffer => Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(size - 9)]);
const begin = async (size: number): Promise<Begun> => {
  const r = await t.call(w.asker, "POST", "/inquiries/attachments", { name: "大きい.pdf", content_type: TYPE, size });
  expect(r.status).toBe(201);
  return (await t.json(r)).data as Begun;
};
const put = (url: string, body: Uint8Array, type = TYPE): Promise<Response> =>
  Promise.resolve(
    receiver.request(url.slice(UPLOADS.length), {
      method: "PUT",
      headers: { "content-type": type },
      body: new Uint8Array(body),
    }),
  );
/** 画面（putSignedUpload）と同じ分け方 */
const pieces = (url: string, body: Buffer): { url: string; body: Buffer }[] => {
  const chunk = Number(new URL(url).searchParams.get("chunk"));
  const of = Math.ceil(body.length / chunk);
  return Array.from({ length: of }, (_, i) => ({
    url: `${url}&part=${i + 1}&parts=${of}`,
    body: body.subarray(i * chunk, (i + 1) * chunk),
  }));
};
const inBucket = (ref: string): Buffer | undefined => s3.objects.get(`${BUCKET}/${ref}`)?.body;
const partsLeft = (): string[] => [...s3.objects.keys()].filter((k) => k.startsWith(`${BUCKET}/upload-parts/`));
const ctx = () => ({ tenantId: w.tenantId, userId: w.asker.id, role: "member" as const });
const open = (url: string): Promise<Response> => {
  const app = agentRoutes({ appPool: t.f.pool, resolve: async () => null, objects: store, baseUrl: API_BASE });
  const u = new URL(url);
  return Promise.resolve(app.request(`http://localhost${u.pathname.slice(FILES_MOUNT.length)}${u.search}`));
};
/** CSP の connect-src で、画面から fetch できる先か */
const connectable = (url: string, page: string, apiBase: string): boolean => {
  const csp = contentSecurityPolicy({ nonce: "n", apiBase, dev: false });
  const allowed = /connect-src ([^;]*)/
    .exec(csp)![1]!
    .split(" ")
    .map((s) => (s === "'self'" ? page : s));
  return allowed.includes(new URL(url).origin);
};

describe("K-2063 外の置き場が在る形の上げる道", () => {
  it("K2063-ST-013 画面が PUT・POST する先は、CSP の connect-src に必ず入っている（口が別の住所の形・画面と同じ住所の形の両方）。置き場の住所は入っていない", async () => {
    const a = await begin(8 * MB);
    const page = "https://web.k949.test";
    for (const url of [a.upload_url, a.done_url]) {
      expect(url.startsWith(`${UPLOADS}/`)).toBe(true);
      expect(connectable(url, page, API_BASE), url).toBe(true);
      expect(connectable(url, API_BASE, ""), url).toBe(true); // 画面と口が同じ住所（K-262）
    }
    expect(connectable(s3.endpoint, page, API_BASE)).toBe(false);
  });

  it("K2063-ST-014 8MB の添付：1 回の体は 4MB 以下・全部 200・上げ終わり 200 で、置かれた物は元と 1 バイトも違わず、部分は残らない", async () => {
    const body = pdf(8 * MB);
    const a = await begin(body.length);
    const list = pieces(a.upload_url, body);
    expect(list.length).toBeGreaterThan(1);
    for (const p of list) {
      expect(p.body.length).toBeLessThanOrEqual(4_000_000);
      expect((await put(p.url, p.body)).status).toBe(200);
    }
    expect(partsLeft()).toEqual([]);
    expect((await receiver.request(a.done_url.slice(UPLOADS.length), { method: "POST" })).status).toBe(200);
    const ref = (await t.row<{ r: string }>("select storage_ref as r from attachments where id = $1", [a.id]))!.r;
    expect(inBucket(ref)!.equals(body)).toBe(true);
  });

  it("K2063-ST-015 12MB を順を変えて・同じ部分を送り直して置いても、元と 1 バイトも違わない", async () => {
    const body = randomBytes(12 * MB);
    const ref = refOf(w.tenantId, "0193c5a0-5f3e-7c0a-9d4e-0b1a2c3d4e5f");
    const s = await store.presignPut(ctx(), ref, {
      contentType: TYPE,
      size: body.length,
      ttlSec: 600,
      localBase: `${UPLOADS}/local`,
    });
    if (s.status !== "done") throw new Error(s.reason);
    const list = pieces(s.value.url, body);
    for (const i of [2, 0, 2, 3, 1]) expect((await put(list[i]!.url, list[i]!.body)).status).toBe(200);
    expect(inBucket(ref)!.equals(body)).toBe(true);
    expect((await put(list[1]!.url, list[1]!.body)).status).toBe(200);
    expect(partsLeft()).toEqual([]);
  });

  it("K2063-ST-016 部分が欠けたままの上げ終わりは 400 E-INQ-004 で受けない", async () => {
    const body = pdf(8 * MB);
    const a = await begin(body.length);
    for (const p of pieces(a.upload_url, body).slice(1)) expect((await put(p.url, p.body)).status).toBe(200);
    const r = await receiver.request(a.done_url.slice(UPLOADS.length), { method: "POST" });
    expect([r.status, ((await r.json()) as { code: string }).code]).toEqual([400, "E-INQ-004"]);
    const row = await t.row<{ r: string | null }>("select storage_ref as r from attachments where id = $1", [a.id]);
    expect(row!.r).toBeNull();
    for (const k of partsLeft()) s3.objects.delete(k);
  });

  it("K2063-ST-017 署名・番号・大きさ・種類の違いは 403 SIGNATURE_INVALID で何も置かない。署名した大きさを超える体は途中で読むのをやめる", async () => {
    const body = pdf(8 * MB);
    const a = await begin(body.length);
    const [p] = pieces(a.upload_url, body);
    const before = s3.objects.size;
    for (const [url, b, type] of [
      [p!.url.replace(/sig=[^&]+/, "sig=x"), p!.body, TYPE],
      [p!.url.replace("part=1&", "part=9&"), p!.body, TYPE],
      [p!.url, p!.body.subarray(1), TYPE],
      [p!.url, p!.body, "text/html"],
    ] as const) {
      const r = await put(url, b, type);
      expect([r.status, ((await r.json()) as { code: string }).code]).toEqual([403, "SIGNATURE_INVALID"]);
    }
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += 1;
        c.enqueue(new Uint8Array(MB));
      },
    });
    const r = await receiver.request(p!.url.slice(UPLOADS.length), {
      method: "PUT",
      headers: { "content-type": TYPE },
      body: endless,
      duplex: "half",
    } as RequestInit);
    expect(r.status).toBe(403);
    expect(pulled).toBeLessThan(10);
    expect(s3.objects.size).toBe(before);
  });
});

describe("K-2063 外の置き場が在る形の下りの道", () => {
  /** 添付の行と物を置いて、期限つき URL を作る */
  const placed = async (body: Buffer): Promise<{ url: string; ref: string }> => {
    const id = await t.attachment(w.asker, { mime: TYPE, size: body.length });
    const ref = (await t.row<{ r: string }>("select storage_ref as r from attachments where id = $1", [id]))!.r;
    expect((await store.put(ctx(), ref, body, { contentType: TYPE })).status).toBe("done");
    const s = await store.signUrl(ctx(), ref, 600);
    if (s.status !== "done") throw new Error(s.reason);
    return { url: filesUrl(API_BASE, s.value.url), ref };
  };
  const gets = (ref: string) =>
    t.n("select count(*) as n from audit_events where action = 'object.get' and target_id::text = $1", [ref]);

  it("K2063-ST-018 大きい PDF は 302 で置き場の期限つき URL へ送り、送り先で元と同じ物が開く（その場で開く種類と名前・期限 300 秒以下）。証跡は 1 行", async () => {
    const body = pdf(6 * MB);
    const { url, ref } = await placed(body);
    const r = await open(url);
    expect(r.status).toBe(302);
    const to = new URL(r.headers.get("location")!);
    expect(to.origin).toBe(new URL(s3.endpoint).origin);
    expect(to.searchParams.get("response-content-type")).toBe(TYPE);
    // 名前は上げた時の元の名前（K-2066）
    const named = `inline; filename="_____.png"; filename*=UTF-8''${encodeURIComponent("画面の写し.png")}`;
    expect(to.searchParams.get("response-content-disposition")).toBe(named);
    expect(Number(to.searchParams.get("X-Amz-Expires"))).toBeLessThanOrEqual(300);
    const got = await fetch(to);
    expect(got.status, s3.denied.join()).toBe(200);
    expect(Buffer.from(await got.arrayBuffer()).equals(body)).toBe(true);
    expect(await gets(ref)).toBe(1);
  });

  it("K2063-ST-019 小さい物は今までどおり口が 200 で体を返す（画面の絵は CSP で置き場から読めない）。署名が違えば 403・消した資料は 404 で、送り先を出さない", async () => {
    const small = await placed(pdf(1000));
    const r = await open(small.url);
    expect([r.status, r.headers.get("content-type")]).toEqual([200, TYPE]);
    const big = await placed(pdf(6 * MB));
    const bent = await open(big.url.replace(/sig=.+$/, "sig=x"));
    expect([bent.status, bent.headers.get("location")]).toEqual([403, null]);
    await t.f.admin.query("update attachments set deleted_at = now() where storage_ref = $1", [big.ref]);
    const gone = await open(big.url);
    expect([gone.status, gone.headers.get("location")]).toEqual([404, null]);
  });
});
