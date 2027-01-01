// 束ね役（transaction mode の Supavisor）の代わり（K-2072 の試験だけが使う）。裏の接続を数本だけ持ち、取引ごとに貸して使い回す。
//   本物の source と同じ所：空きは後から返った物から貸す（lifo）・取引が終わった印（ReadyForQuery の I）で返す・
//   裏の接続が閉じたら、借りていた客だけを切り、次に要る時に新しくつなぐ・客が途中で切れたら裏の接続も捨てる。
import { createServer, type AddressInfo, type Socket } from "node:net";
import pg from "pg";

interface Backend {
  pid: number;
  user: string;
  stream: Socket;
  holder: Front | null;
  rest: Buffer;
  dead: boolean;
}
interface Front {
  socket: Socket;
  user: string;
  backend: Backend | null;
  asked: boolean;
  askedAt: number;
  queue: Buffer[];
  rest: Buffer;
}
export interface Pooler {
  /** その役でこの束ね役につなぐ URL */
  url: (user: string) => string;
  /** 裏の接続を作った時刻（ms）。数は作り直した回数＋初めの分 */
  opened: { at: number; pid: number; user: string; tookMs: number }[];
  /** 客が裏の接続を待った時間（ms・取引ごと。待たなければ 0） */
  waits: { user: string; ms: number }[];
  /** 今つながっている裏の接続の pid */
  pids: (user?: string) => number[];
  close: () => Promise<void>;
}

const int = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const frame = (type: string, body: Buffer): Buffer => Buffer.concat([Buffer.from(type), int(body.length + 4), body]);
const HELLO = Buffer.concat([
  frame("R", int(0)),
  frame("S", Buffer.from("client_encoding\0UTF8\0")),
  frame("K", Buffer.concat([int(1), int(1)])),
  frame("Z", Buffer.from("I")),
]);

/** 「種類 1 バイト＋長さ 4 バイト＋中身」の並びから、そろった物だけを取り出す。残りは次の分に付ける */
function frames(data: Buffer): { list: { type: string; status: string }[]; rest: Buffer } {
  const list: { type: string; status: string }[] = [];
  let at = 0;
  while (data.length - at >= 5) {
    const end = at + 1 + data.readInt32BE(at + 1);
    if (data.length < end) break;
    list.push({ type: String.fromCharCode(data[at]!), status: String.fromCharCode(data[at + 5] ?? 0) });
    at = end;
  }
  return { list, rest: data.subarray(at) };
}

/** db の DB の前に、役ごとに size 本までの裏の接続を持つ束ね役を立てる。役の合言葉は役の名前と同じ（試験の DB の決まり） */
export async function startPooler(db: string, size: number): Promise<Pooler> {
  const all = new Set<Backend>();
  const free = new Map<string, Backend[]>();
  const waiting = new Map<string, Front[]>();
  const opening = new Map<string, number>();
  const fronts = new Set<Front>();
  const opened: Pooler["opened"] = [];
  const waits: Pooler["waits"] = [];
  let ended = false;
  const of = <T>(m: Map<string, T[]>, k: string): T[] => m.get(k) ?? m.set(k, []).get(k)!;

  const give = (b: Backend, f: Front): void => {
    b.holder = f;
    f.backend = b;
    f.asked = false;
    waits.push({ user: f.user, ms: performance.now() - f.askedAt });
    for (const d of f.queue.splice(0)) b.stream.write(d);
  };
  const back = (b: Backend): void => {
    if (b.holder) b.holder.backend = null;
    b.holder = null;
    const next = of(waiting, b.user).shift();
    if (next) give(b, next);
    else of(free, b.user).push(b);
  };
  const drop = (b: Backend): void => {
    if (b.dead) return;
    b.dead = true;
    all.delete(b);
    free.set(
      b.user,
      of(free, b.user).filter((x) => x !== b),
    );
    const f = b.holder;
    b.holder = null;
    if (f) {
      f.backend = null;
      f.socket.end();
    }
    void grow(b.user);
  };
  const open = async (user: string): Promise<Backend> => {
    const url = new URL(db);
    url.username = user;
    url.password = user;
    const t0 = performance.now();
    const c = new pg.Client({ connectionString: url.toString() });
    c.on("error", () => undefined);
    await c.connect();
    const pid = (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
    const stream = (c as unknown as { connection: { stream: Socket } }).connection.stream;
    for (const e of ["data", "end", "close", "error"]) stream.removeAllListeners(e);
    const b: Backend = { pid, user, stream, holder: null, rest: Buffer.alloc(0), dead: false };
    stream.on("data", (d: Buffer) => {
      b.holder?.socket.write(d);
      const { list, rest } = frames(Buffer.concat([b.rest, d]));
      b.rest = rest;
      if (list.some((x) => x.type === "Z" && x.status === "I")) back(b);
    });
    stream.on("error", () => drop(b));
    stream.on("close", () => drop(b));
    stream.on("end", () => drop(b));
    opened.push({ at: Date.now(), pid, user, tookMs: performance.now() - t0 });
    return b;
  };
  /** 待っている客がいて、本数に空きがあれば 1 本足す */
  const grow = async (user: string): Promise<void> => {
    const now = opening.get(user) ?? 0;
    const live = [...all].filter((b) => b.user === user).length;
    if (ended || of(waiting, user).length <= now || live + now >= size) return;
    opening.set(user, now + 1);
    try {
      const b = await open(user);
      all.add(b);
      if (ended) b.stream.destroy();
      else back(b);
    } catch (e) {
      const f = of(waiting, user).shift();
      f?.socket.destroy(e as Error);
    } finally {
      opening.set(user, (opening.get(user) ?? 1) - 1);
    }
  };
  const send = (f: Front, d: Buffer): void => {
    if (f.backend) return void f.backend.stream.write(d);
    f.queue.push(d);
    if (f.asked) return;
    f.asked = true;
    f.askedAt = performance.now();
    const b = of(free, f.user).pop();
    if (b) return give(b, f);
    of(waiting, f.user).push(f);
    void grow(f.user);
  };
  const server = createServer((socket) => {
    const f: Front = { socket, user: "", backend: null, asked: false, askedAt: 0, queue: [], rest: Buffer.alloc(0) };
    fronts.add(f);
    socket.on("error", () => undefined);
    socket.on("close", () => {
      fronts.delete(f);
      waiting.set(
        f.user,
        of(waiting, f.user).filter((x) => x !== f),
      );
      f.backend?.stream.destroy(); // 取引の途中で客が消えたら、裏の接続ごと捨てる（本物と同じ）
    });
    socket.on("data", (d: Buffer) => {
      if (!f.user) {
        const words = d.subarray(8).toString("utf8").split("\0");
        f.user = words[words.indexOf("user") + 1]!;
        socket.write(HELLO);
        return;
      }
      const { list, rest } = frames(Buffer.concat([f.rest, d]));
      f.rest = Buffer.from(rest);
      if (list.some((x) => x.type === "X")) return void socket.end(); // 客の別れの挨拶は、裏の接続には流さない
      send(f, d);
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: (user) => {
      const url = new URL(db);
      url.username = user;
      url.password = user;
      url.hostname = "127.0.0.1";
      url.port = String(port);
      return url.toString();
    },
    opened,
    waits,
    pids: (user) => [...all].filter((b) => !user || b.user === user).map((b) => b.pid),
    close: async () => {
      ended = true;
      for (const f of fronts) f.socket.destroy();
      for (const b of all) b.stream.destroy();
      await new Promise((ok) => server.close(ok));
    },
  };
}
