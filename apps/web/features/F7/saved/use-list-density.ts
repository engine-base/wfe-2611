"use client";
// 一覧の 1 行の高さ（ふつう／詰める・K-478）。このブラウザ（localStorage）に覚え、<html data-list-density="tight"> で効かせる
//   （詰めた高さは saved.css の 1 つの規則・前からのトークンの calc）。覚えが無ければグループの既定（fallback・K-2069）→「ふつう」。
//   読めない・書けないときもその順で動く（エラーは出さない）。reset は覚えを消す
import { useCallback, useLayoutEffect, useState } from "react";

export type Density = "normal" | "tight";
export const DENSITY_STORAGE = "kaname.f7.list-density";
const ATTR = "data-list-density";

function readDensity(): Density | null {
  try {
    const raw = window.localStorage.getItem(DENSITY_STORAGE);
    return raw === "tight" || raw === "normal" ? raw : null;
  } catch {
    return null;
  }
}

function writeDensity(d: Density | null): void {
  try {
    if (d === null) window.localStorage.removeItem(DENSITY_STORAGE);
    else window.localStorage.setItem(DENSITY_STORAGE, d);
  } catch {
    // 覚えられない（個人用の窓など）ときは、この画面の間だけ効く
  }
}

export interface ListDensity {
  density: Density;
  setDensity: (d: Density) => void;
  reset: () => void;
}

export function useListDensity(fallback?: Density): ListDensity {
  const [own, setOwn] = useState<Density | null>(null);
  const density = own ?? fallback ?? "normal";
  // 最初の描画の前に覚えた値を読む（再読み込みでも詰めた高さのまま描く）
  useLayoutEffect(() => {
    setOwn(readDensity());
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (density === "tight") root.setAttribute(ATTR, "tight");
    else root.removeAttribute(ATTR);
    return () => root.removeAttribute(ATTR);
  }, [density]);
  const setDensity = useCallback((d: Density) => {
    setOwn(d);
    writeDensity(d);
  }, []);
  const reset = useCallback(() => {
    setOwn(null);
    writeDensity(null);
  }, []);
  return { density, setDensity, reset };
}
