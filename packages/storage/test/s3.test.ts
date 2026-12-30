import { describe, expect, it } from "vitest";
import { ensureBucket, s3Driver } from "../src/s3.js";

/** S3 の口を偽物にする（本物は staging の起動時確認で当てる・G-11） */
function fakeS3(hasBucket: boolean) {
  const objects = new Map<string, { body: Uint8Array; ct: string; meta: Record<string, string> }>();
  const calls: string[] = [];
  const client = {
    async send(cmd: unknown) {
      const c = cmd as { constructor: { name: string }; input: Record<string, unknown> };
      calls.push(c.constructor.name);
      const key = String(c.input["Key"] ?? "");
      switch (c.constructor.name) {
        case "HeadBucketCommand":
          if (!hasBucket) throw Object.assign(new Error("NotFound"), { name: "NotFound" });
          return {};
        case "CreateBucketCommand":
          hasBucket = true;
          return {};
        case "PutObjectCommand":
          objects.set(key, {
            body: c.input["Body"] as Uint8Array,
            ct: String(c.input["ContentType"]),
            meta: (c.input["Metadata"] as Record<string, string>) ?? {},
          });
          return {};
        case "GetObjectCommand": {
          const o = objects.get(key);
          if (!o) throw Object.assign(new Error("NoSuchKey"), { name: "NoSuchKey" });
          return {
            Body: { transformToByteArray: async () => o.body },
            ContentType: o.ct,
            ContentLength: o.body.byteLength,
            Metadata: o.meta,
          };
        }
        case "HeadObjectCommand": {
          const o = objects.get(key);
          if (!o) throw Object.assign(new Error("Unknown"), { name: "Unknown", $metadata: { httpStatusCode: 404 } });
          return { ContentType: o.ct, ContentLength: o.body.byteLength, Metadata: o.meta };
        }
        case "ListObjectsV2Command":
          return {
            Contents: [...objects.keys()]
              .filter((k) => k.startsWith(String(c.input["Prefix"])))
              .slice(0, Number(c.input["MaxKeys"]))
              .map((Key) => ({ Key })),
          };
        case "DeleteObjectCommand":
          objects.delete(key);
          return {};
        default:
          throw new Error(`unexpected ${c.constructor.name}`);
      }
    },
  };
  return { client, calls, objects };
}

describe("S3 互換ドライバ（関門 C4 の中）", () => {
  it("put → get → delete が同じ鍵で往復し、保持期限は metadata に乗る", async () => {
    const f = fakeS3(true);
    const d = s3Driver(f.client, "b");
    const exp = new Date("2030-01-01T00:00:00.000Z");
    await d.put("tenants/t/k", new Uint8Array([1, 2, 3]), { size: 3, contentType: "text/plain", expiresAt: exp });
    const got = await d.get("tenants/t/k");
    expect(got?.body).toEqual(new Uint8Array([1, 2, 3]));
    expect(got?.meta.contentType).toBe("text/plain");
    expect(got?.meta.expiresAt?.toISOString()).toBe(exp.toISOString());
    expect(await d.delete("tenants/t/k")).toBe(true);
    expect(await d.get("tenants/t/k")).toBeNull();
  });
  it("K2063-ST-020 head は中身を読まずに大きさ・種類・保持期限を返し、無ければ null。list は頭の合う鍵だけを数まで返す", async () => {
    const f = fakeS3(true);
    const d = s3Driver(f.client, "b");
    const exp = new Date("2030-01-01T00:00:00.000Z");
    for (const k of ["p/1", "p/2", "q/1"])
      await d.put(k, new Uint8Array(3), { size: 3, contentType: "text/plain", expiresAt: exp });
    expect(await d.head!("p/1")).toEqual({ size: 3, contentType: "text/plain", expiresAt: exp });
    expect(await d.head!("p/9")).toBeNull();
    expect(f.calls).not.toContain("GetObjectCommand");
    expect(await d.list!("p/", 10)).toEqual(["p/1", "p/2"]);
    expect(await d.list!("p/", 1)).toEqual(["p/1"]);
  });
  it("バケットの存在確認：無ければ false（黙って 502 にしない）・ensureBucket は冪等", async () => {
    const f = fakeS3(false);
    expect(await s3Driver(f.client, "b").exists()).toBe(false);
    expect(await ensureBucket(f.client, "b")).toBe("created");
    expect(await ensureBucket(f.client, "b")).toBe("exists");
    expect(await s3Driver(f.client, "b").exists()).toBe(true);
  });
});
