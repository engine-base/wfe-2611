// 問い合わせの添付（K-953）・ナレッジのファイル（K-2034）・DPA の雛形（K-2063）・チケットや会話に付けるファイル（K-2066）を上げる口：Kaname の口（uploadInquiryAttachment・uploadKnowledgeFile・startOpsDpaUpload）が返した URL にだけ送る。
//   upload_url＝関門 C4 が大きさと種類を署名した Kaname の受け口・done_url＝Kaname の上げ終わりの受け口（1 回だけの印つき）。どちらも CSP の connect-src の中。
//   外へ出る口（fetch）は関門 C1 の例外 X-010（apps/web/lib）の中に置き、宛先は Kaname が返した URL だけ（net_boundary の allow・G16b）
export interface UploadTarget {
  id: string;
  upload_url: string;
  done_url: string;
}
type PutTarget = Pick<UploadTarget, "upload_url">;

/** ファイルの種類。ブラウザが種類を知らない物は空の字になるので、決まった字にする（上げ先を求める時と置く時で同じ字を使う＝署名と合う） */
export const contentTypeOf = (file: File): string => file.type || "application/octet-stream";

/** 1 回に送る大きさ：口が upload_url の chunk に載せた値。無ければ 0（分けない） */
function chunkOf(t: PutTarget): number {
  const n = Number(new URLSearchParams(t.upload_url.split("?")[1] ?? "").get("chunk"));
  return Number.isInteger(n) && n > 0 ? n : 0;
}
/** 同じ受け口の、n 番目の部分の上げ先（住所は変えず、番号だけを足す） */
const partTarget = (t: PutTarget, n: number, of: number): PutTarget => ({
  upload_url: `${t.upload_url}&part=${n}&parts=${of}`,
});

function putOnce(t: PutTarget, body: Blob, type: string, signal?: AbortSignal): Promise<Response> {
  return fetch(t.upload_url, {
    method: "PUT",
    body,
    headers: { "content-type": type },
    ...(signal ? { signal } : {}),
  });
}

/** 署名つきの上げ先へファイルを PUT する。関数の体の上限を超えないよう、大きい物は分けて順に送る（K-2063）。
 *  答えは最後の 1 回の物。途中で断られたらそこで止めて、その答えを返す。signal で途中で止められる。
 *  onSent には、部分を 1 つ置くたびに、置き終えた大きさ（バイト）を渡す（分けない物では呼ばない） */
export async function putSignedUpload(
  t: PutTarget,
  file: File,
  signal?: AbortSignal,
  onSent?: (bytes: number) => void,
): Promise<Response> {
  const type = contentTypeOf(file);
  const chunk = chunkOf(t);
  if (!chunk || file.size <= chunk) return putOnce(t, file, type, signal);
  const of = Math.ceil(file.size / chunk);
  let last: Response | null = null;
  for (let n = 1; n <= of; n++) {
    signal?.throwIfAborted();
    last = await putOnce(partTarget(t, n, of), file.slice((n - 1) * chunk, n * chunk), type, signal);
    if (!last.ok) return last;
    onSent?.(Math.min(n * chunk, file.size));
  }
  return last!;
}

/** Kaname の上げ終わりの受け口へ知らせる */
export function postUploadDone(t: Pick<UploadTarget, "done_url">, signal?: AbortSignal): Promise<Response> {
  return fetch(t.done_url, { method: "POST", ...(signal ? { signal } : {}) });
}
