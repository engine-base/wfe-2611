// 運営が用意する AI（API）の枠を使い切って止まった時の動き（K-2042・D-202）。
//   口は AI を呼ばずに 409 E-LIM-004 と行き先（href）を返す。画面は、書きかけの字を残してから、使う AI を選ぶ画面へ 1 回だけ移す。
//   行き先は決まった 2 つ（管理者は /settings/llm・それ以外は /account/ai-link）だけを受ける。ほかの字が来たら移さない（いつもの断りを出す）。
//   残した字は、同じ所を次に開いた時に欄へ 1 回だけ戻す。タブの中の置き場（sessionStorage）に置く：
//   ChatGPT の連携は外の画面へ出て戻るので、頁の中の値では消える。ログアウトとログイン切れでは lib/api/client の clearDraftCopies が消す
import type { CallErr } from "@/lib/api/call";
import { DRAFT_COPY_PREFIX } from "@/lib/api/client";

const CODE = "E-LIM-004";
/** 移った先が「枠切れで移されて来た」と分かる印 */
const FROM = "from";
const QUOTA = "quota";
const PLACES = new Set(["/settings/llm", "/account/ai-link"]);
/** 前の形の写しの鍵（"kaname.ticket-draft:"・開いた時に消される）と重ならない形にする */
const KEPT = `${DRAFT_COPY_PREFIX}.talk.`;

/** 使う AI を選ぶ画面の頭に出す、来た訳（管理者でない人） */
export const QUOTA_MEMBER_NOTE = "今月の会社の AI の枠を使い切ったので、続けるには自分の AI をつないでください";

/** 運営の API の枠切れなら移る先。違う断り・知らない行き先なら null */
export function quotaHref(e: Pick<CallErr, "status" | "code" | "body">): string | null {
  if (e.status !== 409 || e.code !== CODE) return null;
  const href = e.body["href"];
  if (typeof href !== "string") return null;
  const [path, query = ""] = href.split("?");
  return path && PLACES.has(path) && isFromQuota(new URLSearchParams(query)) ? `${path}?${FROM}=${QUOTA}` : null;
}

/** 枠切れで移されて来たか（道の印） */
export const isFromQuota = (params: { get: (name: string) => string | null }): boolean => params.get(FROM) === QUOTA;

/** 書きかけの字を残す（place＝どの書く欄か） */
export function keepWords(place: string, text: string): void {
  if (text.trim() === "") return;
  try {
    window.sessionStorage.setItem(KEPT + place, text);
  } catch {
    /* 置き場が使えない窓（非公開など）。移った後に戻せないだけで、止まる動きは同じ */
  }
}

/** 残した字を 1 回だけ取り出す（取り出したら消す）。無ければ空 */
export function takeWords(place: string): string {
  try {
    const text = window.sessionStorage.getItem(KEPT + place);
    if (text !== null) window.sessionStorage.removeItem(KEPT + place);
    return text ?? "";
  } catch {
    return "";
  }
}
