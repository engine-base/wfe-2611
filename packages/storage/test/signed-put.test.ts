// K-2063 上げる道：上げ先はいつも Kaname の受け口。大きい物は分けて受け、そろったらつなぐ（行 ID は 11_tickets/K-2063.md の表）。
//   DB と網に触らない（証跡の表と置き場はメモリの偽物）。本物の DB の試験は apps/api/test/features/F12/upload-path.test.ts
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Repository } from "@kaname/db/repository";
import { INLINE_MAX_BYTES, ObjectStore, refOf, type ObjectMeta, type StorageDriver } from "../src/index.js";
import { localDriver } from "../src/local.js";
import { PART_BYTES, PARTS_PREFIX, sweepParts } from "../src/signed-put.js";

const TENANT = "3fa85f64-5717-4562-b3fc-2c963f66afa6";
const OTHER = "3fa85f64-5717-4562-b3fc-2c963f66afa7";
const REF = refOf(TENANT, "0193c5a0-5f3e-7c0a-9d4e-0b1a2c3d4e5f");
const CTX = { tenantId: TENANT, userId: OTHER, role: "member" as const };
const MB = 1024 * 1024;
const TYPE = "application/pdf";
type Query = Record<string, string>;

function memory(): StorageDriver & { objects: Map<string, { body: Uint8Array; meta: ObjectMeta }>; failing: boolean } {
  const objects = new Map<string, { body: Uint8Array; meta: ObjectMeta }>();
  const d = {
    objects,
    failing: false,
    async put(key: string, body: Uint8Array, meta: ObjectMeta) {
      if (d.failing) throw new Error("置き場が落ちた（試験）");
      objects.set(key, { body: new Uint8Array(body), meta });
    },
    get: async (key: string) => objects.get(key) ?? null,
    head: async (key: string) => objects.get(key)?.meta ?? null,
    delete: async (key: string) => objects.delete(key),
    list: async (prefix: string, limit: number) =>
      [...objects.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .slice(0, limit),
  };
  return d;
}
function rig(external = true) {
  const driver = memory();
  const audits: { action: string; payload: unknown }[] = [];
  const repo = {
    audit: async (_c: unknown, action: string, _t: string, _r: unknown, _p: string, payload: unknown) => {
      audits.push({ action, payload });
      return "a";
    },
  } as unknown as Repository;
  const presignRead = vi.fn(async (key: string) => `https://storage.example.test/b/${key}?X-Amz-Signature=t`);
  const store = new ObjectStore(repo, driver, {
    signingSecret: "k2063-unit",
    ...(external ? { externalSigner: { presignGet: async () => null, presignRead } } : {}),
  });
  return { driver, store, audits, presignRead };
}
async function begin(store: ObjectStore, size: number, contentType = TYPE): Promise<{ url: URL; q: Query }> {
  const r = await store.presignPut(CTX, REF, {
    contentType,
    size,
    ttlSec: 600,
    localBase: "https://api.example.test/api/uploads/local",
  });
  if (r.status !== "done") throw new Error(r.reason);
  const url = new URL(r.value.url);
  return { url, q: Object.fromEntries(url.searchParams) };
}
const cut = (body: Uint8Array): Uint8Array[] =>
  Array.from({ length: Math.ceil(body.length / PART_BYTES) }, (_, i) =>
    body.subarray(i * PART_BYTES, (i + 1) * PART_BYTES),
  );
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const partsIn = (d: ReturnType<typeof memory>): string[] => [...d.objects.keys()].filter((k) => k.startsWith("upload"));
const numbered = (q: Query, n: number, of: number): Query => ({ ...q, part: String(n), parts: String(of) });

describe("K-2063 上げ先と受け口", () => {
  it("K2063-ST-001 外の置き場が在っても、返る URL は Kaname の受け口（参照・種類・大きさ・分ける大きさ・期限・署名）。1 回で済む大きさはそのまま置ける", async () => {
    const { store, driver } = rig();
    const { url, q } = await begin(store, 100);
    expect(url.origin + url.pathname).toBe("https://api.example.test/api/uploads/local");
    expect(Object.keys(q).sort()).toEqual(["chunk", "ct", "exp", "ref", "sig", "size"]);
    expect(Number(q["chunk"])).toBe(PART_BYTES);
    expect(PART_BYTES).toBeLessThanOrEqual(4_000_000); // 関数の体 4.5MB・画面の入口の中継 4MB に収まる
    const body = randomBytes(100);
    expect(await store.acceptSignedPut(q, body, TYPE)).toMatchObject({ status: "done", value: { complete: true } });
    expect(sha(driver.objects.get(REF)!.body)).toBe(sha(body));
  });

  it("K2063-ST-002 12MB を分けて、逆の順・同時に送っても、元と 1 バイトも違わず本来の鍵に置かれ、部分は残らない", async () => {
    const body = randomBytes(12 * MB - 7);
    for (const how of ["逆の順", "同時"]) {
      const { store, driver } = rig();
      const { q } = await begin(store, body.length);
      const parts = cut(body);
      expect(parts).toHaveLength(4);
      const send = (i: number) => store.acceptSignedPut(numbered(q, i + 1, 4), parts[i]!, TYPE);
      if (how === "同時") {
        const rs = await Promise.all([0, 1, 2, 3].map(send));
        expect(rs.every((r) => r.status === "done")).toBe(true);
      } else {
        for (const i of [3, 2, 1]) {
          expect(await send(i), how).toMatchObject({ status: "done", value: { complete: false } });
          expect(driver.objects.has(REF)).toBe(false); // そろうまで本来の鍵には何も現れない
        }
        expect(await send(0)).toMatchObject({ status: "done", value: { complete: true } });
      }
      expect(sha(driver.objects.get(REF)!.body), how).toBe(sha(body));
      expect(driver.objects.get(REF)!.meta).toEqual({ size: body.length, contentType: TYPE, expiresAt: null });
      expect(partsIn(driver), how).toEqual([]);
    }
  });

  it("K2063-ST-003 改ざん・期限切れ・部分の数や番号の違い・大きさや種類の違いは denied で、何も残さない。体を読む前の確かめ（signedPutBytes）も同じ", async () => {
    const { store, driver } = rig();
    const body = randomBytes(7 * MB);
    const [first, , last] = cut(body);
    const { q } = await begin(store, body.length);
    const late = (Number(q["exp"]) + 1) * 1000;
    const bad: [string, Query, number?][] = [
      ["参照", { ...q, ref: refOf(OTHER, "0193c5a0-5f3e-7c0a-9d4e-0b1a2c3d4e5f") }],
      ["参照の形", { ...q, ref: "tenants/a/../b" }],
      ["大きさ", { ...q, size: String(body.length + 1) }],
      ["種類", { ...q, ct: "text/html" }],
      ["分ける大きさ", { ...q, chunk: "1" }],
      ["期限", { ...q, exp: String(Number(q["exp"]) + 60) }],
      ["署名", { ...q, sig: "x" }],
      ["期限切れ", q, late],
    ];
    for (const [what, query, now] of bad) {
      expect(store.signedPutBytes(numbered(query, 1, 3), now), what).toBeNull();
      expect((await store.acceptSignedPut(numbered(query, 1, 3), first!, TYPE, now)).status, what).toBe("denied");
    }
    for (const [part, parts] of [
      ["0", "3"],
      ["4", "3"],
      ["1", "2"],
      ["1", "4"],
      ["1.5", "3"],
      ["-1", "3"],
      ["", "3"],
    ])
      expect(store.signedPutBytes({ ...q, part: part!, parts: parts! }), `${part}/${parts}`).toBeNull();
    expect(store.signedPutBytes({ ...q, part: "1" })).toBeNull();
    expect(store.signedPutBytes(numbered(q, 1, 3))).toBe(PART_BYTES);
    expect(store.signedPutBytes(numbered(q, 3, 3))).toBe(last!.length);
    expect(store.signedPutBytes(q)).toBe(body.length);
    expect((await store.acceptSignedPut(numbered(q, 1, 3), last!, TYPE)).status).toBe("denied");
    expect((await store.acceptSignedPut(numbered(q, 1, 3), first!, "text/plain")).status).toBe("denied");
    expect(driver.objects.size).toBe(0);
  });

  it("K2063-ST-004 同じ部分の送り直しは後の中身が残って 1 つに数える。全部置いた後の送り直しは、同じ中身なら done・違う中身なら denied で、置いた物は変わらず部分も残らない", async () => {
    const { store, driver } = rig();
    const body = randomBytes(5 * MB);
    const [a, b] = cut(body);
    const { q } = await begin(store, body.length);
    await store.acceptSignedPut(numbered(q, 1, 2), randomBytes(a!.length), TYPE);
    expect(await store.acceptSignedPut(numbered(q, 1, 2), a!, TYPE)).toMatchObject({ value: { complete: false } });
    expect(await store.acceptSignedPut(numbered(q, 2, 2), b!, TYPE)).toMatchObject({ value: { complete: true } });
    expect(await store.acceptSignedPut(numbered(q, 2, 2), b!, TYPE)).toMatchObject({ value: { complete: true } });
    expect((await store.acceptSignedPut(numbered(q, 2, 2), randomBytes(b!.length), TYPE)).status).toBe("denied");
    expect(sha(driver.objects.get(REF)!.body)).toBe(sha(body));
    expect(partsIn(driver)).toEqual([]);
  });

  it("K2063-ST-005 置いてある部分の大きさが違えば denied で部分を全部消す。置き場が落ちていれば failed", async () => {
    const { store, driver } = rig();
    const body = randomBytes(5 * MB);
    const [a, b] = cut(body);
    const { q } = await begin(store, body.length);
    await store.acceptSignedPut(numbered(q, 1, 2), a!, TYPE);
    const key = partsIn(driver)[0]!;
    driver.objects.set(key, { ...driver.objects.get(key)!, body: a!.subarray(1) });
    expect((await store.acceptSignedPut(numbered(q, 2, 2), b!, TYPE)).status).toBe("denied");
    expect(driver.objects.size).toBe(0);
    driver.failing = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await store.acceptSignedPut(numbered(q, 1, 2), a!, TYPE)).status).toBe("failed");
    spy.mockRestore();
  });

  it("K2063-ST-006 途中でやめた部分は、期限を過ぎた後に次の人が 1 つ目の部分を送った時に消える。期限の内の部分は残る。会社の参照からは部分を読めない", async () => {
    const { store, driver } = rig();
    const body = randomBytes(5 * MB);
    const { q } = await begin(store, body.length);
    const old = `${PARTS_PREFIX}1000000000/${REF}/1`;
    await driver.put(old, new Uint8Array(1), { size: 1, contentType: TYPE });
    await store.acceptSignedPut(numbered(q, 1, 2), cut(body)[0]!, TYPE);
    const left = partsIn(driver);
    expect(left).toHaveLength(1);
    expect(left).not.toContain(old);
    expect(driver.objects.get(left[0]!)!.meta.expiresAt?.getTime()).toBe(Number(q["exp"]) * 1000);
    expect((await store.get(CTX, left[0]!)).status).toBe("denied");
    await sweepParts(driver, (Number(q["exp"]) + 3600) * 1000);
    expect(partsIn(driver)).toEqual([]);
  });

  it("K2063-ST-007 ローカルの置き場でも、分けて置いた物がつながり、部分の並びを読める（置き場が空なら 0 件）", async () => {
    const d = localDriver(await mkdtemp(join(tmpdir(), "k2063-parts-")));
    expect(await d.list!(PARTS_PREFIX, 10)).toEqual([]);
    const store = new ObjectStore({ audit: async () => "a" } as unknown as Repository, d, { signingSecret: "s" });
    const body = randomBytes(5 * MB);
    const { q } = await begin(store, body.length);
    const [a, b] = cut(body);
    await store.acceptSignedPut(numbered(q, 1, 2), a!, TYPE);
    expect(await d.list!(PARTS_PREFIX, 10)).toEqual([`${PARTS_PREFIX}${q["exp"]}/${REF}/1`]);
    await store.acceptSignedPut(numbered(q, 2, 2), b!, TYPE);
    expect(sha((await d.get(REF))!.body)).toBe(sha(body));
    expect(await d.list!(PARTS_PREFIX, 10)).toEqual([]);
  });
});

describe("K-2063 下りの道（open）", () => {
  const place = (d: ReturnType<typeof memory>, size: number, expiresAt: Date | null = null) =>
    d.put(REF, new Uint8Array(size), { size, contentType: TYPE, expiresAt });

  it("K2063-ST-008 答えに載らない大きさだけ、置き場の期限つき URL（PDF の種類と名前・受け取った URL の残りを超えない期限）へ送る。証跡は get と同じ 1 行。載る大きさは体を返す", async () => {
    const { store, driver, audits, presignRead } = rig();
    await place(driver, INLINE_MAX_BYTES);
    const small = await store.open(CTX, REF, { ttlSec: 100 });
    expect(small.status === "done" && "body" in small.value).toBe(true);
    await place(driver, INLINE_MAX_BYTES + 1);
    audits.length = 0;
    const big = await store.open(CTX, REF, { ttlSec: 100, actorFrom: "last_sign" });
    expect(big.status === "done" && "redirect" in big.value && big.value.redirect).toContain("X-Amz-Signature");
    expect(presignRead).toHaveBeenCalledExactlyOnceWith(REF, {
      contentType: TYPE,
      fileName: `${REF.split("/")[2]}.pdf`,
      disposition: `inline; filename="${REF.split("/")[2]}.pdf"; filename*=UTF-8''${REF.split("/")[2]}.pdf`,
      ttlSec: 100,
    });
    expect(audits).toEqual([
      { action: "object.get", payload: { size: INLINE_MAX_BYTES + 1, actor_from: "last_sign" } },
    ]);
  });

  it("K2063-ST-009 他社の文脈・保持期間を過ぎた物・無い物は送らずに断る。外の置き場が無ければ大きくても体を返す", async () => {
    const { store, driver, presignRead } = rig();
    expect((await store.open(CTX, REF, { ttlSec: 100 })).status).toBe("failed");
    await place(driver, INLINE_MAX_BYTES + 1, new Date(Date.now() - 1000));
    expect((await store.open(CTX, REF, { ttlSec: 100 })).status).toBe("failed");
    await place(driver, INLINE_MAX_BYTES + 1);
    expect((await store.open({ ...CTX, tenantId: OTHER }, REF, { ttlSec: 100 })).status).toBe("denied");
    expect(presignRead).not.toHaveBeenCalled();
    const local = rig(false);
    await place(local.driver, INLINE_MAX_BYTES + 1);
    const r = await local.store.open(CTX, REF, { ttlSec: 100 });
    expect(r.status === "done" && "body" in r.value).toBe(true);
  });
});
