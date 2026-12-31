// 答えの来なくなった接続の扱い（K-2072）。プール（pool.ts）だけが使う。
//   staging で、口が 60 秒の上限まで止まった（E2E 52986825176）。文の上限（statement_timeout）は DB の側で数えるので、
//   文が DB に届かない・答えが戻らない時は効かない。こちらの側でも数え、答えの来ない接続は使い回さずに捨てる
import type pg from "pg";

/** pg が、待つ上限（query_timeout）を超えた文に付ける字 */
const ANSWER_TIMEOUT = "Query read timeout";
/** pg-pool が、つなぐ上限（connectionTimeoutMillis）を超えた時に付ける字 */
const CONNECT_TIMEOUT = /connection timeout|timeout exceeded when trying to connect/i;

export const isConnectTimeout = (e: unknown): boolean => e instanceof Error && CONNECT_TIMEOUT.test(e.message);

interface Seen {
  /** 答えが来なかった。返す時に捨てる */
  lost: Error | null;
  /** 前に返した時刻（壁の時計）。まだ返していなければ null */
  idleSince: number | null;
}
type Query = (...a: unknown[]) => unknown;

export interface LostWatch {
  /** 貸す前：返してから limitMs より長く経っていたら古い（関数が休んでいる間は、空きを片付ける時計が止まる） */
  stale: (client: pg.PoolClient, limitMs: number) => boolean;
  /** 貸す時：文の答えを見張る（接続ごとに 1 回だけ包む） */
  watch: (client: pg.PoolClient) => void;
  /** 返す時：捨てるべき訳（無ければ undefined＝使い回す） */
  returned: (client: pg.PoolClient) => Error | undefined;
}

export function lostWatch(answerMs: number, now: () => number = Date.now): LostWatch {
  const all = new WeakMap<pg.PoolClient, Seen>();
  const note = (seen: Seen, e: unknown): void => {
    if (seen.lost || !(e instanceof Error) || e.message !== ANSWER_TIMEOUT) return;
    seen.lost = e;
    // 文の中身・人の情報は出さない
    console.warn(`[db-lost] 文の答えが ${answerMs}ms 来ないので、この接続を捨てる`);
  };
  return {
    stale: (client, limitMs) => {
      const since = all.get(client)?.idleSince ?? null;
      return since !== null && now() - since > limitMs;
    },
    watch: (client) => {
      if (all.has(client)) return;
      const seen: Seen = { lost: null, idleSince: null };
      all.set(client, seen);
      const c = client as unknown as { query: Query };
      const orig = c.query.bind(client) as Query;
      c.query = (...a) => {
        const last = a.at(-1);
        const cb = typeof last === "function" ? (last as Query) : null;
        // 答えの来ない接続に次の文（rollback など）を流しても、前の文の後ろに並ぶだけなので、流さずに断る
        if (seen.lost) {
          const lost = seen.lost;
          if (!cb) return Promise.reject(lost);
          process.nextTick(() => cb(lost));
          return undefined;
        }
        if (cb)
          return orig(...a.slice(0, -1), (...r: unknown[]) => {
            note(seen, r[0]);
            return cb(...r);
          });
        const out = orig(...a);
        if (out instanceof Promise) out.catch((e: unknown) => note(seen, e));
        return out;
      };
    },
    returned: (client) => {
      const seen = all.get(client);
      if (!seen) return undefined;
      seen.idleSince = now();
      return seen.lost ?? undefined;
    },
  };
}
