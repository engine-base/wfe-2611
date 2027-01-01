// Vercel の関数の入口（D-097）。段階 1 は画面も API も Vercel（画面とは別のプロジェクト・API は独立のまま・D-043.3）。
// 起動時の存在確認（G-11）は関数の実体が立ったときに 1 回だけ流し、結果を覚えて使い回す。落ちたら覚えず、次の要求でやり直す
// （黙って 502 にしない：存在確認に落ちている間は 503 と理由を返す）。
// DB の本数は関数 1 つにつき 業務 3・認証 2（関数は同時にいくつも立つ・G-16）。
import { getRequestListener } from "@hono/node-server";
import { loadConfig, StartupFailed } from "@kaname/config";
import { poolsAsking, poolsSettled } from "@kaname/db/pool";
import { bootApi, type Booted } from "./server.js";
import { edgeRequest } from "./edge.js";
import { preflightOf } from "./cors.js";
import { keepAlive } from "./features/F1/password-reset/after-reply.js";
import { withBootTiming } from "./server-timing.js";

/** 口の答えを配り先や途中に貯めさせない頭（K-262。app.ts の答えと同じ） */
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const VERCEL_POOL = { app: 3, auth: 2 } as const;

export interface OpenRequests {
  /** 仕事をしている要求の数（答えができた後の要求は数えない） */
  working: () => number;
  /** 要求 1 つを最後まで見る。関数が止まる前に、接続の大きさを聞いている分を必ず終える（K-2072） */
  run: <T>(work: () => Promise<T>) => Promise<T>;
}

/** 聞いている分を waitUntil に渡す。渡せなければ false（大きさを聞くのは付け足しの仕事なので、ここの失敗を要求の答えに移さない） */
function handOver(): boolean {
  try {
    const keep = keepAlive();
    keep?.(poolsSettled());
    return keep !== null;
  } catch (e) {
    console.warn("[api] 接続の大きさを聞いている分を waitUntil に渡せない。聞き終えてから返す:", (e as Error).message);
    return false;
  }
}

/** 関数は、開いている要求が 1 つも無くなると止まる。だから (1) 仕事をしている要求がある間だけ聞き、
 *  (2) 聞いている分が残っていれば、Vercel の waitUntil に渡して、答えは待たせずに返す。関数は渡した分が終わるまで止まらない。
 *  waitUntil が無い置き場では、最後に残った要求が聞いている分を待ってから返す（ほかの要求が残っていれば、その要求に任せる） */
export function openRequests(): OpenRequests {
  let working = 0;
  let open = 0;
  return {
    working: () => working,
    run: async (work) => {
      working += 1;
      open += 1;
      try {
        return await work();
      } finally {
        working -= 1;
        if (poolsAsking() && !handOver()) while (open === 1 && poolsAsking()) await poolsSettled();
        open -= 1;
      }
    },
  };
}

/** 組み立てを 1 回だけ（同時に来た要求は同じ組み立てを待つ）。失敗は覚えない */
export function lazyBoot(boot: () => Promise<Booted>): () => Promise<Booted> {
  let booting: Promise<Booted> | null = null;
  return () => {
    booting ??= boot().catch((e: unknown) => {
      booting = null;
      throw e;
    });
    return booting;
  };
}

/** 要求を組み立て済みの API に渡す。組み立てに落ちたら 503（理由つき）。
 *  渡す前に口の入口の置き換え（edge.ts）を通す。secret（KANAME_EDGE_SECRET）が無ければ、写した頭を消すだけ（K-262）。
 *  origins（画面の出どころ）があれば、許可の問い合わせ（OPTIONS）は組み立てを待たずに答える（K-1670）：画面は別の出どころから呼ぶので、
 *  1 つの読みが OPTIONS と本体の 2 往復になり、どちらも立ったばかりの実体に当たると組み立てを 2 回待っていた。
 *  待たない間も組み立ては始めておく（すぐ後に来る本体の要求の待ちを短くする）。落ちたらログに出し、本体の要求がやり直して 503 と理由を返す */
export function vercelFetch(
  booted: () => Promise<Booted>,
  secret?: string,
  origins: readonly string[] = [],
  requests: OpenRequests = openRequests(),
): (req: Request) => Promise<Response> {
  const preflight = preflightOf(origins);
  const reply = async (req: Request): Promise<Response> => {
    const t0 = performance.now();
    let b: Booted;
    try {
      b = await booted();
    } catch (e) {
      console.error("[api] 起動しない:", (e as Error).message);
      // 理由は落ちた確認の名前だけ（"secrets:vault=error"）。値や接続先は出さない（D-101.4：黙って落ちない・何が無いかは分かる）
      const reason = e instanceof StartupFailed ? e.failed : ["startup"];
      return Response.json(
        {
          code: "STARTUP_FAILED",
          message: "いまサービスを始められません。少し待ってからもう一度試してください",
          reason,
        },
        { status: 503, headers: NO_STORE },
      );
    }
    const bootMs = performance.now() - t0;
    const res = await b.app.fetch(edgeRequest(req, secret));
    return withBootTiming(res, bootMs);
  };
  return async (req) => {
    const allowed = preflight(req);
    if (allowed) {
      booted().catch((e: unknown) => console.error("[api] 起動しない（先に始めた組み立て）:", (e as Error).message));
      return allowed;
    }
    return requests.run(() => reply(req));
  };
}

// 秘密は設定から読む（起動に要る値が無ければ 503 の道で理由を返すので、ここでは投げない）
const entry = ((): { secret?: string | undefined; origins: readonly string[] } => {
  try {
    const c = loadConfig();
    return { secret: c.edgeSecret, origins: c.webOrigins };
  } catch {
    return { origins: [] };
  }
})();
const requests = openRequests();
export default getRequestListener(
  vercelFetch(
    lazyBoot(() => bootApi(loadConfig(), { poolMax: VERCEL_POOL, requests: requests.working })),
    entry.secret,
    entry.origins,
    requests,
  ),
);
