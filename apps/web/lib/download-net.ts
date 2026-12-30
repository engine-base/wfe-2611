// 置き場のファイルを、画面の中で見せる・保存するために受け取る 1 つの道（K-2066）。上げる側の upload-net.ts と対。
//   Kaname の口へ「ここから先」（Range: bytes=N-）を頼み、返った部分をつないで blob にする。1 回の大きさは口が決める（画面は数を持たない）。小さい物は 1 回で終わる。
//   置き場の住所へは行かない：Range を付けた頼みに口は 302 を返さない。だから置き場の住所を CSP に足さなくてよい。
//   宛先はいつも Kaname の口（apiBase）。口が返した住所からは道と問い合わせだけを使う（関門 C1 の例外 X-010 の「宛先は apiBase() だけ」のまま）。
//   切れた・混み合った・置き場が落ちた時は、その部分だけを少し待ってやり直す。住所の期限が切れたら renew で取り直し、続きから受け取る
import { apiBase } from "@/lib/api/client";

export type DownloadFault = "refused" | "big" | "broken";
export class DownloadError extends Error {
  constructor(
    readonly kind: DownloadFault,
    /** 口の答えの番号（答えが無ければ 0） */
    readonly status: number,
    readonly code: string | null = null,
    /** 口の訳（無ければ空） */
    message = "",
  ) {
    super(message);
  }
}
export interface FileSource {
  /** 口が返した期限つきの住所、または口の道（/api/…） */
  url: string;
  headers?: Record<string, string>;
  /** 住所の期限が切れた時に、新しい住所を取る。取れなければ null */
  renew?: () => Promise<string | null>;
}
export interface ReadOptions {
  signal?: AbortSignal | undefined;
  /** 受け取り終えた割合（0〜1）。1 回で終わる物では呼ばない */
  onProgress?: ((rate: number) => void) | undefined;
  /** 手元に持ってよい大きさ（バイト）。2 回以上に分かれる物だけ聞く。null なら決めない */
  limit?: (() => Promise<number | null>) | undefined;
}
export interface Downloaded {
  blob: Blob;
  /** 口が付けた名前（保存する時の名前） */
  name: string | null;
}

const TRIES = 3;
const WAIT_MS = 400;
const again = (status: number): boolean => status === 408 || status === 429 || status >= 500;

/** 口が返した住所 → 口の道と問い合わせ */
export function pathOf(url: string): string {
  const u = new URL(url, "https://kaname.invalid");
  return u.pathname + u.search;
}
export function nameOf(disposition: string | null): string | null {
  const m = /filename\*=UTF-8''([^;]+)/.exec(disposition ?? "");
  try {
    return m ? decodeURIComponent(m[1]!) : null;
  } catch {
    return null;
  }
}
/** やり直す前に待つ。待っている間に止められたら例外 */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((ok, ng) => {
    const stop = (): void => {
      clearTimeout(t);
      ng(signal?.reason);
    };
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      ok();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

interface Got {
  res: Response;
  blob: Blob;
  /** 部分の場所。全体が 1 回で返った時は null */
  at: { from: number; to: number; size: number } | null;
}
function placeOf(res: Response): Got["at"] {
  if (res.status !== 206) return null;
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get("content-range") ?? "");
  if (!m) throw new DownloadError("broken", res.status);
  return { from: Number(m[1]), to: Number(m[2]), size: Number(m[3]) };
}
/** 1 回分。体を読む途中で切れた時も失敗にする */
async function readOnce(path: string, from: number, src: FileSource, signal?: AbortSignal): Promise<Got> {
  const res = await fetch(`${apiBase()}${path}`, {
    headers: { ...src.headers, range: `bytes=${from}-` },
    redirect: "error", // 置き場へ送られたら CSP に止められるので、付いて行かない
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { code?: unknown; message?: unknown };
    throw new DownloadError(
      "refused",
      res.status,
      typeof j.code === "string" ? j.code : null,
      typeof j.message === "string" ? j.message : "",
    );
  }
  const at = placeOf(res);
  const blob = await res.blob();
  if (at && (at.from !== from || blob.size !== at.to - at.from + 1)) throw new DownloadError("broken", res.status);
  return { res, blob, at };
}
async function readPart(path: string, from: number, src: FileSource, signal?: AbortSignal): Promise<Got> {
  for (let n = 1; ; n++) {
    signal?.throwIfAborted();
    try {
      return await readOnce(path, from, src, signal);
    } catch (e) {
      signal?.throwIfAborted();
      const refused = e instanceof DownloadError && e.kind === "refused";
      if (refused && !again(e.status)) throw e;
      if (n >= TRIES) throw e instanceof DownloadError ? e : new DownloadError("broken", 0);
      await wait(WAIT_MS * 2 ** (n - 1), signal);
    }
  }
}

/** ファイルを 1 つ受け取る。断られた・大きすぎる・受け取れない時は DownloadError、止めた時は signal の例外 */
export async function readFile(src: FileSource, o: ReadOptions = {}): Promise<Downloaded> {
  const { signal } = o;
  let path = pathOf(src.url);
  let renewedAt = -1; // 同じ所で 2 度は取り直さない
  let parts: Blob[] = [];
  let first: Response | null = null;
  let size = 0;
  for (let from = 0; ;) {
    let got: Got;
    try {
      got = await readPart(path, from, src, signal);
    } catch (e) {
      const expired = e instanceof DownloadError && e.status === 403 && src.renew && renewedAt !== from;
      const next = expired ? await src.renew!() : null;
      if (!next) throw e;
      renewedAt = from;
      path = pathOf(next);
      continue;
    }
    const { res, blob, at } = got;
    if (!at) return { blob, name: nameOf(res.headers.get("content-disposition")) };
    // 途中で別の物に替わったら、混ぜずにやめる
    if (first && (at.size !== size || res.headers.get("etag") !== first.headers.get("etag")))
      throw new DownloadError("broken", res.status);
    first ??= res;
    size = at.size;
    parts = [...parts, blob];
    from = at.to + 1;
    if (from >= size) break;
    if (parts.length === 1) {
      const max = (await o.limit?.()) ?? null;
      if (max !== null && size > max) throw new DownloadError("big", res.status);
    }
    o.onProgress?.(from / size);
  }
  return {
    blob: new Blob(parts, { type: first.headers.get("content-type") ?? "application/octet-stream" }),
    name: nameOf(first.headers.get("content-disposition")),
  };
}
