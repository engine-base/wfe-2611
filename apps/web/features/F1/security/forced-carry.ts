// 付けるまで進めない形の答えの引き継ぎ（K-2072）。外枠（ShellHost）は「外枠なし」に替わる時に頁を作り直すので、
//   作り直した頁は読んだばかりの答えを失い、読み込み中に戻って getMySecurity をもう 1 回呼んでいた。
//   描けた答えだけを、同じログインの印の間だけ渡す（描けない答えを渡すと、エラーの画面の［もう一度］が同じ所で落ち続ける）。
//   この形を抜ける道（付け終わり・ログアウト）はどれも文書ごと開き直すので、ここの値は残らない
import { getToken } from "@/lib/api/client";
import type { MySecurityAnswer } from "./to-state";

let kept: { token: string; sec: MySecurityAnswer } | null = null;

/** 作り直される前の頁が描けた「付けるまで進めない」の答え。無い・印が替わったなら null */
export const carriedForced = (): MySecurityAnswer | null => (kept && kept.token === getToken() ? kept.sec : null);

/** 描けた答えを残す。付けるまで進めない形でなくなったら捨てる */
export function carryForced(sec: MySecurityAnswer): void {
  const token = getToken();
  kept = sec.mfa_pending === true && token ? { token, sec } : null;
}
