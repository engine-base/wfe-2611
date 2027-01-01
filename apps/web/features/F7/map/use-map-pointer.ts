"use client";
// 地図の指とマウスの受け（K-2073）：地を引いて動かす・2 本指でつまむ・箱の右の丸から線を引く。押した・触れたの行き先は data-map-id で見る
import { useCallback, useRef, useState, type PointerEvent } from "react";
import type { MapView } from "./use-map-view";

/** これより動いたら「押した」でなく「引いた」 */
const SLOP = 4;

export interface Pull {
  /** 先にやる物（線の出る箱） */
  from: string;
  /** 地図の点 */
  x: number;
  y: number;
  /** 指の下の箱 */
  over: string | null;
}
interface Point {
  x: number;
  y: number;
}

export const mapIdOf = (target: EventTarget | null): string | null =>
  target instanceof Element ? (target.closest("[data-map-id]")?.getAttribute("data-map-id") ?? null) : null;

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function useMapPointer(map: MapView, connect: ((before: string, after: string) => void) | undefined) {
  const points = useRef(new Map<number, Point>());
  const start = useRef<Point>({ x: 0, y: 0 });
  /** 引いた後の click を、押したと数えない */
  const dragged = useRef(false);
  const [pull, setPull] = useState<Pull | null>(null);
  const { view, pan, zoom } = map;

  const onPointerDown = (e: PointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start.current = { x: e.clientX, y: e.clientY };
    dragged.current = false;
    const from = connect && (e.target as Element).closest("[data-map-port]") ? mapIdOf(e.target) : null;
    if (!from) return;
    dragged.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPull({ from, ...worldOf(e), over: null });
  };

  const worldOf = (e: PointerEvent<SVGSVGElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>): void => {
    const before = points.current.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    if (pull) {
      points.current.set(e.pointerId, now);
      setPull({ ...pull, ...worldOf(e), over: mapIdOf(document.elementFromPoint(now.x, now.y)) });
      return;
    }
    if (!dragged.current && points.current.size === 1 && apart(start.current, now) < SLOP) return;
    if (!dragged.current) {
      dragged.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const other = [...points.current].find(([id]) => id !== e.pointerId)?.[1];
    points.current.set(e.pointerId, now);
    if (!other) {
      pan(now.x - before.x, now.y - before.y);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const mid = middle(now, other);
    const was = middle(before, other);
    pan(mid.x - was.x, mid.y - was.y);
    zoom(apart(now, other) / Math.max(1, apart(before, other)), mid.x - r.left, mid.y - r.top);
  };

  const end = (e: PointerEvent<SVGSVGElement>, drop: boolean): void => {
    points.current.delete(e.pointerId);
    if (!pull) return;
    setPull(null);
    const over = drop ? mapIdOf(document.elementFromPoint(e.clientX, e.clientY)) : null;
    if (over && over !== pull.from) connect?.(pull.from, over);
  };

  /** この click は引いた後の物か（読んだら戻す） */
  const wasDrag = useCallback((): boolean => {
    const v = dragged.current;
    dragged.current = false;
    return v;
  }, []);

  return {
    pull,
    wasDrag,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: PointerEvent<SVGSVGElement>) => end(e, true),
      onPointerCancel: (e: PointerEvent<SVGSVGElement>) => end(e, false),
    },
  };
}
