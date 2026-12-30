// K-2066 ファイルを受け取る道（lib/download-net.ts）：つなぐ・やり直す・期限の取り直し・止める・大きさの上限と、PDF の枠の守り。
//   行 ID（K2066-UN-…）は 11_tickets/K-2066.md の表。網には出ない
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiBase } from "../lib/api/client";
import { DownloadError, nameOf, pathOf, readFile, type FileSource, type ReadOptions } from "../lib/download-net";
import { contentSecurityPolicy } from "../lib/security-headers";

const WHOLE = Uint8Array.from({ length: 25 }, (_, i) => i);
const CHUNK = 10;
const PATH = "/api/auth-ext/files/tenants%2Fa%2Fb?exp=1&sig=s";
const SRC: FileSource = { url: `https://api.elsewhere.test${PATH}` };
interface Ask {
  url: string;
  from: number;
  init: RequestInit;
}
type Answer = (a: Ask, n: number) => Response | null;

const part = (from: number, o: { body?: Uint8Array; etag?: string; size?: number } = {}): Response => {
  const size = o.size ?? WHOLE.length;
  const to = Math.min(from + CHUNK, size) - 1;
  return new Response((o.body ?? WHOLE.slice(from, to + 1)) as BodyInit, {
    status: 206,
    headers: {
      "content-range": `bytes ${from}-${to}/${size}`,
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="_"; filename*=UTF-8''${encodeURIComponent("見積.pdf")}`,
      etag: o.etag ?? '"a"',
    },
  });
};
const refuse = (status: number, code: string) =>
  new Response(JSON.stringify({ code, message: `訳 ${code}` }), { status });
/** 偽の口。answer が null を返した回は、正しい部分を返す */
function net(answer: Answer = () => null): Ask[] {
  const asks: Ask[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    const from = Number(/^bytes=(\d+)-$/.exec(new Headers(init.headers).get("range") ?? "")?.[1]);
    asks.push({ url, from, init });
    return answer(asks.at(-1)!, asks.length) ?? part(from);
  });
  return asks;
}
/** やり直しの待ちは時計を進めて越える */
async function read(src: FileSource = SRC, o: ReadOptions = {}) {
  const done = readFile(src, o).then(
    (value) => ({ value, error: null }),
    (error: unknown) => ({ value: null, error }),
  );
  await vi.runAllTimersAsync();
  return done;
}
const bytesOf = async (b: Blob): Promise<number[]> => [...new Uint8Array(await b.arrayBuffer())];

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("K-2066 受け取る", () => {
  it("K2066-UN-040 部分を順に頼んでつなぐと元と同じで、種類と名前は口の答えのまま。宛先はいつも Kaname の口で、置き場への移しには付いて行かない", async () => {
    const asks = net();
    const rates: number[] = [];
    const { value } = await read(
      { ...SRC, headers: { authorization: "Bearer t" } },
      { onProgress: (r) => rates.push(r) },
    );
    expect(await bytesOf(value!.blob)).toEqual([...WHOLE]);
    expect([value!.blob.type, value!.name]).toEqual(["application/pdf", "見積.pdf"]);
    expect(asks.map((a) => [a.url, a.from])).toEqual([0, 10, 20].map((from) => [`${apiBase()}${PATH}`, from]));
    for (const a of asks) {
      expect(a.init.redirect).toBe("error");
      expect(new Headers(a.init.headers).get("authorization")).toBe("Bearer t");
    }
    expect(rates).toEqual([10 / 25, 20 / 25]);
  });

  it("K2066-UN-041 小さい物は 1 回で終わり、進みも上限も聞かない。Range を読まない口が全体を返した時も、そのまま受け取る", async () => {
    const limit = vi.fn(async () => 1);
    const onProgress = vi.fn();
    for (const answer of [
      () => part(0, { size: 4 }),
      () => new Response(WHOLE.slice(0, 4) as BodyInit, { headers: { "content-type": "application/pdf" } }),
    ]) {
      const asks = net(answer);
      const { value } = await read(SRC, { limit, onProgress });
      expect(await bytesOf(value!.blob)).toEqual([0, 1, 2, 3]);
      expect(asks).toHaveLength(1);
    }
    expect(limit).not.toHaveBeenCalled();
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("K2066-UN-042 途中で切れた・混み合った・欠けた部分は、その部分だけをやり直す。3 回続けて駄目なら broken。口が断った物（404）はやり直さず、番号と訳を渡す", async () => {
    const lost: Answer = (_a, n) => {
      if (n === 2) throw new TypeError("Failed to fetch");
      if (n === 3) return refuse(503, "X");
      return null;
    };
    const asks = net(lost);
    expect(await bytesOf((await read()).value!.blob)).toEqual([...WHOLE]);
    expect(asks.map((a) => a.from)).toEqual([0, 10, 10, 10, 20]);

    const short = net((a) => (a.from === 10 ? part(10, { body: WHOLE.slice(10, 13) }) : null));
    expect((await read()).error).toMatchObject({ kind: "broken" });
    expect(short.map((a) => a.from)).toEqual([0, 10, 10, 10]);

    const gone = net(() => refuse(404, "FILE_NOT_FOUND"));
    const { error } = await read();
    expect(error).toBeInstanceOf(DownloadError);
    expect(error).toMatchObject({ kind: "refused", status: 404, code: "FILE_NOT_FOUND", message: "訳 FILE_NOT_FOUND" });
    expect(gone).toHaveLength(1);
  });

  it("K2066-UN-043 途中で住所の期限が切れたら、新しい住所を取って続きから受け取る。取れない・取り直しても 403 なら断りのまま（同じ所で 2 度は取り直さない）", async () => {
    const fresh = PATH.replace("sig=s", "sig=new");
    const asks = net((a) => (a.from > 0 && a.url.endsWith("sig=s") ? refuse(403, "SIGNATURE_INVALID") : null));
    const renew = vi.fn(async (): Promise<string | null> => `https://api.elsewhere.test${fresh}`);
    expect(await bytesOf((await read({ ...SRC, renew })).value!.blob)).toEqual([...WHOLE]);
    expect(asks.map((a) => [a.from, a.url.endsWith("sig=new")])).toEqual([
      [0, false],
      [10, false],
      [10, true],
      [20, true],
    ]);
    expect(renew).toHaveBeenCalledTimes(1);

    net(() => refuse(403, "SIGNATURE_INVALID"));
    renew.mockClear();
    expect((await read({ ...SRC, renew })).error).toMatchObject({ kind: "refused", status: 403 });
    expect(renew).toHaveBeenCalledTimes(1);
    renew.mockResolvedValue(null);
    expect((await read({ ...SRC, renew })).error).toMatchObject({ status: 403 });
  });

  it("K2066-UN-044 途中で別の物に替わったら混ぜない。上限を超える物は 1 回目で止め、ちょうどなら受け取る。上限が決まっていなければ止めない", async () => {
    net((a) => (a.from === 10 ? part(10, { etag: '"b"' }) : null));
    expect((await read()).error).toMatchObject({ kind: "broken" });
    net((a) => (a.from === 10 ? part(10, { size: 30 }) : null));
    expect((await read()).error).toMatchObject({ kind: "broken" });

    const asks = net();
    expect((await read(SRC, { limit: async () => 24 })).error).toMatchObject({ kind: "big" });
    expect(asks).toHaveLength(1);
    for (const max of [25, null]) expect((await read(SRC, { limit: async () => max })).error).toBeNull();
  });

  it("K2066-UN-045 止めると、残りを頼まずに終わる。やり直しを待っている間に止めても同じ", async () => {
    const ctl = new AbortController();
    const asks = net();
    const stopped = await read(SRC, { signal: ctl.signal, onProgress: () => ctl.abort() });
    expect(stopped.error).toMatchObject({ name: "AbortError" });
    expect(asks).toHaveLength(1);

    const late = new AbortController();
    const waiting = net(() => refuse(503, "X"));
    setTimeout(() => late.abort(), 10);
    expect((await read(SRC, { signal: late.signal })).error).toMatchObject({ name: "AbortError" });
    expect(waiting).toHaveLength(1);
  });

  it("K2066-UN-046 住所からは道と問い合わせだけを使う。名前は filename* から読み、無い・壊れた時は null", () => {
    expect(pathOf("https://evil.example.test/api/x?a=1#z")).toBe("/api/x?a=1");
    expect(pathOf("/api/x?a=1")).toBe("/api/x?a=1");
    expect(nameOf("attachment; filename=\"a\"; filename*=UTF-8''%E8%A6%8B.pdf")).toBe("見.pdf");
    for (const d of [null, "", 'attachment; filename="a"', "attachment; filename*=UTF-8''%E8%"])
      expect(nameOf(d)).toBeNull();
  });
});

describe("K-2066 PDF の枠の守り", () => {
  const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sources = ["app", "components", "features", "lib"].flatMap((d) =>
    readdirSync(join(WEB, d), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.tsx?$/.test(f.name))
      .map((f) => join(f.parentPath, f.name)),
  );

  it("K2066-UN-047 CSP：枠は Bridge を起こす道と blob: だけ。置き場や口の住所・https: は許さず、つなぐ先・スクリプトには blob: を足していない。枠を描く部品は成果物の 1 か所だけ", () => {
    const csp = contentSecurityPolicy({ nonce: "n", apiBase: "https://api.kaname.example", dev: false });
    const line = (k: string): string[] =>
      csp
        .split("; ")
        .find((x) => x.startsWith(`${k} `))!
        .split(" ")
        .slice(1);
    expect(line("frame-src")).toEqual(["kaname-bridge:", "blob:"]);
    for (const k of ["script-src", "connect-src", "object-src", "default-src"])
      expect(line(k), k).not.toContain("blob:");
    expect(line("script-src")).not.toContain("'unsafe-inline'");
    const framed = sources.filter((f) => /<iframe\b/.test(readFileSync(f, "utf8"))).map((f) => relative(WEB, f));
    expect(framed).toEqual(["components/ai/artifact-file.tsx"]);
  });
});
