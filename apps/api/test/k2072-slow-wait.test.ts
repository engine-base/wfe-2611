// K-2072「staging で口が 10〜29 秒待たされた時、何を待ったかを記録に残す」の単体の試験（DB なし・偽のプール）。
//   行 ID（K2072-UT-014〜019）は 11_tickets/K-2072.md の表と 1 対 1。
import { describe, expect, it, vi } from "vitest";
import type pg from "pg";
import { runStartupChecks } from "@kaname/config";
import { countQueries, withDbCount, type DbCount } from "@kaname/db/pool";
import { plainPath, slowBootLine, slowWaitLine } from "../src/server-timing.js";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const zero = (): DbCount => ({ statements: 0, ms: 0 });

/** 貸すまで waitMs、文 1 つに queryMs かかるプール。同じ接続を貸し続ける */
function slowPool(waitMs: number, queryMs: number[]): pg.Pool {
  const left = [...queryMs];
  const client = {
    query: async () => {
      await sleep(left.shift() ?? 0);
      return { rows: [] };
    },
    release: () => undefined,
  };
  const connect = async () => {
    await sleep(waitMs);
    return client;
  };
  return countQueries({ connect } as unknown as pg.Pool);
}

describe("K-2072 待ちの内訳を数える", () => {
  it("K2072-UT-014 接続を借りるまでの待ちと、文の答えの待ちを分けて足す", async () => {
    const count = zero();
    await withDbCount(count, async () => {
      const c = await slowPool(60, [5]).connect();
      await c.query("select 1");
    });
    expect(count.waitMs).toBeGreaterThanOrEqual(50);
    expect(count.statements).toBe(1);
    expect(count.ms).toBeLessThan(50);
  });

  it("K2072-UT-015 いちばん長い文が、新しい接続の最初の文だったかが分かる（同じ接続の 2 回目は最初と数えない）", async () => {
    const pool = slowPool(0, [60, 5, 60]);
    const first = zero();
    await withDbCount(first, async () => {
      const c = await pool.connect();
      await c.query("a");
      await c.query("b");
    });
    expect(first.slowestFresh).toBe(true);
    expect(first.slowestMs).toBeGreaterThanOrEqual(50);
    const second = zero();
    await withDbCount(second, async () => void (await (await pool.connect()).query("c")));
    expect(second.slowestFresh).toBe(false);
  });

  it("K2072-UT-016 つなげなかった時も、待った時間を足してから投げる", async () => {
    const connect = async () => {
      await sleep(30);
      throw new Error("timeout");
    };
    const count = zero();
    const pool = countQueries({ connect } as unknown as pg.Pool);
    await expect(withDbCount(count, () => pool.connect())).rejects.toThrow("timeout");
    expect(count.waitMs).toBeGreaterThanOrEqual(20);
  });
});

describe("K-2072 取引を始めた文・中の文・1 本だけの文に分ける", () => {
  it("K2072-UT-022 取引を始める文の待ちは begin、始まった後の文は失敗の後の rollback も inside、1 本だけの文は alone に残す", async () => {
    const takes = new Map([
      ["begin", 400],
      ["alone", 200],
      ["rollback", 50],
    ]);
    const ends = new Map([
      ["begin", "T"],
      ["bad", "E"],
    ]);
    let status = "I";
    const client = {
      query: async (text: string) => {
        await sleep(takes.get(text) ?? 0);
        status = ends.get(text) ?? "I";
        if (text === "bad") throw new Error("bad");
        return { rows: [] };
      },
      getTransactionStatus: () => status,
      release: () => undefined,
    };
    const pool = countQueries({ connect: async () => client } as unknown as pg.Pool);
    const count = zero();
    await withDbCount(count, async () => {
      const c = await pool.connect();
      await c.query("alone");
      await c.query("begin");
      await expect(c.query("bad")).rejects.toThrow("bad");
      await c.query("rollback");
    });
    expect(count.beginMs).toBeGreaterThanOrEqual(390);
    expect(count.insideMs).toBeGreaterThanOrEqual(40);
    expect(count.insideMs).toBeLessThan(190);
    expect(count.aloneMs).toBeGreaterThanOrEqual(190);
    expect(count.aloneMs).toBeLessThan(count.beginMs ?? 0);
  });
});

describe("K-2072 長く待った時だけ 1 行残す", () => {
  it("K2072-UT-017 合わせて 3 秒に届かなければ何も出さず、届いたら内訳を出す", () => {
    expect(slowWaitLine("GET", "/api/v1/tickets", 200, { statements: 4, ms: 1000, waitMs: 1999 })).toBeNull();
    expect(
      slowWaitLine("POST", "/api/v1/auth/sign-up/verify", 201, {
        statements: 30,
        ms: 20_400.4,
        waitMs: 600,
        slowestMs: 19_000,
        slowestFresh: true,
        beginMs: 19_000,
        insideMs: 40.4,
        aloneMs: 7,
      }),
    ).toBe(
      "[slow-db] POST /api/v1/auth/sign-up/verify 201 wait=600 db=20400 statements=30 slowest=19000 fresh=true begin=19000 inside=40 alone=7",
    );
  });

  it("K2072-UT-018 道の中の id・手がかりは記録に出さない", () => {
    expect(plainPath("/api/v1/tickets/ce89df10-50eb-48b1-933d-4f27807d2e21/timeline")).toBe(
      "/api/v1/tickets/:x/timeline",
    );
    expect(plainPath("/api/v1/invitations/nIaS5gpiEh4tJQv0xw9T")).toBe("/api/v1/invitations/:x");
    expect(plainPath("/api/v1/ticket_priorities")).toBe("/api/v1/ticket_priorities");
  });

  it("K2072-UT-019 起動は、確認ごとの時間を名前つきで残す（短ければ出さない）", async () => {
    const r = await runStartupChecks({
      "db:tables": async () => (await sleep(30), true),
      "secrets:vault": vi.fn(async () => true),
    });
    expect(r.ms?.["db:tables"]).toBeGreaterThanOrEqual(20);
    expect(slowBootLine(2_999, r.ms)).toBeNull();
    expect(slowBootLine(9_606.6, { "db:tables": 9_500, "secrets:vault": 300 })).toBe(
      "[slow-boot] total=9607 db:tables=9500 secrets:vault=300",
    );
  });
});
