// K-2063 putSignedUpload の分け方（行 ID は 11_tickets/K-2063.md の表）。網には出ない
import { afterEach, describe, expect, it, vi } from "vitest";
import { putSignedUpload } from "../lib/upload-net";

const URL_10 = "https://api.example.test/api/uploads/local?ref=r&chunk=10&sig=s";
const file = (size: number): File =>
  new File([Uint8Array.from({ length: size }, (_, i) => i)], "a.pdf", { type: "application/pdf" });

interface Sent {
  url: string;
  type: string | null;
  bytes: number[];
}
/** 送った物を覚える偽の網。n 回目（1 から）の番号を status で決める */
function net(status: (n: number) => number = () => 200, after?: (n: number) => void): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    const bytes = [...new Uint8Array(await (init.body as Blob).arrayBuffer())];
    sent.push({ url, type: new Headers(init.headers).get("content-type"), bytes });
    after?.(sent.length);
    return new Response(null, { status: status(sent.length) });
  });
  return sent;
}
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("K-2063 上げる体の分け方", () => {
  it("K2063-ST-010 分ける大きさちょうどまで・chunk の無い URL は 1 回で、URL を変えずに送る", async () => {
    const sent = net();
    expect((await putSignedUpload({ upload_url: URL_10 }, file(10))).ok).toBe(true);
    const plain = "https://api.example.test/api/uploads/local?k=1";
    await putSignedUpload({ upload_url: plain }, file(25));
    expect(sent.map((s) => [s.url, s.bytes.length, s.type])).toEqual([
      [URL_10, 10, "application/pdf"],
      [plain, 25, "application/pdf"],
    ]);
  });

  it("K2063-ST-011 大きい物は番号順に分け、つなぐと元と同じ。宛先は同じ受け口で part と parts だけが足され、種類は毎回付く", async () => {
    const sent = net();
    expect((await putSignedUpload({ upload_url: URL_10 }, file(25))).status).toBe(200);
    expect(sent.map((s) => s.url)).toEqual([1, 2, 3].map((n) => `${URL_10}&part=${n}&parts=3`));
    expect(sent.map((s) => s.bytes.length)).toEqual([10, 10, 5]);
    expect(sent.flatMap((s) => s.bytes)).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(new Set(sent.map((s) => s.type))).toEqual(new Set(["application/pdf"]));
  });

  it("K2063-ST-012 途中で断られたらその答えを返して残りを送らない。signal で止めたら残りを送らず例外になる", async () => {
    const refused = net((n) => (n === 2 ? 403 : 200));
    expect((await putSignedUpload({ upload_url: URL_10 }, file(35))).status).toBe(403);
    expect(refused).toHaveLength(2);
    const stop = new AbortController();
    const stopped = net(
      () => 200,
      (n) => n === 1 && stop.abort(),
    );
    await expect(putSignedUpload({ upload_url: URL_10 }, file(35), stop.signal)).rejects.toThrow();
    expect(stopped).toHaveLength(1);
  });
});
