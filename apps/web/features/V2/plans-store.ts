"use client";
// プランの定義の、下見の間だけの置き場（K-2010・K-2011・決める人 2026-12-27「プランを作るっていう場所を作っとるはずなのになんで？」）。
//   運営の「配るもの › プランの定義」で足した・直した・おすすめにしたプランが、別の頁の「支払い方法を登録する」にそのまま出る事を下見で確かめるための物。
//   置き場はこの端末の window.localStorage の鍵 1 つ（PLANS_STORE_KEY）。無ければ見本 plans-sample.ts の値。
//   本番では、この usePlans をプランの口（運営が決めたプランの一覧を返す口）に差し替える。画面の側は plans の並びを受けるだけで変わらない。
//   サーバーで描く時と最初の描画がずれない形：最初は渡した見本の値を返し、マウントの後に置き場の値に替える
import { useCallback, useEffect, useState } from "react";
import { PLAN_DEFS, type PlanDef } from "./plans-sample";

/** 置き場の鍵（1 つだけ） */
export const PLANS_STORE_KEY = "kaname.v2.mock.plans";

const TEXT_FIELDS = ["key", "name", "price", "people", "abilities", "duties", "runs", "gives"] as const;

/** 置き場から読んだ 1 行が、プランの 1 行の形か（外から来た値なので、使う前に形を確かめる） */
function isPlan(x: unknown): x is PlanDef {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (
    TEXT_FIELDS.every((f) => typeof r[f] === "string") &&
    typeof r["places"] === "number" &&
    typeof r["recommended"] === "boolean"
  );
}

/** 置き場の値。無い・読めない・形が違う時は null（見本の値を使う） */
function readStored(): readonly PlanDef[] | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PLANS_STORE_KEY);
  } catch {
    // 置き場が使えないブラウザの設定（置き場を止めている など）：下見は見本の値で続ける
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
  return Array.isArray(parsed) && parsed.length > 0 && parsed.every(isPlan) ? parsed : null;
}

export interface PlansStore {
  /** いまのプランの並び（最初の描画は見本の値・マウントの後は置き場の値） */
  plans: readonly PlanDef[];
  /** 置き場に値が在る（運営の下絵で足した・直した後） */
  stored: boolean;
  /** プランの並びを替えて、置き場に書く。書けなかった時は false（画面の値は替わる） */
  save: (next: readonly PlanDef[]) => boolean;
  /** 置き場を消して、見本の値に戻す */
  reset: () => void;
}

/** プランの並びを読む・替える。initial＝置き場に値が無い時の並び（無ければ見本 PLAN_DEFS） */
export function usePlans(initial: readonly PlanDef[] = PLAN_DEFS): PlansStore {
  const [plans, setPlans] = useState<readonly PlanDef[]>(initial);
  const [stored, setStored] = useState<boolean>(false);

  useEffect(() => {
    const load = (): void => {
      const got = readStored();
      setPlans(got ?? initial);
      setStored(got !== null);
    };
    load();
    // 別のタブ（運営の下絵）で替えたら、開いたままの支払いの画面にも出す
    const onStorage = (e: StorageEvent): void => {
      if (e.key === null || e.key === PLANS_STORE_KEY) load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [initial]);

  const save = useCallback((next: readonly PlanDef[]): boolean => {
    setPlans(next);
    try {
      window.localStorage.setItem(PLANS_STORE_KEY, JSON.stringify(next));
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
      window.localStorage.removeItem(PLANS_STORE_KEY);
    } catch {
      // 置き場が使えない時は、もともと値を置けていない。画面の値だけ見本に戻す
    }
    setPlans(initial);
    setStored(false);
  }, [initial]);

  return { plans, stored, save, reset };
}
