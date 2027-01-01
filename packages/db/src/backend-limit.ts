// DB の側の接続（裏の接続）が太り続けないようにする上限（K-2072）。プール（pool.ts）だけが使う。
//   Postgres は、使った関数・表・文の組み立てを接続ごとに覚え、接続が閉じるまで手放さない（discard でも減らない）。
//   束ね役（transaction mode）の裏の接続は、使われ続ける間は閉じないので、使った機能の種類の分だけ太ったままになる。
//   そこで、使った数（プールから借りて返した回数）が線に届いた裏の接続を、仕事を終えて返す時に、自分で閉じさせる。
//   大きさは読まない：読む関数は、その接続の記憶の塊と空きの並びを全部たどる（Postgres の AllocSetStats）。staging では 3 MB の
//   接続でも 118〜539 ms、時々 1 秒を超えた（2027-01-01 の E2E #18）。だから上限は大きさでなく、太る元の「使った数」に掛ける。
//   数は裏の接続の設定（kaname.uses）に置く：束ね役は裏の接続を替えるので、口の側では、どの裏の接続を何回使ったか分からない。
//   返すたびには書かず、平均 every 回に 1 回、その間に返した数をまとめて、その時に当たった裏の接続へ足す。
//   足すのと閉じるのは 1 つの文でする：束ね役は文ごとに別の裏の接続へ当てうるので、分けると別の接続を閉じる。
//   人の仕事には当たらない：取引が終わって答えも受け取った後の、どの取引も載っていない接続だけが流す。
import { performance } from "node:perf_hooks";
import type pg from "pg";

export interface BackendLimit {
  /** 使った数の線（借りて返した回数）。届いたら閉じる */
  maxUses: number;
  /** 作ってからの長さの線（ms）。使った数に出ない溜まりもここで切る */
  maxAgeMs: number;
  /** 記録の行に出すプールの名前（既定 app） */
  name?: "app" | "auth";
  /** 何回返すごとに 1 回聞くか（平均。聞かなかった回の数は次に聞く時に足す。毎回くじを引くので、関数の実体が入れ替わっても、同時にも偏らない） */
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
/** 答えは来たが、これより長くかかった時は記録に残す（DB か束ね役が詰まっている印） */
const SLOW_MS = 250;
/** 線のこの倍を超えたら、ほかの接続が作り直した直後でも待たずに閉じる */
const HARD = 1.5;
/** 同じ役の別の接続ができてからこの秒数は閉じない（全部が同時に閉じて、つなぎ直しで詰まらないように） */
const APART_S = 1;
/** 同じ瞬間に聞いた接続のうち、閉じてよいのは役ごとに 1 本だけにする鍵（取引の鍵なので、文が終われば外れる） */
const LOCK = 2072;

/** $1 足す数・$2 使った数の線・$3 待たずに閉じる線・$4 長さの線（秒）・$5 間をあける秒数・$6 線を超えただけの物を今閉じてよいか。
 *  閉じる時は答えの代わりに切断（57P01）が届く。閉じない時は、足した数を裏の接続に残す（取引が終わっても残る形） */
const CLOSE_SQL = `with act as materialized (
  select pid, usesysid, backend_start from pg_stat_get_activity(null)
), me as materialized (
  select a.pid, a.usesysid, a.backend_start < clock_timestamp() - make_interval(secs => $4::float8) as aged,
    coalesce(nullif(current_setting('kaname.uses', true), '')::float8, 0) + $1::float8 as uses
  from act a where a.pid = pg_backend_pid()
)
select case
  when me.uses >= $3::float8
    or ($6::boolean and (me.aged or me.uses >= $2::float8)
      and not exists (select 1 from act o where o.usesysid = me.usesysid and o.pid <> me.pid
        and o.backend_start > clock_timestamp() - make_interval(secs => $5::float8))
      and pg_try_advisory_xact_lock(${LOCK}, me.usesysid::int))
  then pg_terminate_backend(me.pid)
  else set_config('kaname.uses', me.uses::text, false) is null end as closing, me.uses
from me`;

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
interface Answer {
  uses: number;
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

export interface BackendLimiter {
  /** 貸す時：数える・見張る包みを掛ける前の query を覚える（この文は、要求の文の数に足さない） */
  watch: (client: pg.PoolClient) => void;
  /** 返す時：使った数を 1 つ数え、今回聞くかを答える。取引が開いたままの接続では聞かない */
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
  const name = o.name ?? "app";
  // DB の側の「間をあける」は、閉じてから次がつながるまでの隙間を見られない（新しい接続がまだ無く、鍵も外れている）。
  // その間に残りも次々に閉じないよう、このプールで閉じたばかりの間は、線を超えただけでは閉じない
  let closedAt = -Infinity;
  let restUntil = -Infinity;
  let pending = 0; // 返したのに、まだどの裏の接続にも足していない数。休んでいる間の分も残る
  let asking = false; // 聞くのは、このプールで同時に 1 本まで（枠をまとめて塞がない）
  let last: Waited | null = null;
  let got: Answer | undefined;
  const ask = async (run: Run, uses: number): Promise<void> => {
    const asked = run({
      text: CLOSE_SQL,
      values: [uses, o.maxUses, o.maxUses * HARD, o.maxAgeMs / 1000, APART_S, now() - closedAt >= APART_S * 1000],
      query_timeout: PG_NEVER_MS,
    });
    const { answer, waited } = answerWithin(asked, planMs, { now, wall });
    last = waited;
    await answer;
    got = ((await asked) as { rows?: Answer[] } | undefined)?.rows?.[0];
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
  const check = async (client: pg.PoolClient): Promise<Error | undefined> => {
    const k = known.get(client);
    if (!k) return undefined;
    const busy = o.requests?.();
    // 閉じた知らせは client の error にも来る。受け手が無いと process ごと落ちるので、捨てる接続には付けたままにする
    const onError = () => undefined;
    client.on("error", onError);
    asking = true;
    const uses = pending;
    pending = 0;
    try {
      await ask(k.run, uses);
      client.removeListener("error", onError);
      if (last?.paused) console.warn(`[db-limit] こちらが止まっていたので待ち直し、答えを受け取った ${facts(k, busy)}`);
      else if ((last?.tookMs ?? 0) >= SLOW_MS)
        console.warn(`[db-limit] 接続の上限を聞くのに時間がかかった ${facts(k, busy)} uses=${got?.uses ?? "-"}`);
      return undefined;
    } catch (e) {
      if (codeOf(e) === "57P01" || /connection terminated/i.test((e as Error).message)) {
        closedAt = now();
        console.warn(`[db-limit] 線を超えた接続を閉じた。次は新しい接続で答える ${facts(k, busy)}`);
      } else {
        pending += uses; // 足せたか分からないので持ち越す（数えすぎる側に倒す）
        restUntil = now() + REST_MS;
        console.warn(
          `[db-limit] 接続の上限を聞けなかったので捨て、しばらく聞かない（${codeOf(e) || (e as Error).message}） ${facts(k, busy)}`,
        );
      }
      return e instanceof Error ? e : new Error(String(e));
    } finally {
      asking = false;
      last = null;
      got = undefined;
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
      pending += 1;
      const working = (o.requests?.() ?? 1) > 0;
      return working && idle(client) && !asking && now() >= restUntil && random() * every < 1;
    },
    check,
  };
}
