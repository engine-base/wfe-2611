// K-2066「大きいファイルを分けて受け取る」の試験：期限つき URL の受け口と、成果物を保存する口に Range を付けた時。
//   行 ID（K2066-AP-061…）は 11_tickets/K-2066.md の表と 1 対 1。範囲の決め方だけの試験は packages/storage/test/part.test.ts。
//   本物の DB・本物の受け口。置き場は中身を覚える代わり（読んだ範囲を記録する）。4.4MB を超える物に置き場の住所を出す signer も差す
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRepository } from "@kaname/db/repository";
import { INLINE_MAX_BYTES, ObjectStore, refOf, type ObjectMeta, type StorageDriver } from "@kaname/storage";
import { agentRoutes } from "../../../src/auth/agent.js";
import { corsOf } from "../../../src/cors.js";
import { API_BASE } from "../F12/inquiry.harness.js";
import type { Person } from "../fixture.js";
import { startAttachmentKit, type Kit, type World } from "./attachments.kit.js";

const PDF = Buffer.from("%PDF-1.7\n");
const MB = 1024 * 1024;
const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
const filled = (head: Buffer, size: number): Buffer => Buffer.concat([head, randomBytes(size - head.length)]);
let k: Kit;
let w: World;
let store: ObjectStore;
/** 置き場で読んだ範囲。全部を読んだら "whole" */
let reads: string[] = [];

beforeAll(async () => {
  k = await startAttachmentKit("k2066p");
  w = await k.world("分けて読む");
  const objects = new Map<string, { body: Uint8Array; meta: ObjectMeta }>();
  const driver: StorageDriver = {
    put: async (key, body, meta) => void objects.set(key, { body, meta }),
    get: async (key) => {
      reads.push("whole");
      return objects.get(key) ?? null;
    },
    part: async (key, from, to) => {
      reads.push(`${from}-${to}`);
      return objects.get(key)?.body.subarray(from, to + 1) ?? null;
    },
    head: async (key) => objects.get(key)?.meta ?? null,
    delete: async (key) => objects.delete(key),
  };
  store = new ObjectStore(await createRepository(k.t.f.pool), driver, {
    signingSecret: "k2066-part",
    externalSigner: { presignGet: async () => null, presignRead: async (key) => `https://storage.example.test/${key}` },
  });
}, 120_000);
afterAll(async () => {
  await k?.t.close();
});

const ctxOf = (p: Person) => ({ tenantId: p.tenantId, userId: p.id, role: "member" as const });
const app = (who: Person | null = null) =>
  agentRoutes({
    appPool: k.t.f.pool,
    resolve: async () => (who ? { ctx: ctxOf(who) } : null),
    objects: store,
    baseUrl: API_BASE,
  });
async function place(body: Buffer, type: string): Promise<string> {
  const ref = refOf(w.tenantId, randomUUID());
  expect((await store.put(ctxOf(w.writer), ref, body, { contentType: type, retentionDays: null })).status).toBe("done");
  return ref;
}
/** チケットに付いた物として置き、期限つき URL の道を返す */
async function attached(body: Buffer, name: string, type: string): Promise<{ ref: string; path: string }> {
  const ref = await place(body, type);
  await k.q(
    `insert into attachments (tenant_id, scope_id, owner_type, owner_id, storage_ref, mime, size, name, uploaded_by, scanned_at)
     values ($1, $2, 'ticket', gen_random_uuid(), $3, $4, $5, $6, $7, now())`,
    [w.tenantId, w.dev, ref, type, body.length, name, w.writer.id],
  );
  const s = await store.signUrl(ctxOf(w.writer), ref, 600);
  if (s.status !== "done") throw new Error(s.reason);
  return { ref, path: s.value.url };
}
async function artifact(body: Buffer, title: string): Promise<string> {
  const ref = await place(body, "application/pdf");
  const id = randomUUID();
  await k.q(
    `insert into artifacts (id, tenant_id, scope_id, format_id, storage_ref, title, owner_member_id, current_version)
     values ($1, $2, $3, 'pdf', $4, $5, $6, 1)`,
    [id, w.tenantId, w.dev, ref, title, w.writer.id],
  );
  await k.q(
    `insert into artifact_versions (tenant_id, scope_id, artifact_id, version, storage_ref, size_bytes, owner_member_id)
     values ($1, $2, $3, 1, $4, $5, $6)`,
    [w.tenantId, w.dev, id, ref, body.length, w.writer.id],
  );
  return `/agent/artifacts/${id}/download`;
}
const ask = (path: string, range?: string, who: Person | null = null): Promise<Response> =>
  Promise.resolve(app(who).request(`http://localhost${path}`, range ? { headers: { range } } : {}));
/** 画面と同じに「ここから先」を続けて頼み、つなぐ */
async function readAll(path: string, who: Person | null = null): Promise<{ body: Buffer; answers: Response[] }> {
  let body = Buffer.alloc(0);
  const answers: Response[] = [];
  for (;;) {
    const r = await ask(path, `bytes=${body.length}-`, who);
    expect(r.status).toBe(206);
    expect(r.headers.get("location")).toBeNull();
    const part = Buffer.from(await r.arrayBuffer());
    expect(part.length).toBeLessThanOrEqual(3 * MB);
    expect(r.headers.get("content-length")).toBe(String(part.length));
    const [, from, to, size] = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get("content-range") ?? "")!.map(Number);
    expect([from, to]).toEqual([body.length, body.length + part.length - 1]);
    body = Buffer.concat([body, part]);
    answers.push(r);
    if (body.length >= size!) return { body, answers };
  }
}
const headsOf = (r: Response) =>
  ["content-type", "content-disposition", "x-content-type-options", "content-security-policy"].map((h) =>
    r.headers.get(h),
  );

describe("K-2066 部分読み", () => {
  it("K2066-AP-061 大きい物を続けて頼むと、置き場へ送られずに 3MB までずつ 206 で届き、つなぐと元と同じ。名前・種類・守りの頭は小さい物の全体の答えと同じで、印はどの部分も同じ。置き場からも要る所だけを読み、証跡にどこを読んだかが残る", async () => {
    const whole = filled(PDF, 7 * MB + 5);
    const { ref, path } = await attached(whole, "設計書（清書）.pdf", "application/pdf");
    expect((await ask(path)).status, "Range の無い頼みは、今までどおり置き場へ").toBe(302);
    reads = [];
    const { body, answers } = await readAll(path);
    expect(sha(body)).toBe(sha(whole));
    expect(answers).toHaveLength(3);
    expect(reads).not.toContain("whole");
    expect(new Set(answers.map((r) => r.headers.get("etag"))).size).toBe(1);
    const small = await attached(filled(PDF, 2000), "設計書（清書）.pdf", "application/pdf");
    const plain = await ask(small.path);
    expect([plain.status, plain.headers.get("accept-ranges")]).toEqual([200, null]);
    for (const r of answers) expect(headsOf(r)).toEqual(headsOf(plain));
    const rows = await k.q<{ payload: Record<string, unknown> }>(
      "select payload from audit_events where action = 'object.get' and target_id = $1 and payload ? 'from' order by (payload->>'from')::int",
      [ref],
    );
    expect(rows.map((r) => [r.payload["from"], r.payload["to"]])).toEqual([
      [0, 3 * MB - 1],
      [3 * MB, 6 * MB - 1],
      [6 * MB, 7 * MB + 4],
    ]);
  });

  it("K2066-AP-062 境：1 回で収まる物は 1 回の 206 で終わる。3MB ちょうどは 1 回・＋1 は 2 回。始まりが物の外は 416 で全体の大きさだけを返す。読まない形の Range は無い時と同じ答え", async () => {
    for (const [size, times] of [
      [100, 1],
      [3 * MB, 1],
      [3 * MB + 1, 2],
    ] as const) {
      const whole = filled(PDF, size);
      const got = await readAll((await attached(whole, "a.pdf", "application/pdf")).path);
      expect([got.answers.length, sha(got.body)], `${size}`).toEqual([times, sha(whole)]);
    }
    const size = INLINE_MAX_BYTES + 1;
    const { path } = await attached(filled(PDF, size), "b.pdf", "application/pdf");
    const out = await ask(path, `bytes=${size}-`);
    expect([out.status, out.headers.get("content-range"), await out.text()]).toEqual([416, `bytes */${size}`, ""]);
    for (const range of ["bytes=-10", "bytes=0-1,5-6", "bytes=9-1"]) expect((await ask(path, range)).status).toBe(302);
  });

  it("K2066-AP-063 署名と期限は部分ごとに確かめる：署名違い・途中で期限が切れた・消した物は、途中の部分でも 403・403・404 で中身を出さない", async () => {
    const { ref, path } = await attached(filled(PDF, 5 * MB), "c.pdf", "application/pdf");
    expect((await ask(path, "bytes=0-")).status).toBe(206);
    const next = `bytes=${3 * MB}-`;
    const code = async (r: Response) => [r.status, ((await r.json()) as { code: string }).code];
    expect(await code(await ask(path.replace(/sig=.+$/, "sig=x"), next))).toEqual([403, "SIGNATURE_INVALID"]);
    const spy = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 601_000);
    try {
      expect(await code(await ask(path, next))).toEqual([403, "SIGNATURE_INVALID"]);
    } finally {
      spy.mockRestore();
    }
    await k.q("update attachments set deleted_at = now() where storage_ref = $1", [ref]);
    expect(await code(await ask(path, next))).toEqual([404, "FILE_NOT_FOUND"]);
  });

  it("K2066-AP-064 PNG や PDF と名乗る html は、どの部分から読んでも application/octet-stream・保存・nosniff・sandbox", async () => {
    const html = filled(Buffer.from("<!doctype html><script>1</script>"), 5 * MB);
    for (const type of ["image/png", "application/pdf", "text/html"]) {
      const { path } = await attached(html, "にせ物", type);
      for (const range of ["bytes=0-", "bytes=0-1", `bytes=${3 * MB}-`]) {
        const r = await ask(path, range);
        expect(r.status).toBe(206);
        const [kind, how, sniff, csp] = headsOf(r);
        expect([kind, how?.split(";")[0], sniff], `${type} ${range}`).toEqual([
          "application/octet-stream",
          "attachment",
          "nosniff",
        ]);
        expect(csp).toMatch(/sandbox$/);
      }
    }
  });

  it("K2066-AP-065 成果物を保存する口：大きい物も分けて届き、題名と版の名前で保存になる。どの部分でも、ログインなしは 401・ほかの人は 404", async () => {
    const whole = filled(PDF, 5 * MB);
    const path = await artifact(whole, "年間の報告");
    const { body, answers } = await readAll(path, w.writer);
    expect(sha(body)).toBe(sha(whole));
    const how = answers[1]!.headers.get("content-disposition") ?? "";
    expect(how).toMatch(/^attachment;/);
    expect(decodeURIComponent(/filename\*=UTF-8''(.+)$/.exec(how)![1]!)).toBe("年間の報告_v1.pdf");
    for (const range of ["bytes=0-", `bytes=${3 * MB}-`]) {
      expect((await ask(path, range, null)).status).toBe(401);
      expect((await ask(path, range, w.mate)).status).toBe(404);
    }
  });

  it("K2066-AP-066 画面と口の住所が別でも使える：許可の問い合わせで range を許し、画面が読む頭（場所・印・名前）を出す", async () => {
    const web = "https://web.example.test";
    const at = new Hono();
    at.use("*", corsOf(web));
    at.get("/f", (c) => c.text("x"));
    const pre = await at.request("http://localhost/f", {
      method: "OPTIONS",
      headers: { origin: web, "access-control-request-method": "GET", "access-control-request-headers": "range" },
    });
    expect((pre.headers.get("access-control-allow-headers") ?? "").toLowerCase().split(",")).toContain("range");
    const r = await at.request("http://localhost/f", { headers: { origin: web } });
    const open = (r.headers.get("access-control-expose-headers") ?? "").toLowerCase();
    for (const h of ["content-range", "etag", "content-disposition"]) expect(open).toContain(h);
  });
});
