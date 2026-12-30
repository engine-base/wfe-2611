// K-2066 部分読み（Range）：1 回の範囲の決め方と、S3 への頼み方。行 ID（K2066-ST-…）は 11_tickets/K-2066.md の表と 1 対 1。
//   DB と網に触らない。本物の DB と受け口まで通す試験は apps/api/test/features/F4/attachments-part.test.ts
import { describe, expect, it } from "vitest";
import { markOf, partHeaders, partOf } from "../src/part.js";
import { s3Driver } from "../src/s3.js";
import { PART_BYTES } from "../src/signed-put.js";

const SIZE = PART_BYTES * 2 + 10;

describe("K-2066 部分読みの範囲", () => {
  it("K2066-ST-007 「ここから先」を続けて頼むと、1 回 PART_BYTES までで、重ならず欠けずに終わりまで進む。ちょうどの大きさは 1 回で終わる", () => {
    const seen: [number, number][] = [];
    for (let from = 0; from < SIZE;) {
      const p = partOf(`bytes=${from}-`, SIZE);
      if (!p || p === "outside") throw new Error(`${from} から読めない`);
      seen.push([p.from, p.to]);
      from = p.to + 1;
    }
    expect(seen).toEqual([
      [0, PART_BYTES - 1],
      [PART_BYTES, PART_BYTES * 2 - 1],
      [PART_BYTES * 2, SIZE - 1],
    ]);
    expect(partOf("bytes=0-", PART_BYTES)).toEqual({ from: 0, to: PART_BYTES - 1 });
    expect(partOf("bytes=0-1", SIZE)).toEqual({ from: 0, to: 1 });
    expect(partOf("bytes=5-999", 10), "終わりが物を超えたら、物の終わりまで").toEqual({ from: 5, to: 9 });
    expect(partOf(`bytes=0-${SIZE}`, SIZE), "広く頼まれても 1 回の大きさまで").toEqual({ from: 0, to: PART_BYTES - 1 });
  });

  it("K2066-ST-008 始まりが物の外なら outside。頼みが無い・読まない形（後ろから・複数・逆向き・字）・空の物は null（全体の答え）", () => {
    for (const r of ["bytes=10-", "bytes=10-20", "bytes=999-"]) expect(partOf(r, 10), r).toBe("outside");
    for (const r of [
      null,
      undefined,
      "",
      "bytes=-5",
      "bytes=0-1,3-4",
      "bytes=5-2",
      "bytes=a-b",
      "items=0-1",
      "bytes=-",
    ])
      expect(partOf(r, 10), String(r)).toBeNull();
    expect(partOf("bytes=0-", 0)).toBeNull();
  });

  it("K2066-ST-009 部分の頭は場所と全体の大きさを言う。印は同じ物で同じ・別の物で違い、参照は入らない", () => {
    const ref = "tenants/a/b";
    const mark = markOf(ref, 10);
    expect(partHeaders({ from: 2, to: 4 }, 10, mark)).toEqual({
      "accept-ranges": "bytes",
      "content-range": "bytes 2-4/10",
      etag: mark,
    });
    expect(markOf(ref, 10)).toBe(mark);
    expect(markOf(ref, 11)).not.toBe(mark);
    expect(markOf("tenants/a/c", 10)).not.toBe(mark);
    expect(mark).toMatch(/^"[A-Za-z0-9_-]{22}"$/);
  });

  it("K2066-ST-010 S3：範囲だけを頼む。範囲を読まずに全部を返す置き場でも同じ部分になる。無い物は null・ほかの失敗は投げる", async () => {
    const whole = Uint8Array.from({ length: 10 }, (_, i) => i);
    const asked: unknown[] = [];
    const client = (answer: () => unknown) => ({
      send: async (cmd: unknown) => {
        asked.push((cmd as { input: Record<string, unknown> }).input["Range"]);
        return answer();
      },
    });
    const body = (b: Uint8Array) => ({ transformToByteArray: async () => b });
    const read = (answer: () => unknown) => s3Driver(client(answer), "b").part!("k", 2, 4);
    const want = new Uint8Array([2, 3, 4]);
    expect(await read(() => ({ Body: body(want), ContentRange: "bytes 2-4/10" }))).toEqual(want);
    expect(await read(() => ({ Body: body(whole) }))).toEqual(want);
    expect(asked).toEqual(["bytes=2-4", "bytes=2-4"]);
    const fail = (name: string) => () => {
      throw Object.assign(new Error(name), { name });
    };
    expect(await read(fail("NoSuchKey"))).toBeNull();
    await expect(read(fail("SlowDown"))).rejects.toThrow("SlowDown");
  });
});
