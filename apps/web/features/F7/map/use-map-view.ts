"use client";
// 地図の見ている所（K-2073）：動かす・拡大縮小・全体を見る・箱を見える所へ。位置は画面の中だけで持ち、保存しない
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Rect } from "./map-layout";

/** 画面の点 ＝ 地図の点 × k ＋ (x, y) */
export interface View {
  x: number;
  y: number;
  k: number;
}
export interface Size {
  w: number;
  h: number;
}
/** いちばん引いた大きさ。番号と題名が実寸 11px 以上で残る所で止める（map-parts.tsx の SCALE_MAX と組） */
export const K_MIN = 0.36;
const K_MAX = 2;
/** 開いた時の大きさ。いちばん小さい字（11px）をそのままの大きさで見せる */
const K_START = 1;
const EDGE = 16;
/** 右下の大きさのボタンの分。見える所へ動かす箱を、その下に隠さない */
const TOOLS = 48;
/** これだけは地図を画面の中に残す */
const KEEP = 96;
const WHEEL = 0.0022;

const clampK = (k: number): number => Math.min(K_MAX, Math.max(K_MIN, k));
const between = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function keepIn(v: View, size: Size, map: Size): View {
  return {
    k: v.k,
    x: between(v.x, KEEP - map.w * v.k, size.w - KEEP),
    y: between(v.y, KEEP - map.h * v.k, size.h - KEEP),
  };
}

/** 画面の中の 1 辺を、見える所まで動かす量 */
function shiftOf(from: number, len: number, room: number): number {
  if (from < EDGE) return EDGE - from;
  const over = from + len - (room - EDGE);
  return over > 0 ? -Math.min(over, from - EDGE) : 0;
}

/** 開いた時の見え方：左上から。そこに todo が 1 つも見えなければ、いちばん近い物が見える所まで動かす（左の見出しを残せる縦の動きを先に選ぶ） */
export function startView(size: Size, todo: readonly Rect[]): View {
  const moves = todo.map((r) => ({
    x: shiftOf(r.x * K_START + EDGE, r.w * K_START, size.w),
    y: shiftOf(r.y * K_START + EDGE, r.h * K_START, size.h - TOOLS),
  }));
  const best = moves.sort((a, b) => Number(a.x < 0) - Number(b.x < 0) || b.x + b.y - (a.x + a.y))[0];
  return { k: K_START, x: EDGE + (best?.x ?? 0), y: EDGE + (best?.y ?? 0) };
}

/** 地図の全部が入る見え方。右下の大きさのボタンの下にも隠さない。K_MIN でも入り切らない地図は、左上から出す（続きは動かして見る） */
export function fitView(size: Size, map: Size): View {
  const room = size.h - TOOLS;
  const k = clampK(Math.min(1, (size.w - EDGE * 2) / map.w, (room - EDGE * 2) / map.h));
  return { k, x: Math.max(EDGE, (size.w - map.w * k) / 2), y: Math.max(EDGE, (room - map.h * k) / 2) };
}

export interface MapView {
  view: View;
  size: Size | null;
  pan: (dx: number, dy: number) => void;
  /** px・py は地図の箱の左上からの点。無ければ真ん中 */
  zoom: (by: number, px?: number, py?: number) => void;
  fitAll: () => void;
  /** 箱が見えていなければ、見える所まで動かす */
  reveal: (r: Rect) => void;
}

/** resetKey が替わったら、開いた時の形に戻す。todo は始められる・進めている箱。fit の間（動線だけ見る）は、窓の大きさが替わっても全部を収める */
export function useMapView(
  box: RefObject<HTMLElement | null>,
  map: Size,
  resetKey: string,
  todo: readonly Rect[],
  fit = false,
): MapView {
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<View>({ x: EDGE, y: EDGE, k: 1 });
  const now = useRef({ size, map, todo });
  useEffect(() => {
    now.current = { size, map, todo };
  }, [size, map, todo]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    see();
    const o = new ResizeObserver(see);
    o.observe(el);
    return () => o.disconnect();
  }, [box]);

  const move = useCallback((next: (v: View) => View) => {
    setView((v) => {
      const { size: s, map: m } = now.current;
      return s ? keepIn(next(v), s, m) : v;
    });
  }, []);

  const pan = useCallback((dx: number, dy: number) => move((v) => ({ ...v, x: v.x + dx, y: v.y + dy })), [move]);
  const zoom = useCallback(
    (by: number, px?: number, py?: number) =>
      move((v) => {
        const s = now.current.size ?? { w: 0, h: 0 };
        const at = { x: px ?? s.w / 2, y: py ?? s.h / 2 };
        const k = clampK(v.k * by);
        return { k, x: at.x - ((at.x - v.x) / v.k) * k, y: at.y - ((at.y - v.y) / v.k) * k };
      }),
    [move],
  );
  const fitAll = useCallback(
    () =>
      move(() => {
        const { size: s, map: m } = now.current;
        return s && m.w > 0 && m.h > 0 ? fitView(s, m) : { x: EDGE, y: EDGE, k: 1 };
      }),
    [move],
  );
  const reveal = useCallback(
    (r: Rect) =>
      move((v) => {
        const s = now.current.size;
        if (!s) return v;
        return {
          ...v,
          x: v.x + shiftOf(r.x * v.k + v.x, r.w * v.k, s.w),
          y: v.y + shiftOf(r.y * v.k + v.y, r.h * v.k, s.h - TOOLS),
        };
      }),
    [move],
  );

  const ready = size !== null && size.w > 0;
  useEffect(() => {
    if (!ready || fit) return;
    move(() => {
      const { size: s, todo: rects } = now.current;
      return s ? startView(s, rects) : { x: EDGE, y: EDGE, k: K_START };
    });
  }, [ready, resetKey, move, fit]);
  useEffect(() => {
    if (ready && fit) fitAll();
  }, [ready, resetKey, fit, fitAll, size]);

  // 輪と 2 本指の送り：そのままは動かす・Ctrl か ⌘ と一緒（つまむ動き）は拡大縮小。頁は送らない（passive を外すので React の onWheel は使えない）
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = (e: WheelEvent): void => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoom(Math.exp(-e.deltaY * WHEEL * (e.ctrlKey ? 4 : 1)), e.clientX - r.left, e.clientY - r.top);
      } else if (e.shiftKey && e.deltaX === 0) pan(-e.deltaY, 0);
      else pan(-e.deltaX, -e.deltaY);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, [box, pan, zoom]);

  return { view, size, pan, zoom, fitAll, reveal };
}
