"use client";
// 運営：会社ごとの AI の使用量の上限を変えた記録の、下見の間だけの置き場（K-2012・決める人 2026-12-27
//   「この上限を変えるってところは、ちゃんとログでさ、誰がやったかとか分かるようにしておいてほしい」）。
//   「AI の動かし方と使用量」で上限を変えた（プランの値に戻した）記録が、別の頁の「運営の記録」にも 1 行で出る事を下見で確かめるための物。
//   記録の 1 行の形と言い方は limit-change.ts（状態を持たない・サーバーで描く見本からも使う）。
//   置き場はこの端末の window.localStorage の鍵 1 つ（LIMIT_LOG_KEY）。流儀は features/V2/plans-store.ts と同じ。
//   本番では、書くのは上限を変える口（運営の記録に 1 行残す）・読むのは運営の記録の口に差し替える。画面の側は並びを受けるだけで変わらない。
//   変えた頁（ops-llm）は書くだけ（その頁の履歴は、見本の値とその頁で変えた物）。運営の記録の頁（ops-audit）が読む。
//   サーバーで描く時と最初の描画がずれない形：最初は空を返し、マウントの後に置き場の値を返す
import { useEffect, useState } from "react";
import type { LimitChange } from "./limit-change";

/** 置き場の鍵（1 つだけ） */
export const LIMIT_LOG_KEY = "kaname.v2.mock.llm-limit-log";

const TEXT_FIELDS = ["id", "at", "who", "companyId", "company"] as const;

/** 置き場から読んだ 1 行が、記録の 1 行の形か（外から来た値なので、使う前に形を確かめる）。
 *  理由は、理由の欄が無かった頃に書いた行には無い（無ければ空として読む） */
function isChange(x: unknown): x is Omit<LimitChange, "reason"> & { reason?: string } {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (
    TEXT_FIELDS.every((f) => typeof r[f] === "string") &&
    typeof r["from"] === "number" &&
    typeof r["to"] === "number" &&
    typeof r["reset"] === "boolean" &&
    (r["reason"] === undefined || typeof r["reason"] === "string")
  );
}

/** 置き場の値。無い・読めない・形が違う時は空（見本の値だけを出す） */
function readStored(): readonly LimitChange[] {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(LIMIT_LOG_KEY);
  } catch {
    // 置き場が使えないブラウザの設定（置き場を止めている など）：下見は見本の値で続ける
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 置き場の字が壊れている：見本の値だけにする
    return [];
  }
  return Array.isArray(parsed) && parsed.every(isChange) ? parsed.map((c) => ({ ...c, reason: c.reason ?? "" })) : [];
}

/** 記録を 1 行、置き場の先頭に足す。書けなかった時は false（呼び手が知らせを出す） */
export function appendLimitChange(change: LimitChange): boolean {
  try {
    window.localStorage.setItem(LIMIT_LOG_KEY, JSON.stringify([change, ...readStored()]));
  } catch {
    // 置き場に書けない（容量・設定）：変えた頁の履歴には出るが、運営の記録の頁には出ない
    return false;
  }
  return true;
}

/** 置き場の記録を新しい順に読む（運営の記録の頁が使う）。最初の描画は空・マウントの後に置き場の値 */
export function useStoredLimitLog(): readonly LimitChange[] {
  const [stored, setStored] = useState<readonly LimitChange[]>([]);

  useEffect(() => {
    const load = (): void => setStored(readStored());
    load();
    // 別のタブで上限を変えたら、開いたままの運営の記録にも出す
    const onStorage = (e: StorageEvent): void => {
      if (e.key === null || e.key === LIMIT_LOG_KEY) load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return stored;
}
