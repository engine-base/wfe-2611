// 接続プール（関門 C2 の中で 1 つだけ）。1 要求 1 接続以下・上限は待機列（G-16）。専用接続は台帳登録制（choke-point-exceptions.md）。
// 並ぶ時間と、接続を作る時間は別の上限にする（L-023）：pg-pool の connectionTimeoutMillis は「空きを待つ」にも効くので、
// 上限まで埋まった後に来た要求は 5 秒で断られていた。並ぶのはこの関門の待機列（queueTimeoutMs）で、
// 枠を受け取ってから pg-pool の connect を呼ぶ（このときは作る時間だけが connectionTimeoutMillis に当たる）。
import { AsyncLocalStorage, AsyncResource } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import pg from "pg";
import { backendLimiter, type BackendLimit } from "./backend-limit.js";
import { isConnectTimeout, lostWatch } from "./lost-connection.js";

// 日付（date）は文字列のまま返す（K-35）。Date にすると、サーバーの時刻の帯で前の日に化ける（Asia/Tokyo の 0 時 → 前日 15 時 Z）。契約は format: date
pg.types.setTypeParser(1082, (v: string) => v);

export interface PoolOptions {
  databaseUrl: string;
  max?: number;
  statementTimeoutMs?: number;
  /** 空きを待つ上限（既定 30 秒）。超えたら理由つきで断る */
  queueTimeoutMs?: number;
  /** 接続を新しく作る上限（既定 5 秒） */
  connectTimeoutMs?: number;
  /** 文の答えを、こちらの側で待つ上限（既定は文の上限＋10 秒・K-2072）。超えたら断り、その接続は捨てる */
  answerTimeoutMs?: number;
  /** DB の側の接続 1 本の上限（K-2072）。API のプールは必ず渡す（無ければ聞かない＝使い捨ての台本・試験） */
  limit?: BackendLimit;
  /** 壁の時計（試験だけが差し替える） */
  now?: () => number;
}

/** 数を数える待機列。take は枠を 1 つ受け取るまで待つ（timeoutMs を超えたら断る）、give は返す */
function slots(size: number) {
  let free = size;
  const waiting: { go: () => void; timer: NodeJS.Timeout }[] = [];
  return {
    take(timeoutMs: number): Promise<void> {
      if (free > 0) {
        free -= 1;
        return Promise.resolve();
      }
      return new Promise((resolve, reject) => {
        const w = {
          go: () => {
            clearTimeout(w.timer);
            resolve();
          },
          timer: setTimeout(() => {
            const i = waiting.indexOf(w);
            if (i >= 0) waiting.splice(i, 1);
            reject(new Error(`DB の接続の順番待ちが ${timeoutMs} ms を超えた（G-16）`));
          }, timeoutMs),
        };
        waiting.push(w);
      });
    },
    give(): void {
      const next = waiting.shift();
      if (next)
        next.go(); // 枠はそのまま次の人へ渡す
      else free += 1;
    },
  };
}

type ConnectCb = (err: Error | undefined, client?: pg.PoolClient, done?: (release?: unknown) => void) => void;

/** 1 要求の DB の数え（K-237）。文の数と、文が答えるまでにかかった時間の合計（ms） */
export interface DbCount {
  statements: number;
  ms: number;
  /** 接続を借りるまで（順番待ち＋新しくつなぐ）に待った時間の合計（ms・K-2072） */
  waitMs?: number;
  /** いちばん長くかかった文の時間（ms・K-2072） */
  slowestMs?: number;
  /** そのいちばん長い文が、新しい接続の最初の文だったか（つないだ直後に束ね役の側で待たされた印・K-2072） */
  slowestFresh?: boolean;
  /** 取引を始めた文のうち、いちばん長い物（ms・K-2072）。中身が軽いので、長ければ束ね役が裏の接続を当てる順番待ち */
  beginMs?: number;
  /** 取引を使わない 1 本だけの文のうち、いちばん長い物（ms・K-2072）。順番待ちと文の仕事の両方を含む */
  aloneMs?: number;
  /** 取引の中の文のうち、いちばん長い物（ms・K-2072）。裏の接続はもう決まっているので、長ければ DB の側が遅い */
  insideMs?: number;
  /** この要求でログインのセッションが解けた（markDbSession が立てる）。Server-Timing はこれが立った答えにだけ付ける */
  session?: boolean;
}

const counting = new AsyncLocalStorage<DbCount>();

/** fn の中（その非同期の続きも）で、数える印の付いたプールの接続が流した文を count に足す。数え器の外（起動・ジョブ）では数えない */
export function withDbCount<T>(count: DbCount, fn: () => T): T {
  return counting.run(count, fn);
}

/** 今の要求の数え器に「セッションが解けた」印を立てる（数え器の外では何もしない） */
export function markDbSession(): void {
  const count = counting.getStore();
  if (count) count.session = true;
}

type Query = (...a: unknown[]) => unknown;
const COUNTED = Symbol("k-db-counted");

/** 取引の中か（T＝開いている・E＝失敗して rollback を待っている） */
const inTransaction = (c: pg.PoolClient): boolean =>
  ["T", "E"].includes((c as { getTransactionStatus?: () => string | null }).getTransactionStatus?.() ?? "");

/** 接続の query を 1 回だけ包む。流す文・引数・答えは変えず、数え器が在るときだけ文の数と時間を足す */
function countClient(client: pg.PoolClient): pg.PoolClient {
  const c = client as pg.PoolClient & { [COUNTED]?: true };
  if (c[COUNTED]) return client;
  const orig = c.query.bind(c) as Query;
  let fresh = true; // 包むのは接続ごとに 1 回なので、包んだ後の最初の文＝新しい接続の最初の文
  (c as unknown as { query: Query }).query = (...a: unknown[]) => {
    const first = fresh;
    fresh = false;
    const count = counting.getStore();
    if (!count) return orig(...a);
    count.statements += 1;
    const open = inTransaction(c);
    const t0 = performance.now();
    const done = () => {
      const took = performance.now() - t0;
      count.ms += took;
      // pg は状態を替えてから答えを渡すので、ここで読むのは文が終わった後の状態
      const kind = open ? "insideMs" : inTransaction(c) ? "beginMs" : "aloneMs";
      count[kind] = Math.max(count[kind] ?? 0, took);
      if (took > (count.slowestMs ?? 0)) {
        count.slowestMs = took;
        count.slowestFresh = first;
      }
    };
    const last = a.length - 1;
    if (last >= 0 && typeof a[last] === "function") {
      const cb = a[last] as (...r: unknown[]) => unknown;
      a[last] = (...r: unknown[]) => {
        done();
        return cb(...r);
      };
      return orig(...a);
    }
    const out = orig(...a);
    if (out && typeof (out as Promise<unknown>).then === "function") (out as Promise<unknown>).then(done, done);
    return out;
  };
  c[COUNTED] = true;
  return client;
}

/** プールが貸す接続（connect の両方の形・pool.query も中でこれを呼ぶ）を数える形にする。createPool のプールと認証のプールに掛ける */
export function countQueries(pool: pg.Pool): pg.Pool {
  const p = pool as unknown as { connect: (cb?: ConnectCb) => Promise<pg.PoolClient> | undefined };
  const orig = p.connect.bind(pool) as (cb?: ConnectCb) => Promise<pg.PoolClient> | undefined;
  // コールバックの形（pool.query が中で使う）は、呼び手の文脈に縛ってから渡す。素の pg.Pool は空いた接続を
  //   別の要求の release の中で配るので、縛らないとコールバックの中の client.query が別の要求の数え器に足される（K-237・Q の指摘 2）
  p.connect = (cb?: ConnectCb) => {
    // 借りるまでの待ちも足す（つなげなかった時も・K-2072）
    const count = counting.getStore();
    const t0 = performance.now();
    const waited = () => {
      if (count) count.waitMs = (count.waitMs ?? 0) + performance.now() - t0;
    };
    if (cb)
      return orig(
        AsyncResource.bind((err: Error | undefined, client?: pg.PoolClient, done?: (release?: unknown) => void) => {
          waited();
          cb(err, client ? countClient(client) : client, done);
        }),
      );
    return (orig() as Promise<pg.PoolClient>).finally(waited).then(countClient);
  };
  return pool;
}

/** 空いた接続を片付けるまで（ms） */
const IDLE_MS = 30_000;
/** 文の上限（DB の側）より長く待つ分（ms）。先に DB の側の断りが届くようにする */
const ANSWER_MARGIN_MS = 10_000;

/** 返した接続に、まだ上限を聞いている分（K-2072）。答えが来れば抜ける */
const asks = new Set<Promise<void>>();

/** 聞いている分が終わるまで待つ。答えを返すと処理が止まる置き場（Vercel の関数）は、止まる前にこれを待つ（vercel.ts）：
 *  止まっている間に届いた答えは受け取れず、時間切れとして接続を捨ててしまう。長くても聞く文の上限
 *  （こちらが止まっていた時だけ、もう 1 回分） */
export async function poolsSettled(): Promise<void> {
  await Promise.all(asks);
}

/** 今、上限を聞いている分があるか */
export const poolsAsking = (): boolean => asks.size > 0;

export function createPool(o: PoolOptions): pg.Pool {
  const max = o.max ?? 10;
  const statementMs = o.statementTimeoutMs ?? 15_000;
  const answerMs = o.answerTimeoutMs ?? statementMs + ANSWER_MARGIN_MS;
  const pool = new pg.Pool({
    connectionString: o.databaseUrl,
    max,
    idleTimeoutMillis: IDLE_MS,
    connectionTimeoutMillis: o.connectTimeoutMs ?? 5_000,
    statement_timeout: statementMs, // 黙って固まらない（G-15）
    query_timeout: answerMs, // 文が DB に届かない・答えが戻らない時は上が効かない（K-2072）
  });
  pool.on("error", (e) => {
    console.error("[db pool] idle client error", e.message);
  });
  const gate = slots(max);
  const queueTimeout = o.queueTimeoutMs ?? 30_000;
  const lost = lostWatch(answerMs, o.now);
  const limiter = o.limit ? backendLimiter(o.limit) : null;
  const realConnect = pool.connect.bind(pool) as () => Promise<pg.PoolClient>;
  /** 使える接続を 1 本。つなぐのが時間切れになった時は 1 回だけつなぎ直す（まだ何も流していない）。
   *  関数が休んでいる間に片付け時を過ぎた空きは、向こうで切れていても分からないので使わない（K-2072） */
  const usable = async (): Promise<pg.PoolClient> => {
    let retried = false;
    for (;;) {
      try {
        const client = await realConnect();
        if (!lost.stale(client, IDLE_MS)) return client;
        client.release(true);
      } catch (e) {
        if (retried || !isConnectTimeout(e)) throw e;
        retried = true;
        console.warn("[db-connect] 時間内につながらないので、1 回だけつなぎ直す");
      }
    }
  };
  const acquire = async (): Promise<pg.PoolClient> => {
    await gate.take(queueTimeout);
    let client: pg.PoolClient;
    try {
      client = await usable();
    } catch (e) {
      gate.give();
      throw e;
    }
    limiter?.watch(client);
    lost.watch(client);
    const release = client.release.bind(client);
    let returned = false;
    let asking = false;
    client.release = ((err?: Error | boolean) => {
      if (asking) throw new Error("DB の接続を 2 回返した");
      const first = !returned;
      returned = true;
      const bad = err || lost.returned(client);
      // 使った数を時々裏の接続に足し、線を超えていれば閉じさせる。借りた人は待たない（枠と接続は、答えが来てから次の人へ回す）
      if (first && !bad && !pool.ending && limiter?.due(client)) {
        asking = true;
        const ask: Promise<void> = limiter
          .check(client)
          .then((why) => {
            gate.give();
            release(why);
          })
          .finally(() => asks.delete(ask));
        asks.add(ask);
        return;
      }
      if (first) gate.give();
      return release(bad);
    }) as typeof client.release;
    return client;
  };
  // pool.query も内部でこの connect（コールバック形）を呼ぶので、両方の形を受ける
  (pool as unknown as { connect: (cb?: ConnectCb) => Promise<pg.PoolClient> | undefined }).connect = (
    cb?: ConnectCb,
  ) => {
    if (!cb) return acquire();
    acquire().then(
      (client) => cb(undefined, client, (r) => client.release(r as Error | undefined)),
      (err: Error) => cb(err),
    );
    return undefined;
  };
  return countQueries(pool);
}
