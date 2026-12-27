"use client";
// 運営：プラン の下絵（K-2011）の、案と記録の下見の間だけの置き場。
//   この下絵は本体と同じく頁が分かれている（いまのプラン・案を作る・案を決める・記録）ので、頁を移っても案と記録が残るよう、
//   この端末の window.localStorage の鍵 1 つ（OPS_PLANS_STORE_KEY）に置く。無ければ状態の入口ごとの見本の値。
//   プランの並びそのものは features/V2/plans-store.ts（支払いの画面の下絵と同じ置き場）。本番ではどちらもプランの口に差し替える。
//   最初の描画は見本の値・マウントの後に置き場の値（サーバーで描く時とずれない形）
import { useCallback, useEffect, useState } from "react";
import type { LogRow, MockProposal, OpsPlansState } from "./shape";

/** 置き場の鍵（1 つだけ） */
export const OPS_PLANS_STORE_KEY = "kaname.v2.mock.ops-plans";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
/** 案の 1 つの形か（外から来た値なので、使う前に、読む欄の形を確かめる） */
function isProposal(x: unknown): x is MockProposal {
  if (!isObj(x) || !isObj(x["p"])) return false;
  const p = x["p"];
  return (
    ["id", "plan_key", "plan_name", "existing_policy", "reason", "state", "created_at"].every(
      (k) => typeof p[k] === "string",
    ) &&
    typeof p["to_version"] === "number" &&
    isObj(p["before"]) &&
    isObj(p["changes"]) &&
    isObj(p["proposer"]) &&
    typeof p["proposer"]["name"] === "string"
  );
}
/** 記録の 1 行の形か */
function isLogRow(x: unknown): x is LogRow {
  return (
    isObj(x) &&
    ["id", "at", "actor_name", "action", "plan_name", "plan_key"].every((k) => typeof x[k] === "string") &&
    typeof x["to_version"] === "number"
  );
}
const strOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";
function isState(x: unknown): x is OpsPlansState {
  return (
    isObj(x) &&
    Array.isArray(x["proposals"]) &&
    x["proposals"].every(isProposal) &&
    Array.isArray(x["log"]) &&
    x["log"].every(isLogRow) &&
    strOrNull(x["flash"]) &&
    strOrNull(x["focus"])
  );
}

/** 置き場の値。無い・読めない・形が違う時は null（見本の値を使う） */
function readStored(): OpsPlansState | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(OPS_PLANS_STORE_KEY);
  } catch {
    // 置き場が使えないブラウザの設定：下見は見本の値で続ける
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 置き場の字が壊れている：見本の値に戻す
    return null;
  }
  return isState(parsed) ? parsed : null;
}

export interface OpsPlansStore {
  state: OpsPlansState;
  /** 置き場を読み終えた（マウントの後） */
  ready: boolean;
  /** 置き場に値が在る（この下絵で案を作った・決めた後） */
  stored: boolean;
  /** 値を替えて、置き場に書く。書けなかった時は false（この頁の中の値は替わる） */
  save: (next: OpsPlansState) => boolean;
  /** 置き場を消して、見本の値に戻す */
  reset: () => void;
}

/** 案と記録を読む・替える。seed＝置き場に値が無い時の値（状態の入口ごとの見本） */
export function useOpsPlansStore(seed: OpsPlansState): OpsPlansStore {
  const [state, setState] = useState<OpsPlansState>(seed);
  const [ready, setReady] = useState<boolean>(false);
  const [stored, setStored] = useState<boolean>(false);

  useEffect(() => {
    const got = readStored();
    setState(got ?? seed);
    setStored(got !== null);
    setReady(true);
  }, [seed]);

  const save = useCallback((next: OpsPlansState): boolean => {
    setState(next);
    try {
      window.localStorage.setItem(OPS_PLANS_STORE_KEY, JSON.stringify(next));
    } catch {
      // 置き場に書けない（容量・設定）：この頁の中では替わるが、別の頁には出ない。呼び手が知らせを出す
      setStored(false);
      return false;
    }
    setStored(true);
    return true;
  }, []);

  const reset = useCallback((): void => {
    try {
      window.localStorage.removeItem(OPS_PLANS_STORE_KEY);
    } catch {
      // 置き場が使えない時は、もともと値を置けていない。画面の値だけ見本に戻す
    }
    setState(seed);
    setStored(false);
  }, [seed]);

  return { state, ready, stored, save, reset };
}
