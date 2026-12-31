// DB の側の接続（裏の接続）が太り続けないようにする上限（K-2072）。プール（pool.ts）だけが使う。
//   Postgres は、使った関数・表・文の組み立てを接続ごとに覚え、接続が閉じるまで手放さない（discard でも減らない）。
//   束ね役（transaction mode）の裏の接続は、使われ続ける間は閉じないので、使った機能の種類の分だけ太ったままになる。
//   そこで、仕事を終えて返す時に、時々その裏の接続の大きさを DB に聞き、線を超えていたら自分で閉じさせる。
//   聞くのと閉じるのは 1 つの文でする：束ね役は文ごとに別の裏の接続へ当てうるので、分けると別の接続を閉じる。
//   人の仕事には当たらない：取引が終わって答えも受け取った後の、どの取引も載っていない接続だけが流す。
import { performance } from "node:perf_hooks";
import type pg from "pg";

export interface BackendLimit {
  /** 1 本の大きさの線（バイト・控えの合計）。超えたら閉じる */
  maxBytes: number;
  /** 作ってからの長さの線（ms）。大きさに出ない溜まりもここで切る。大きさを読めない時はこれだけで閉じる */
  maxAgeMs: number;
  /** 大きさを読む関数の置き場。認証の役は schema app に入れないので自分の schema の物を使う（既定 app） */
  schema?: "app" | "kaname_auth";
  /** 何回返すごとに 1 回聞くか（平均。毎回くじを引くので、関数の実体が入れ替わっても、同時にも偏らない） */
  every?: number;
  /** 聞く文の答えを待つ上限（ms）。超えたら、その接続は捨てる */
  answerMs?: number;
  /** くじ（試験だけが差し替える） */
  random?: () => number;
  /** 進むだけの時計（ms・試験だけが差し替える） */
  now?: () => number;
}

const EVERY = 10;
const ANSWER_MS = 1_000; // ふだんは 3〜4 ms
/** 聞けなかった（答えが来ない等）後、このプールで聞くのを休む間。DB が詰まっている時に、聞く文で詰まりを足さない */
const REST_MS = 60_000;
/** 大きさを読めないと言われた後、また大きさで聞いてみるまで（配った直後で関数がまだ無かった時に戻れるように） */
const BLIND_MS = 5 * 60_000;
/** 線のこの倍を超えたら、ほかの接続が作り直した直後でも待たずに閉じる */
const HARD = 1.5;
/** 同じ役の別の接続ができてからこの秒数は閉じない（全部が同時に閉じて、つなぎ直しで詰まらないように） */
const APART_S = 1;
/** 同じ瞬間に聞いた接続のうち、閉じてよいのは役ごとに 1 本だけにする鍵（取引の鍵なので、文が終われば外れる） */
const LOCK = 2072;
/** 大きさを読めない訳：権限が無い・関数が無い・schema が無い */
const UNREADABLE = new Set(["42501", "42883", "3F000"]);

/** $1 線・$2 待たずに閉じる線・$3 長さの線（秒）・$4 間をあける秒数・$5 線を超えただけの物を今閉じてよいか。閉じる時は答えの代わりに切断（57P01）が届く */
const closeSql = (bytes: string): string => `with act as materialized (
  select pid, usesysid, backend_start from pg_stat_get_activity(null)
), me as materialized (
  select a.pid, a.usesysid, a.backend_start, ${bytes} as bytes from act a where a.pid = pg_backend_pid()
)
select case
  when me.bytes > $2::float8
    or ($5::boolean and (me.bytes > $1::float8 or me.backend_start < clock_timestamp() - make_interval(secs => $3::float8))
      and not exists (select 1 from act o where o.usesysid = me.usesysid and o.pid <> me.pid
        and o.backend_start > clock_timestamp() - make_interval(secs => $4::float8))
      and pg_try_advisory_xact_lock(${LOCK}, me.usesysid::int))
  then pg_terminate_backend(me.pid) else false end as closing
from me`;
const BY_SIZE = {
  app: closeSql("app.connection_bytes()::float8"),
  kaname_auth: closeSql("kaname_auth.connection_bytes()::float8"),
} as const;
const BY_AGE = closeSql("0::float8");

type Run = (q: pg.QueryConfig & { query_timeout: number }) => Promise<unknown>;

export interface BackendLimiter {
  /** 貸す時：数える・見張る包みを掛ける前の query を覚える（この文は、要求の文の数に足さない） */
  watch: (client: pg.PoolClient) => void;
  /** 返す時：今回聞くか。取引が開いたままの接続では聞かない */
  due: (client: pg.PoolClient) => boolean;
  /** 聞いて、超えていれば閉じさせる。答えが Error なら、その接続は捨てる。投げない */
  check: (client: pg.PoolClient) => Promise<Error | undefined>;
}

const codeOf = (e: unknown): string => (e as { code?: string } | null)?.code ?? "";
const idle = (client: pg.PoolClient): boolean =>
  (client as unknown as { getTransactionStatus?: () => string | null }).getTransactionStatus?.() === "I";

export function backendLimiter(o: BackendLimit): BackendLimiter {
  const every = o.every ?? EVERY;
  const random = o.random ?? Math.random;
  const raw = new WeakMap<pg.PoolClient, Run>();
  const now = o.now ?? (() => performance.now());
  // DB の側の「間をあける」は、閉じてから次がつながるまでの隙間を見られない（新しい接続がまだ無く、鍵も外れている）。
  // その間に残りも次々に閉じないよう、このプールで閉じたばかりの間は、線を超えただけでは閉じない
  let closedAt = -Infinity;
  let restUntil = -Infinity;
  let blindUntil = -Infinity;
  let asking = false; // 聞くのは、このプールで同時に 1 本まで（枠をまとめて塞がない）
  const ask = (run: Run, bySize: boolean) =>
    run({
      text: bySize ? BY_SIZE[o.schema ?? "app"] : BY_AGE,
      values: [o.maxBytes, o.maxBytes * HARD, o.maxAgeMs / 1000, APART_S, now() - closedAt >= APART_S * 1000],
      query_timeout: o.answerMs ?? ANSWER_MS,
    });
  /** 大きさで聞く。読めない役・関数が無い時は、しばらく長さだけで聞く */
  const askOnce = async (run: Run): Promise<void> => {
    if (now() < blindUntil) return void (await ask(run, false));
    try {
      await ask(run, true);
    } catch (e) {
      if (!UNREADABLE.has(codeOf(e))) throw e;
      console.error("[db-limit] 接続の大きさを読めないので、作ってからの長さだけで閉じる", codeOf(e));
      blindUntil = now() + BLIND_MS;
      await ask(run, false);
    }
  };
  const check = async (client: pg.PoolClient): Promise<Error | undefined> => {
    const run = raw.get(client);
    if (!run) return undefined;
    // 閉じた知らせは client の error にも来る。受け手が無いと process ごと落ちるので、捨てる接続には付けたままにする
    const onError = () => undefined;
    client.on("error", onError);
    asking = true;
    try {
      await askOnce(run);
      client.removeListener("error", onError);
      return undefined;
    } catch (e) {
      if (codeOf(e) === "57P01" || /connection terminated/i.test((e as Error).message)) {
        closedAt = now();
        console.warn("[db-limit] 線を超えた接続を閉じた。次は新しい接続で答える");
      } else {
        restUntil = now() + REST_MS;
        console.warn(
          `[db-limit] 接続の大きさを聞けなかったので捨て、しばらく聞かない（${codeOf(e) || (e as Error).message}）`,
        );
      }
      return e instanceof Error ? e : new Error(String(e));
    } finally {
      asking = false;
    }
  };
  return {
    watch: (client) => {
      if (!raw.has(client)) raw.set(client, client.query.bind(client) as unknown as Run);
    },
    due: (client) => idle(client) && !asking && now() >= restUntil && random() * every < 1,
    check,
  };
}
