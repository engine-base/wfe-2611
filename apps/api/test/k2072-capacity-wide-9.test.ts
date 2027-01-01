// K-2072「同時に何人まで耐えるか」の測り（塞ぐ＋読む口を広く混ぜる・2 つ目）。枝だけに置く（重いので本線の CI には入れない）。数は CI の記録の [k2072-cap] の行。
//   1 段目（quick-unit）でも選ばれるが、2 段目の unit だけで流す（同じ物を 2 回流さず、30 分の上限に収める）。
import { describe, it } from "vitest";
import { capacity } from "./_capacity-run.js";

describe.runIf(process.env["GITHUB_JOB"] === "unit")("K-2072 人数の測り", () => {
  it("塞ぐ＋読む口を広く混ぜる・2 つ目", async () => {
    await capacity("wide-9", { held: { ram: 230, swap: 330 }, cpus: 2, slowDisk: false, wide: true });
  }, 1_440_000);
});
