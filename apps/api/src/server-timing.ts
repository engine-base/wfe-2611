// 口の答えの Server-Timing（K-237・調べ .ticket-flow/perf-research.md の A-4）。
//   要求ごとに DB の数え器（@kaname/db/pool の withDbCount）を始め、答えに DB にかかった時間（ms）と流した文の数を書く。
//   文の中身・表の名前は出さない。手元の試験（K237-API-002）と staging の測り（scripts/ci/staging_perf.py）がこれを読む。
import type { MiddlewareHandler } from "hono";
import { withDbCount, type DbCount } from "@kaname/db/pool";

export const SERVER_TIMING = "Server-Timing";

export function serverTimingValue(count: DbCount): string {
  return `db;dur=${count.ms.toFixed(1)}, q;desc="statements";dur=${count.statements}`;
}

/** 認証の口（Better Auth の部品・auth-ext・契約の /api/v1/auth/*）。ログイン・登録・再設定・招待・2 段階の確かめの答えは、
 *  ログイン中でも成功でも付けない（登録の有無で文の数が変わる・Q の指摘 1・PM の決め） */
const AUTH_PATHS = /^\/api\/(auth|auth-ext|v1\/auth)(\/|$)/;
/** 認証の口の中で、ログインの要る読むだけの口（自分の情報）。セッションがあれば付ける */
const AUTH_SESSION_READS: readonly string[] = ["/api/auth-ext/me"];
/** セッションの無い要求でも付けてよい道（中身も文も、誰が呼んでも同じ。staging の測りが読む）。
 *  PM に確かめ中（K-237）：空にすれば「セッションのある答えだけ」になる */
export const PUBLIC_TIMING_PATHS: readonly string[] = ["/health", "/api/v1/auth/terms/current"];

/** 付けるか：上の誰でも同じ道の GET か、画面のログインのセッション（Better Auth の getSession）が解けて 401 でない答えで、認証の口でない物。
 *  PC（Bridge）の印で解けた要求には付けない（印は getSession を通らない） */
export function shouldTime(path: string, method: string, status: number, count: DbCount): boolean {
  if (method === "GET" && PUBLIC_TIMING_PATHS.includes(path)) return true;
  if (AUTH_PATHS.test(path) && !(method === "GET" && AUTH_SESSION_READS.includes(path))) return false;
  return count.session === true && status !== 401;
}

/** 遅い待ちとして記録に残す下限（ms・K-2072）。staging で口が 10〜29 秒待たされた回があり、何を待ったかが記録に無かった */
export const SLOW_WAIT_MS = 3_000;

/** 記録に出してよい道の字：小文字の英字だけの言葉（と v1）。id・手がかりは「:x」に置き換える */
const PLAIN_SEGMENT = /^(?:v\d|[a-z]+(?:[-_][a-z]+)*)$/;
export const plainPath = (path: string): string =>
  path
    .split("/")
    .map((s) => (s === "" || PLAIN_SEGMENT.test(s) ? s : ":x"))
    .join("/");

/** DB を長く待った要求の 1 行（待っていなければ null）。文の中身・id・人の情報は出さない。
 *  wait＝接続を借りるまで・db＝文の答え・slowest＝いちばん長い 1 文・fresh＝それが新しい接続の最初の文か・
 *  begin＝取引を始めた文の最長（長ければ束ね役の順番待ち）・inside＝取引の中の文の最長（長ければ DB の側が遅い）・
 *  alone＝取引を使わない 1 本だけの文の最長（順番待ちと文の仕事の両方を含む） */
export function slowWaitLine(method: string, path: string, status: number, count: DbCount): string | null {
  const wait = count.waitMs ?? 0;
  if (wait + count.ms < SLOW_WAIT_MS) return null;
  const n = (v: number) => Math.round(v);
  return `[slow-db] ${method} ${plainPath(path)} ${status} wait=${n(wait)} db=${n(count.ms)} statements=${count.statements} slowest=${n(count.slowestMs ?? 0)} fresh=${count.slowestFresh === true} begin=${n(count.beginMs ?? 0)} inside=${n(count.insideMs ?? 0)} alone=${n(count.aloneMs ?? 0)}`;
}

/** 起動を長く待った時の 1 行（待っていなければ null）。確認ごとの時間（名前と ms だけ） */
export function slowBootLine(totalMs: number, ms: Readonly<Record<string, number>> | undefined): string | null {
  if (totalMs < SLOW_WAIT_MS) return null;
  const parts = Object.entries(ms ?? {}).map(([k, v]) => `${k}=${v}`);
  return [`[slow-boot] total=${Math.round(totalMs)}`, ...parts].join(" ");
}

/** createApp の最初の middleware。数え器は全部の要求で始め、頭は shouldTime の答えにだけ付ける */
export function serverTiming(): MiddlewareHandler {
  return async (c, next) => {
    const count: DbCount = { statements: 0, ms: 0 };
    await withDbCount(count, () => next());
    const slow = slowWaitLine(c.req.method, c.req.path, c.res.status, count);
    if (slow) console.warn(slow);
    if (!shouldTime(c.req.path, c.req.method, c.res.status, count)) return;
    const value = serverTimingValue(count);
    try {
      c.res.headers.set(SERVER_TIMING, value);
    } catch {
      // 頭を変えられない答え（外から受け取った Response）は写して付け直す
      c.res = new Response(c.res.body, c.res);
      c.res.headers.set(SERVER_TIMING, value);
    }
  };
}

/** 組み立て（関数の実体が立った後の起動）を待ったとみなす下限（ms）。温まった実体の待ちは 0 に近い */
const BOOT_WAIT_MIN_MS = 1;

/** 組み立てを待った要求の答えに、待った時間を足す（boot;dur・K-1670）。db;dur は口の中の文だけを数えるので、起動の待ちはこれが無いと見えない。
 *  Server-Timing が付いた答え（shouldTime が通した物）にだけ足す。付いていない答えには何も出さない */
export function withBootTiming(res: Response, bootMs: number): Response {
  const now = res.headers.get(SERVER_TIMING);
  if (now === null || bootMs < BOOT_WAIT_MIN_MS) return res;
  const value = `${now}, boot;dur=${bootMs.toFixed(1)}`;
  try {
    res.headers.set(SERVER_TIMING, value);
    return res;
  } catch {
    const copy = new Response(res.body, res);
    copy.headers.set(SERVER_TIMING, value);
    return copy;
  }
}
