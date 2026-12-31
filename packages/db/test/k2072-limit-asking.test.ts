// K-2072「大きさを聞く文が、DB の詰まりを足さない」の試験。答えを思いどおりに返す偽の接続で見る（DB は使わない）。
//   本物の Postgres と束ね役の代わりを通す試験は apps/api/test/k2072-connection-limit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type pg from "pg";
import { backendLimiter } from "../src/backend-limit.js";

let clock = 0;
let lines: string[] = [];
beforeEach(() => {
  clock = 0;
  lines = [];
  for (const how of ["warn", "error"] as const)
    vi.spyOn(console, how).mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
});
afterEach(() => vi.restoreAllMocks());

const limiter = () => backendLimiter({ maxBytes: 1, maxAgeMs: 1, every: 1, random: () => 0, now: () => clock });
/** 聞く文に answer の答えを返す、取引の載っていない接続 */
function clientOf(answer: (text: string) => Promise<unknown>) {
  const asked: string[] = [];
  const client = {
    query: (q: { text: string }) => {
      asked.push(q.text);
      return answer(q.text);
    },
    getTransactionStatus: () => "I",
    on: () => undefined,
    removeListener: () => undefined,
  } as unknown as pg.PoolClient;
  return { client, asked };
}
const failed = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});

describe("K-2072 大きさを聞く文が、DB の詰まりを足さない", () => {
  it("K2072-LIM-012 答えが来なかった後は、その接続を捨て、1 分は聞かない。過ぎたらまた聞く", async () => {
    const l = limiter();
    const { client } = clientOf(() => Promise.reject(failed("Query read timeout")));
    l.watch(client);
    expect(l.due(client)).toBe(true);
    expect(await l.check(client)).toBeInstanceOf(Error);
    expect(lines.join("\n")).toContain("聞けなかったので捨て");
    clock = 59_999;
    expect(l.due(client)).toBe(false);
    clock = 60_000;
    expect(l.due(client)).toBe(true);
  });

  it("K2072-LIM-013 1 つのプールで、同時に聞くのは 1 本まで。線を超えて閉じた後は、休まずまた聞く", async () => {
    const l = limiter();
    let close = (_: Error) => undefined as void;
    const first = clientOf(() => new Promise((_, ng) => (close = ng)));
    const second = clientOf(() => Promise.resolve());
    l.watch(first.client);
    l.watch(second.client);
    const asking = l.check(first.client);
    expect(l.due(second.client)).toBe(false);
    close(failed("terminating connection due to administrator command", "57P01"));
    expect(await asking).toBeInstanceOf(Error);
    expect(l.due(second.client)).toBe(true);
  });

  it("K2072-LIM-014 大きさを読めないと言われたら長さだけで聞き、5 分たったら、また大きさで聞く", async () => {
    const l = limiter();
    let ready = false;
    const { client, asked } = clientOf((text) =>
      !ready && text.includes("connection_bytes")
        ? Promise.reject(failed("function does not exist", "42883"))
        : Promise.resolve(),
    );
    l.watch(client);
    const bySize = () => asked.splice(0).map((t) => t.includes("connection_bytes"));
    expect(await l.check(client)).toBeUndefined();
    expect(bySize()).toEqual([true, false]);
    ready = true;
    clock = 299_999;
    await l.check(client);
    expect(bySize()).toEqual([false]);
    clock = 300_000;
    await l.check(client);
    expect(bySize()).toEqual([true]);
    expect(lines.filter((x) => x.includes("大きさを読めない"))).toHaveLength(1);
  });
});
