// K-2072 の一時の測り（数を取ったら消す）：上限のある・なしを交互に流して比べる。
import { describe, expect, it } from "vitest";
import { MB, mixedLoad } from "./_memory-load.js";

describe("K-2072 一時の測り", () => {
  it("上限のある・なしを交互に", async () => {
    for (const mb of [null, 24, null, 24, 32])
      expect((await mixedLoad(mb === null ? "なし" : `線 ${mb}`, mb === null ? null : mb * MB)).errors).toEqual([]);
  }, 600_000);
});
