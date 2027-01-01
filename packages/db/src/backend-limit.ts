// DB の側の接続（裏の接続）が太り続けないようにする上限（K-2072）。プール（pool.ts）だけが使う。
//   Postgres は、使った関数・表・文の組み立てを接続ごとに覚え、接続が閉じるまで手放さない（discard でも減らない）。
//   束ね役（transaction mode）の裏の接続は、使われ続ける間は閉じないので、使った機能の種類の分だけ太ったままになる。
//   そこで、仕事を終えて返す時に、時々その裏の接続の大きさを DB に聞き、線を超えていたら自分で閉じさせる。
//   大きさを読む関数は、その接続が持つ記憶の塊と空きの並びを全部たどる（Postgres の AllocSetStats）。しばらくたどっていない
//   接続では、スワップに出た分を全部読み戻させうる。だから、長く読んでいない接続は、読まずに閉じる。最後に読んだ時刻は
//   裏の接続の設定（kaname.sized_at）に置く：束ね役は裏の接続を替えるので、口の側では覚えられない。
//   聞くのと閉じるのは 1 つの文でする：束ね役は文ごとに別の裏の接続へ当てうるので、分けると別の接続を閉じる。
//   人の仕事には当たらない：取引が終わって答えも受け取った後の、どの取引も載っていない接続だけが流す。
import { performance } from "node:perf_hooks";
import type pg from "pg";

export interface BackendLimit {
  /** 1 本の大きさの線（バイト・控えの合計）。超えたら閉じる */
  maxBytes: number;
  /** 作ってからの長さの線（ms）。大きさに出ない溜まりもここで切る。大きさを読めない時はこれだけで閉じる */
  maxAgeMs: number;
  /** 大きさを読まないまま、この長さ（ms）を過ぎた接続は、読まずに閉じる（作ってからか、最後に読んでから） */
  unreadMs?: number;
  /** 大きさを読む関数の置き場。認証の役は schema app に入れないので自分の schema の物を使う（既定 app） */
  schema?: "app" | "kaname_auth";
  /** 何回返すごとに 1 回聞くか（平均。毎回くじを引くので、関数の実体が入れ替わっても、同時にも偏らない） */
  every?: number;
  /** 聞く文の答えを待つ上限（ms）。超えたら、その接続は捨てる */
  answerMs?: number;
  /** 今、仕事をしている要求の数。0 の間は聞かない。答えを返すと処理が止まる置き場（Vercel の関数）だけが渡す：
   *  要求の外（答えを返した後の仕事・OPTIONS で始めた組み立て）で聞くと、止まっている間の答えを受け取れない */
  requests?: () => number;
  /** くじ（試験だけが差し替える） */
  random?: () => number;
  /** 進むだけの時計（ms・試験だけが差し替える） */
  now?: () => number;
  /** 壁の時計（ms・試験だけが差し替える） */
  wall?: () => number;
}

const EVERY = 10;
const ANSWER_MS = 1_000; // ふだんは 3〜4 ms
/** 時計が予定よりこれだけ遅れて鳴ったら、その間こちらが止まっていた（関数の休み・処理の詰まり）とみなす */
const LATE_MS = 250;
/** 聞けなかった（答えが来ない等）後、このプールで聞くのを休む間。DB が詰まっている時に、聞く文で詰まりを足さない */
const REST_MS = 60_000;
/** 大きさを読めないと言われた後、また大きさで聞いてみるまで（配った直後で関数がまだ無かった時に戻れるように） */
const BLIND_MS = 5 * 60_000;
/** 大きさを読まないままでよい長さ。短いほど読み戻しは減るが、静かな時の作り直しが増える。30 秒は見立てで、
 *  記録の [db-limit] の walk（読むのにかかった時間）と unread（読んでいなかった長さ）で見直す */
const UNREAD_MS = 30_000;
/** 答えは来たが、これより長くかかった時は記録に残す（読むのが遅いのか、順番待ちかを分ける） */
const SLOW_MS = 250;
/** 線のこの倍を超えたら、ほかの接続が作り直した直後でも待たずに閉じる */
const HARD = 1.5;
/** 同じ役の別の接続ができてからこの秒数は閉じない（全部が同時に閉じて、つなぎ直しで詰まらないように） */
const APART_S = 1;
/** 同じ瞬間に聞いた接続のうち、閉じてよいのは役ごとに 1 本だけにする鍵（取引の鍵なので、文が終われば外れる） */
const LOCK = 2072;
/** 大きさを読めない訳：権限が無い・関数が無い・schema が無い */
const UNREADABLE = new Set(["42501", "42883", "3F000"]);

/** $1 線・$2 待たずに閉じる線・$3 長さの線（秒）・$4 間をあける秒数・$5 線を超えただけの物を今閉じてよいか・
 *  $6 読まないままでよい長さ（秒）。閉じる時は答えの代わりに切断（57P01）が届く。
 *  長さの線か $6 を過ぎた接続（unread）では、大きさを読まない（case なので関数は呼ばれない）。今閉じられなければ、読まずに次の回へ回す。
 *  読んで残した時だけ、読んだ時刻を裏の接続に書く */
const closeSql = (bytes: string): string => `with act as materialized (
  select pid, usesysid, backend_start from pg_stat_get_activity(null)
), me as materialized (
  select a.pid, a.usesysid, clock_timestamp() as asked_at,
    a.backend_start < clock_timestamp() - make_interval(secs => $3::float8) as aged,
    greatest(a.backend_start, to_timestamp(nullif(current_setting('kaname.sized_at', true), '')::float8)) as sized_at
  from act a where a.pid = pg_backend_pid()
), due as materialized (
  select me.*, aged or sized_at < asked_at - make_interval(secs => $6::float8) as unread from me
), sized as materialized (
  select due.*, case when unread then null else ${bytes} end as bytes, clock_timestamp() as read_at from due
)
select case
  when s.bytes > $2::float8
    or ($5::boolean and (s.unread or s.bytes > $1::float8)
      and not exists (select 1 from act o where o.usesysid = s.usesysid and o.pid <> s.pid
        and o.backend_start > clock_timestamp() - make_interval(secs => $4::float8))
      and pg_try_advisory_xact_lock(${LOCK}, s.usesysid::int))
  then pg_terminate_backend(s.pid)
  when s.bytes is null then false
  else set_config('kaname.sized_at', extract(epoch from s.read_at)::text, false) is null end as closing,
  s.bytes, extract(epoch from s.read_at - s.asked_at)::float8 * 1000 as walk_ms,
  extract(epoch from s.asked_at - s.sized_at)::float8 * 1000 as unread_ms
from sized s`;
const BY_SIZE = {
  app: closeSql("app.connection_bytes()::float8"),
  kaname_auth: closeSql("kaname_auth.connection_bytes()::float8"),
} as const;
const BY_AGE = closeSql("null::float8");

type Run = (q: pg.QueryConfig & { query_timeout: number }) => Promise<unknown>;
/** pg の側の時計を鳴らさない値（setTimeout の上限）。渡さないとプールの既定（25 秒）が当たり、それより長く止まって起きた時に、
 *  届いている答えを読む前に断られる。見切るのは answerWithin だけ。0 は既定に落ちるので使えない。時計は、答えが来たか接続を捨てた時に pg が消す */
const PG_NEVER_MS = 2_147_483_647;
/** 1 本の接続について覚える物。時刻は壁の時計（休んでいた間も数える） */
interface Known {
  run: Run;
  bornAt: number;
  returnedAt: number | null;
  /** 今回借りられるまで、プールで休んでいた長さ（ms） */
  idleMs: number;
}
/** 聞く文の答え（閉じなかった時だけ届く）。記録の行だけが使う */
interface Read {
  bytes: number | null;
  walk_ms: number;
  unread_ms: number;
}
/** 1 回の聞く文の待ち。記録の行だけが使う */
interface Waited {
  planMs: number;
  tookMs: number;
  wallMs: number;
  paused: boolean;
}
interface Clocks {
  now: () => number;
  wall: () => number;
}

/** 答えを planMs 待つ。来なければ断る。
 *  こちらが止まっていた間は、DB が答えなかった時間に数えない：時計は止まりから戻ると答えより先に鳴る（届いた答えはまだ読んでいない）。
 *  遅れて鳴ったら 1 回だけ、動いている間の planMs を待ち直す。鳴った後は必ず 1 周回して、届いている分を先に読む */
function answerWithin(asked: Promise<unknown>, planMs: number, c: Clocks): { answer: Promise<void>; waited: Waited } {
  const [now0, wall0] = [c.now(), c.wall()];
  const waited: Waited = { planMs, tookMs: 0, wallMs: 0, paused: false };
  const answer = new Promise<void>((ok, ng) => {
    let settled = false;
    let timer: NodeJS.Timeout;
    const settle = (end: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      waited.tookMs = c.now() - now0;
      waited.wallMs = c.wall() - wall0;
      end();
    };
    const arm = (): void => {
      const [now1, wall1] = [c.now(), c.wall()];
      timer = setTimeout(() => {
        // 休んでいる間に進む時計は置き場で違うので、両方を見る
        const late = Math.max(c.now() - now1, c.wall() - wall1) - planMs;
        if (late > LATE_MS && !waited.paused) {
          waited.paused = true;
          return arm();
        }
        setImmediate(() => settle(() => ng(new Error("Query read timeout"))));
      }, planMs);
    };
    arm();
    asked.then(
      () => settle(ok),
      (e: unknown) => settle(() => ng(e)),
    );
  });
  return { answer, waited };
}

/** walk＝DB が大きさを読むのにかかった時間・unread＝その前に読んでいなかった長さ（ms）・mb＝大きさ（読まなければ -）。
 *  took が長く walk が短ければ、読むのではなく順番待ちか道の途中で待った */
const readFacts = (r: Read | undefined): string =>
  r
    ? ` walk=${Math.round(r.walk_ms)} unread=${Math.round(r.unread_ms)} mb=${r.bytes === null ? "-" : Math.round(r.bytes / 1024 / 1024)}`
    : "";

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
  const known = new WeakMap<pg.PoolClient, Known>();
  const now = o.now ?? (() => performance.now());
  const wall = o.wall ?? Date.now;
  const planMs = o.answerMs ?? ANSWER_MS;
  const name = o.schema === "kaname_auth" ? "auth" : "app";
  // DB の側の「間をあける」は、閉じてから次がつながるまでの隙間を見られない（新しい接続がまだ無く、鍵も外れている）。
  // その間に残りも次々に閉じないよう、このプールで閉じたばかりの間は、線を超えただけでは閉じない
  let closedAt = -Infinity;
  let restUntil = -Infinity;
  let blindUntil = -Infinity;
  let asking = false; // 聞くのは、このプールで同時に 1 本まで（枠をまとめて塞がない）
  let last: Waited | null = null;
  let read: Read | undefined;
  const ask = async (run: Run, bySize: boolean): Promise<void> => {
    const asked = run({
      text: bySize ? BY_SIZE[o.schema ?? "app"] : BY_AGE,
      values: [
        o.maxBytes,
        o.maxBytes * HARD,
        o.maxAgeMs / 1000,
        APART_S,
        now() - closedAt >= APART_S * 1000,
        (bySize ? (o.unreadMs ?? UNREAD_MS) : o.maxAgeMs) / 1000, // 読めない時は、長さの線だけ
      ],
      query_timeout: PG_NEVER_MS,
    });
    const { answer, waited } = answerWithin(asked, planMs, { now, wall });
    last = waited;
    await answer;
    read = ((await asked) as { rows?: Read[] } | undefined)?.rows?.[0];
  };
  /** 記録の行に足す字。文の中身・人の情報は出さない。
   *  plan＝待つ予定・took＝進むだけの時計・wall＝壁の時計・paused＝途中でこちらが止まっていた・
   *  age＝接続の年・idle＝借りられる前に休んでいた長さ・busy＝聞き始めに仕事をしていた要求の数（すべて ms か数） */
  const facts = (k: Known, busy: number | undefined): string => {
    const n = (v: number): number => Math.round(v);
    return [
      `pool=${name}`,
      `plan=${planMs}`,
      `took=${n(last?.tookMs ?? 0)}`,
      `wall=${n(last?.wallMs ?? 0)}`,
      `paused=${last?.paused ? 1 : 0}`,
      `age=${n(wall() - k.bornAt)}`,
      `idle=${n(k.idleMs)}`,
      `busy=${busy ?? "-"}`,
    ].join(" ");
  };
  /** 大きさで聞く。読めない役・関数が無い時は、しばらく長さだけで聞く */
  const askOnce = async (run: Run): Promise<void> => {
    if (now() < blindUntil) return ask(run, false);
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
    const k = known.get(client);
    if (!k) return undefined;
    const busy = o.requests?.();
    // 閉じた知らせは client の error にも来る。受け手が無いと process ごと落ちるので、捨てる接続には付けたままにする
    const onError = () => undefined;
    client.on("error", onError);
    asking = true;
    try {
      await askOnce(k.run);
      client.removeListener("error", onError);
      if (last?.paused) console.warn(`[db-limit] こちらが止まっていたので待ち直し、答えを受け取った ${facts(k, busy)}`);
      else if ((last?.tookMs ?? 0) >= SLOW_MS)
        console.warn(`[db-limit] 大きさを聞くのに時間がかかった ${facts(k, busy)}${readFacts(read)}`);
      return undefined;
    } catch (e) {
      if (codeOf(e) === "57P01" || /connection terminated/i.test((e as Error).message)) {
        closedAt = now();
        console.warn(
          `[db-limit] 線を超えた接続を閉じた。次は新しい接続で答える（しばらく読んでいない接続を、読まずに閉じた時も） ${facts(k, busy)}`,
        );
      } else {
        restUntil = now() + REST_MS;
        console.warn(
          `[db-limit] 接続の大きさを聞けなかったので捨て、しばらく聞かない（${codeOf(e) || (e as Error).message}） ${facts(k, busy)}`,
        );
      }
      return e instanceof Error ? e : new Error(String(e));
    } finally {
      asking = false;
      last = null;
      read = undefined;
    }
  };
  return {
    watch: (client) => {
      const k = known.get(client);
      if (k) known.set(client, { ...k, idleMs: k.returnedAt === null ? 0 : wall() - k.returnedAt });
      else
        known.set(client, {
          run: client.query.bind(client) as unknown as Run,
          bornAt: wall(),
          returnedAt: null,
          idleMs: 0,
        });
    },
    due: (client) => {
      const k = known.get(client);
      if (k) known.set(client, { ...k, returnedAt: wall() });
      const working = (o.requests?.() ?? 1) > 0;
      return working && idle(client) && !asking && now() >= restUntil && random() * every < 1;
    },
    check,
  };
}
