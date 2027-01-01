// K-2072「接続の上限を聞く文が、DB の詰まりを足さない」の試験。答えを思いどおりに返す偽の接続で見る（DB は使わない）。
//   本物の Postgres と束ね役の代わりを通す試験は apps/api/test/k2072-connection-limit.test.ts
import { connect, type Socket } from "node:net";
import { Worker } from "node:worker_threads";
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
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const limiter = () => backendLimiter({ maxUses: 1, maxAgeMs: 1, every: 1, random: () => 0, now: () => clock });
/** 聞く文に answer の答えを返す、取引の載っていない接続 */
function clientOf(answer: (text: string) => Promise<unknown>) {
  const asked: string[] = [];
  /** 聞く文に渡した「使った数」 */
  const added: unknown[] = [];
  const client = {
    query: (q: { text: string; values: unknown[] }) => {
      asked.push(q.text);
      added.push(q.values[0]);
      return answer(q.text);
    },
    getTransactionStatus: () => "I",
    on: () => undefined,
    removeListener: () => undefined,
  } as unknown as pg.PoolClient;
  return { client, asked, added };
}
const failed = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});

describe("K-2072 接続の上限を聞く文が、DB の詰まりを足さない", () => {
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

  it("K2072-LIM-014 聞く文は、接続の大きさを読まない（読むと、その接続の記憶の塊を全部たどり、混んだ時に待たされる）", async () => {
    const l = limiter();
    const { client, asked } = clientOf(() => Promise.resolve());
    l.watch(client);
    l.due(client);
    expect(await l.check(client)).toBeUndefined();
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toMatch(/connection_bytes|memory_contexts/);
  });

  it("K2072-LIM-026 答えは来たが 250 ms 以上かかった時は、使った数を付けて 1 行残す。速ければ残さない", async () => {
    const l = limiter();
    let took = 249;
    const { client } = clientOf(async () => {
      await Promise.resolve(); // 聞き始めの時刻を取った後に、時計を進める
      clock += took;
      return { rows: [{ uses: 40 }] };
    });
    l.watch(client);
    expect(await l.check(client)).toBeUndefined();
    expect(lines).toEqual([]);
    took = 250;
    expect(await l.check(client)).toBeUndefined();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("時間がかかった");
    expect(lines[0]).toContain("took=250");
    expect(lines[0]).toContain("uses=40");
    expect(l.due(client)).toBe(true); // 答えは来たので休まない
  });

  it("K2072-LIM-027 聞かなかった回の分は、次に聞く時にまとめて足す。聞けなかった時は捨てずに持ち越し、届いた分は二度足さない", async () => {
    let draw = 1; // 1 なら聞かない、0 なら聞く
    const l = backendLimiter({ maxUses: 100, maxAgeMs: 1, every: 10, random: () => draw, now: () => clock });
    let end: Error | null = null;
    const { client, added } = clientOf(() => (end ? Promise.reject(end) : Promise.resolve()));
    l.watch(client);
    const use = (n: number) => Array.from({ length: n }, () => l.due(client)).at(-1);
    expect(use(6)).toBe(false);
    draw = 0;
    expect(use(1)).toBe(true);
    end = failed("Query read timeout");
    await l.check(client);
    expect(use(5)).toBe(false); // 休んでいる 1 分の間も数える
    end = null;
    clock = 60_000;
    expect(use(1)).toBe(true);
    await l.check(client);
    expect(use(1)).toBe(true);
    end = failed("terminating connection due to administrator command", "57P01");
    await l.check(client);
    end = null;
    expect(use(1)).toBe(true);
    await l.check(client);
    expect(added).toEqual([7, 13, 1, 1]);
  });
});

/** 別のスレッドで動く DB の代わり：1 回書かれるごとに、50 ms 後に 1 回答える。こちらの処理が止まっていても答えは届く */
async function answerer(): Promise<{ socket: Socket; stop: () => Promise<unknown> }> {
  const worker = new Worker(
    `const { parentPort } = require("node:worker_threads");
     const server = require("node:net").createServer((s) => {
       s.on("error", () => undefined);
       s.on("data", () => setTimeout(() => s.write("a"), 50));
     });
     server.listen(0, "127.0.0.1", () => parentPort.postMessage(server.address().port));`,
    { eval: true },
  );
  const port = await new Promise<number>((ok, ng) => worker.once("message", ok).once("error", ng));
  const socket = connect(port, "127.0.0.1");
  await new Promise((ok) => socket.once("connect", ok));
  return {
    socket,
    stop: () => {
      socket.destroy();
      return worker.terminate();
    },
  };
}
/** 接続の既定の時計（本物は 25 秒）。試験で止める 1.5 秒より短くして、止まりの方が長い形を作る */
const POOL_TIMEOUT_MS = 1_200;
/** pg と同じ：文の query_timeout、無ければ（0 も）接続の既定の時計が鳴った所で断る */
const likePg = (socket: Socket) => (q: { query_timeout?: number }) =>
  new Promise((ok, ng) => {
    const timer = setTimeout(() => ng(failed("Query read timeout")), q.query_timeout || POOL_TIMEOUT_MS);
    socket.once("data", () => {
      clearTimeout(timer);
      ok(undefined);
    });
    socket.write("q");
  });
/** この process の処理を ms だけ丸ごと止める（関数が休んで、起きた時と同じ形：時計と届いた答えが同時に待っている） */
const freeze = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

describe("K-2072 こちらが止まっていた間を、DB が答えなかった時間に数えない", () => {
  it("K2072-LIM-016 聞いた後に止まり、その間に答えが届いていれば、起きた時に受け取る。接続を捨てず、休まない", async () => {
    const db = await answerer();
    try {
      const l = limiter();
      const client = {
        ...clientOf(() => Promise.resolve()).client,
        query: likePg(db.socket),
      } as unknown as pg.PoolClient;
      l.watch(client);
      const asking = l.check(client);
      freeze(1_500);
      expect(await asking).toBeUndefined();
      expect(l.due(client)).toBe(true);
      expect(lines.join("\n")).toContain("待ち直し、答えを受け取った");
      expect(lines.join("\n")).not.toContain("聞けなかった");
    } finally {
      await db.stop();
    }
  });

  /** 答えの来ない接続に聞き、時計を手で進める */
  function silent() {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let wall = 0;
    const l = backendLimiter({
      maxUses: 1,
      maxAgeMs: 1,
      every: 1,
      random: () => 0,
      now: () => clock,
      wall: () => wall,
      name: "auth",
      requests: () => 3,
    });
    const { client } = clientOf(() => new Promise(() => undefined));
    l.watch(client);
    const go = async (ms: number, asleep: { now?: number; wall?: number } = {}) => {
      clock += ms + (asleep.now ?? 0);
      wall += ms + (asleep.wall ?? 0);
      await vi.advanceTimersByTimeAsync(ms);
      await new Promise((ok) => setImmediate(ok)); // 鳴った後の 1 周（届いている分を読む所）まで進める
    };
    return { l, client, go };
  }

  it("K2072-LIM-017 止まっていなければ 1 秒で見切って捨て、1 分休む。止まっていたら、動いている 1 秒を 1 回だけ待ち直してから捨てる", async () => {
    const plain = silent();
    let end: unknown = "まだ";
    void plain.l.check(plain.client).then((e) => (end = e));
    await plain.go(999);
    expect(end).toBe("まだ");
    await plain.go(1);
    expect(end).toBeInstanceOf(Error);
    expect(plain.l.due(plain.client)).toBe(false);
    expect(lines.join("\n")).toContain("聞けなかったので捨て");

    // 休んでいる間に進むだけの時計も止まる置き場と、進む置き場の両方
    for (const asleep of [{ wall: 18_000 }, { now: 18_000, wall: 18_000 }]) {
      const s = silent();
      end = "まだ";
      void s.l.check(s.client).then((e) => (end = e));
      await s.go(1_000, asleep);
      await s.go(999);
      expect(end).toBe("まだ");
      await s.go(1, asleep); // 2 回目も遅れて鳴ったが、待ち直すのは 1 回だけ
      expect(end).toBeInstanceOf(Error);
      expect(s.l.due(s.client)).toBe(false);
    }
  });

  it("K2072-LIM-018 聞けなかった行に、プール・予定・かかった時間・止まり・接続の年・休んでいた長さ・要求の数が出る", async () => {
    const s = silent();
    await s.go(5_000);
    s.l.due(s.client); // 返した
    await s.go(17_000);
    s.l.watch(s.client); // また借りた
    const asking = s.l.check(s.client);
    await s.go(1_000, { wall: 18_000 });
    await s.go(1_000);
    await asking;
    expect(lines.join("\n")).toContain("pool=auth plan=1000 took=2000 wall=20000 paused=1 age=42000 idle=17000 busy=3");
  });

  it("K2072-LIM-019 仕事をしている要求が 1 つも無い間は聞かない", () => {
    let working = 0;
    const l = backendLimiter({ maxUses: 1, maxAgeMs: 1, every: 1, random: () => 0, requests: () => working });
    const { client } = clientOf(() => Promise.resolve());
    l.watch(client);
    expect(l.due(client)).toBe(false);
    working = 1;
    expect(l.due(client)).toBe(true);
  });
});
