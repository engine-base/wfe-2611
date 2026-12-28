"use client";
// 札や選ぶ欄で条件を替えた後、新しい答えを待つ間に出しておく条件（K-2038）。
//   前の答えを薄く出したまま待つので、題・数・空の文は「出している答え」の条件で作る（新しい条件の字と前の行を混ぜない）。
//   value は同じ条件なら同じ値（字か useMemo の物）を渡す。settled は、今の条件の答えが届いているか
import { useState } from "react";

export function useShown<T>(value: T, settled: boolean): T {
  const [shown, setShown] = useState(value);
  if (settled && !Object.is(shown, value)) setShown(value);
  return settled ? value : shown;
}
