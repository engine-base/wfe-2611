// K-2066 置き場の物の返し方（名前・種類・その場で開くか保存か・守りの頭）。行 ID（K2066-ST-…）は 11_tickets/K-2066.md の表と 1 対 1。
//   DB と網に触らない。本物の DB と置き場の期限つき URL まで通す試験は apps/api/test/features/F4/attachments-open.test.ts
import { describe, expect, it } from "vitest";
import { dispositionOf, fileNameOf, s3Client, s3Presigner, servedAs } from "../src/index.js";

const bytes = (...head: number[]) => new Uint8Array([...head, ...new Array<number>(32).fill(0)]);
const text = (s: string) => new TextEncoder().encode(s);
const REAL: [string, Uint8Array, string][] = [
  ["image/png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "png"],
  ["image/jpeg", bytes(0xff, 0xd8, 0xff, 0xe0), "jpg"],
  ["image/gif", bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61), "gif"],
  ["image/webp", bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50), "webp"],
  ["application/pdf", text("%PDF-1.7\n%%EOF"), "pdf"],
];
const HTML = text("<!doctype html><script>alert(1)</script>");
const serve = (contentType: string, body?: Uint8Array, name: string | null = "資料") =>
  servedAs({ contentType, name, fallback: "id-1", ...(body ? { body } : {}) });

describe("K-2066 置き場の物の返し方", () => {
  it("K2066-ST-001 その場で開くのは、中身の頭も合う png・jpeg・gif・webp・PDF だけ。どれも nosniff で、絵には sandbox を付け、PDF には付けない（付けるとブラウザの PDF の表示が開かない）", () => {
    for (const [type, body] of REAL) {
      const s = serve(type, body);
      expect([s.contentType, s.disposition.split(";")[0]], type).toEqual([type, "inline"]);
      expect(s.headers["content-type"]).toBe(type);
      expect(s.headers["content-disposition"]).toBe(s.disposition);
      expect(s.headers["x-content-type-options"]).toBe("nosniff");
      const csp = s.headers["content-security-policy"];
      if (type === "application/pdf") expect(csp).toBeUndefined();
      else expect(csp).toMatch(/default-src 'none'.*; sandbox$/);
      // 大文字・飾りの付いた言い分でも同じ
      expect(serve(`${type.toUpperCase()}; charset=x`, body).contentType).toBe(type);
    }
    // PDF の印は、頭の 1024 バイトの内なら先頭でなくてもよい
    expect(serve("application/pdf", text(`${" ".repeat(1000)}%PDF-1.4`)).disposition).toMatch(/^inline/);
    expect(serve("application/pdf", text(`${" ".repeat(1024)}%PDF-1.4`)).disposition).toMatch(/^attachment/);
  });

  it("K2066-ST-002 ほかの種類（html・xhtml・xml・js・css・字・空・でたらめ）は必ず保存で、種類は application/octet-stream・nosniff・sandbox。絵や PDF と名乗る html も保存になる", () => {
    const others = ["text/html", "text/html; charset=utf-8", "application/xhtml+xml", "text/xml", "application/xml"];
    others.push("text/javascript", "application/javascript", "text/css", "text/plain", "image/bmp", "", "x", "video/");
    const cases: [string, Uint8Array | undefined][] = others.flatMap<[string, Uint8Array | undefined]>((t) => [
      [t, HTML],
      [t, undefined],
    ]);
    for (const [type] of REAL) cases.push([type, HTML], [type, new Uint8Array(0)]);
    for (const [type, body] of cases) {
      const s = serve(type, body);
      expect([s.contentType, s.disposition.split(";")[0]], type).toEqual(["application/octet-stream", "attachment"]);
      expect(s.headers["x-content-type-options"]).toBe("nosniff");
      expect(s.headers["content-security-policy"]).toMatch(/default-src 'none'.*; sandbox$/);
    }
  });

  it("K2066-ST-003 svg・音・動画は種類を残す（画面の img・video・audio が読める）が、直に開くと保存で sandbox。download を付ければ、開ける種類も保存になる", () => {
    for (const type of ["image/svg+xml", "video/mp4", "audio/mpeg"]) {
      const s = serve(type, HTML);
      expect([s.contentType, s.disposition.split(";")[0]]).toEqual([type, "attachment"]);
      expect(s.headers["content-security-policy"]).toMatch(/sandbox$/);
    }
    for (const [contentType, body] of REAL) {
      const s = servedAs({ contentType, body, name: "a", fallback: "x", download: true });
      expect([s.contentType, s.disposition.split(";")[0]]).toEqual([contentType, "attachment"]);
    }
  });

  it("K2066-ST-004 名前：日本語は filename* に元のまま入り、頭は英数字だけの 1 行になる。引用符・改行・道の区切り・字の向きを変える字は入り込まない。濁点の分かれた字はまとめる", () => {
    const nameIn = (d: string) => decodeURIComponent(/filename\*=UTF-8''([^;]+)$/.exec(d)![1]!);
    const jp = "見積書（最終）'26 100% *.pdf";
    const d = serve("application/pdf", REAL[4]![1], jp).disposition;
    expect(nameIn(d)).toBe("見積書（最終）'26 100% _.pdf");
    expect(d).toMatch(/^[\x20-\x7e]+$/);
    expect(/filename\*=UTF-8''(.+)$/.exec(d)![1]).not.toMatch(/['()*]/);
    const evil = 'a"; filename="b.html\r\nset-cookie: x=1\\../c‮gnp.exe';
    const e = serve("text/html", HTML, evil).disposition;
    expect(e).toMatch(/^attachment; filename="[^"\\]*"; filename\*=UTF-8''[^;"\s]+$/);
    expect(nameIn(e)).not.toMatch(/[\r\n"\\/‮]/);
    expect(fileNameOf("が.txt", "x")).toBe("が.txt");
    expect(fileNameOf("絵\ud800.png", "x")).toBe("絵.png");
    expect(dispositionOf("inline", "a.pdf")).toBe(`inline; filename="a.pdf"; filename*=UTF-8''a.pdf`);
  });

  it("K2066-ST-005 名前が無い・空・点だけ・置けない字だけなら、参照の id に種類の拡張子を付ける（保存だけの物は id のまま）", () => {
    for (const [type, body, ext] of REAL)
      for (const name of [null, "", "  ", "..", "/"])
        expect(serve(type, body, name).disposition).toContain(`filename="id-1.${ext}"`);
    expect(serve("text/html", HTML, null).disposition).toContain('filename="id-1"');
  });

  it("K2066-ST-006 置き場の期限つき URL：渡した種類と名前が署名の中に入る。名前の形を渡さない前からの呼び方は、その場で開く形のまま", async () => {
    const conf = { endpoint: "http://127.0.0.1:9", region: "ap-northeast-1", bucket: "b" };
    const client = s3Client({ ...conf, accessKeyId: "test-only", secretAccessKey: "test-only" });
    const read = s3Presigner(client, conf.endpoint, "b").presignRead!;
    const { contentType, disposition } = serve("text/html", undefined, "議事録.html");
    const at = new URL(await read("k", { contentType, disposition, fileName: "id-1", ttlSec: 60 }));
    expect(at.searchParams.get("response-content-type")).toBe("application/octet-stream");
    expect(at.searchParams.get("response-content-disposition")).toBe(disposition);
    const old = new URL(await read("k", { contentType: "application/pdf", fileName: "id-1.pdf", ttlSec: 60 }));
    expect(old.searchParams.get("response-content-disposition")).toBe('inline; filename="id-1.pdf"');
  });
});
