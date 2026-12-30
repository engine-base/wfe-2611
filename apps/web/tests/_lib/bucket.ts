// 台の置き場（K-2065）：口が 4.4MB を超える物に返す期限つきの住所（302）の先に立てる、GET だけの小さな S3。
//   台の口は上げた物を手元のフォルダ（KANAME_DEV_STORAGE_DIR）に置き、住所だけを STORAGE_ENDPOINT（127.0.0.1:9000）で署名する。その住所に居る相手がこれ。
//   署名と期限は、口の試験の偽の S3 と同じ計算（apps/api/test/fake-s3.ts の verifySigned・AWS の部品を使わない）で確かめる。
//   署名が無い・違う・期限切れは 403。通った時だけ、フォルダの物を署名した種類と名前で返す。
//   住所と鍵は ci.yml の口に渡している試験の値と同じ（本物の鍵ではない）
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve, sep } from "node:path";
import { expect } from "@playwright/test";
import { verifySigned } from "../../../api/test/fake-s3";

const HOST = "127.0.0.1";
const PORT = 9000;
const BUCKET = "kaname-ci";
const KEYS = { accessKeyId: "ci", secretAccessKey: "ci", region: "ap-northeast-1" };

/** 口が物を置くフォルダ。ci.yml は口にだけ渡しているので、試験の側では同じ道を組む */
function folder(): string {
  const dir = process.env["KANAME_DEV_STORAGE_DIR"];
  if (dir) return resolve(dir);
  const temp = process.env["RUNNER_TEMP"];
  if (temp) return join(temp, "kaname-storage");
  throw new Error("口の置き場のフォルダが分からない（KANAME_DEV_STORAGE_DIR か RUNNER_TEMP が要る）");
}

export interface Bucket {
  /** 口の住所 url が置き場への 302 を返し、その先は本物の署名でだけ読める（署名違い・署名なし・期限切れは 403） */
  expectSignedOnly: (url: string) => Promise<void>;
  close: () => Promise<void>;
}

export async function openBucket(): Promise<Bucket> {
  const root = folder();
  let now = (): number => Date.now();
  const server = createServer((req, res) => {
    const u = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
    const deny = (status: number, why: string): void => void res.writeHead(status).end(why);
    if (req.method !== "GET") return deny(405, "GET だけ");
    const why = verifySigned("GET", req.headers.host ?? "", u.pathname, u.searchParams, now(), KEYS);
    if (why) return deny(403, why);
    const [bucket, ...key] = u.pathname.slice(1).split("/").map(decodeURIComponent);
    const at = resolve(root, key.join("/"));
    if (bucket !== BUCKET || !at.startsWith(root + sep)) return deny(403, "置き場の外");
    const as = u.searchParams.get("response-content-disposition");
    readFile(at).then(
      (body) =>
        res
          .writeHead(200, {
            "content-type": u.searchParams.get("response-content-type") ?? "application/octet-stream",
            "content-length": body.length,
            ...(as ? { "content-disposition": as } : {}),
          })
          .end(body),
      (e: unknown) => deny((e as { code?: string }).code === "ENOENT" ? 404 : 500, String(e)),
    );
  });
  await new Promise<void>((ok, ng) => {
    server.once("error", ng);
    server.listen(PORT, HOST, ok);
  });
  return {
    expectSignedOnly: async (url) => {
      const first = await fetch(url, { redirect: "manual" });
      expect(first.status, "大きい物は置き場の住所へ送る").toBe(302);
      const signed = first.headers.get("location") ?? "";
      expect(new URL(signed).host, "送り先は台の置き場").toBe(`${HOST}:${PORT}`);
      const statusOf = async (at: string): Promise<number> => {
        const r = await fetch(at);
        await r.arrayBuffer();
        return r.status;
      };
      expect(await statusOf(signed), "署名のとおりなら読める").toBe(200);
      const wrong = new URL(signed);
      wrong.searchParams.set("X-Amz-Signature", "0".repeat(64));
      expect(await statusOf(wrong.href), "署名が違えば断る").toBe(403);
      expect(await statusOf(`${wrong.origin}${wrong.pathname}`), "署名が無ければ断る").toBe(403);
      const ttl = Number(wrong.searchParams.get("X-Amz-Expires"));
      now = () => Date.now() + (ttl + 60) * 1000;
      try {
        expect(await statusOf(signed), "期限を過ぎたら断る").toBe(403);
      } finally {
        now = () => Date.now();
      }
    },
    close: () =>
      new Promise<void>((ok, ng) => {
        server.close((e) => (e ? ng(e) : ok()));
        server.closeAllConnections();
      }),
  };
}
