// 置き場の物の答え（K-2063・K-2066）。期限つき URL の受け口（/files/:ref）と、成果物を保存する口が同じ形で返す。
//   種類・名前・守りの頭は関門 C4 が決める（上げた人の言い分のまま返さない）
//   関数の答えに載らない大きさは、置き場の期限つき URL へ送る（302）。Range の頼みには、その部分だけを返す（206）
import type { Opened } from "@kaname/storage";

export function fileAnswer(v: Opened): Response {
  if ("redirect" in v) return new Response(null, { status: 302, headers: { location: v.redirect } });
  if ("outside" in v) return new Response(null, { status: 416, headers: { "content-range": `bytes */${v.outside}` } });
  return new Response(v.body as unknown as BodyInit, {
    status: v.partial ? 206 : 200,
    headers: { ...v.headers, "content-length": String(v.body.byteLength) },
  });
}
