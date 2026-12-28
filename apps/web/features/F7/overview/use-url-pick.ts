"use client";
// 見え方の選び（カレンダーの並べる日付・月か週か・見ている日、ガントのまとめ方）を URL に残す（K-2056・D-212）。
//   検索条件の帯の欄（useUrlExtra・BAND_KEYS）とは別の欄。口へは送らず、帯・グループ・窓の欄には触らない。
//   手元に持つ値で描き、URL は replaceState で追いかける（続けて押しても 1 つも落とさない）。外から URL が替わったら（タブ・戻る）その値に合わせる。
//   既定の値の欄は URL から外す（今までのリンクと同じ字のまま）。形の外の値は parse が既定に落とす
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

export type UrlPick = Readonly<Record<string, string>>;

/** keys の欄を parse した値と、替える関数。next に無い欄・空の欄は URL から外す。keys と parse は部品の外に置いた同じ物を渡す */
export function useUrlPick<T>(
  keys: readonly string[],
  parse: (raw: UrlPick) => T,
  format: (value: T) => UrlPick,
): [T, (next: T) => void] {
  const params = useSearchParams();
  const sig = keys.map((k) => `${k}=${encodeURIComponent(params.get(k) ?? "")}`).join("&");
  const read = (s: string): T => parse(Object.fromEntries(new URLSearchParams(s)));
  const [held, setHeld] = useState(() => ({ sig, value: read(sig) }));
  if (held.sig !== sig) setHeld({ sig, value: read(sig) });
  const set = useCallback(
    (next: T) => {
      setHeld((h) => ({ ...h, value: next }));
      const out = format(next);
      const u = new URL(window.location.href);
      for (const k of keys) {
        if (out[k]) u.searchParams.set(k, out[k]);
        else u.searchParams.delete(k);
      }
      window.history.replaceState(null, "", `${u.pathname}${u.search}`);
    },
    [keys, format],
  );
  return [held.sig === sig ? held.value : read(sig), set];
}
