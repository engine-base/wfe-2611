"use client";
// 地図の中に描く物の共通の決まり（K-2073）：印の絵・字の大きさと倍率・箱の縁の型・矢印。箱と見出しの中身は map-card.tsx
//   印は色だけで見せず、絵と字を付ける。押す・触れるの受けは map-canvas.tsx がまとめて持つ
import { CircleCheck, CircleDot, Hourglass, Play, type LucideIcon } from "lucide-react";
import { memo } from "react";
import { CARD, type Placed } from "./map-layout";
import type { MapState } from "./map-model";
import { pathOf, type Point } from "./map-route";

export const STATE_ICON: Readonly<Record<MapState, LucideIcon>> = {
  ready: Play,
  waiting: Hourglass,
  doing: CircleDot,
  done: CircleCheck,
};

/** 箱の中身を大きくする倍率。引いて見ても、出す字は画面の上で 11px より小さくしない。いちばん引いた所（use-map-view.ts の K_MIN）でも番号と題名は残す */
const SCALES = [1, 1.25, 1.6, 2, 2.5] as const;
const SCALE_MAX = 2.8;
export const scaleFor = (k: number): number => SCALES.find((s) => s * k >= 0.999) ?? SCALE_MAX;

/** 強め方：選んだ物・前後・それ以外 */
export type Tone = "self" | "near" | "far" | undefined;

/** 箱の角の丸み（--k-r-card と同じ） */
export const ROUND = 10;
/** 箱の縁を面の内側だけに見せる型の id。縁はこの型で外の半分を切るので、面からはみ出さない */
export const faceClip = (tip: string): string => `${tip}-face`;

/** 線の出る側と入る側の真ん中（引いている間の線に使う） */
export const outOf = (p: Placed): Point => ({ x: p.x + p.w, y: p.y + p.h / 2 });
export const intoOf = (p: Placed): Point => ({ x: p.x, y: p.y + p.h / 2 });

/** 引いている間の線。置いた後の線の道は map-route.ts が決める */
export function curve(a: Point, b: Point): string {
  const bend = b.x > a.x + 8 ? Math.max(20, (b.x - a.x) / 2) : Math.min(160, 60 + (a.x - b.x) / 4);
  return `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`;
}

/** 引いて見ている時も線と矢じりが消えない太さ */
export const thickOf = (scale: number): number => Math.min(2, scale);

/** 動線の線の太さ（これに倍率の分を足す）。引いた時も、隣の筋の線とくっつかない太さに止める */
const NEAR_WIDTH = 2;

/** 矢印を押せる太さ */
const HIT = 12;

export interface EdgeProps {
  /** つながりの id */
  id: string;
  points: readonly Point[];
  /** 先の物が終わった線 */
  done: boolean;
  /** 推測の矢印（点線にする） */
  guess: boolean;
  /** 押して根拠を出している */
  picked: boolean;
  tone: Tone;
  /** 矢じりの id の頭 */
  tip: string;
  scale: number;
}
export const MapEdge = memo(function MapEdge({ id, points, done, guess, picked, tone, tip, scale }: EdgeProps) {
  const kind = tone === "near" || picked ? "near" : done ? "done" : "open";
  return (
    <>
      <path
        className="k-f7-map-edge"
        d={pathOf(points)}
        data-map-edge={id}
        data-kind={kind}
        data-tone={tone}
        data-guess={guess || undefined}
        strokeWidth={kind === "near" ? NEAR_WIDTH + thickOf(scale) : 1.5 * thickOf(scale)}
        strokeDasharray={guess ? `${6 * thickOf(scale)} ${5 * thickOf(scale)}` : undefined}
        markerEnd={`url(#${tip}-${kind})`}
      />
      {/* 細い線でも押せるように、見えない太い線を重ねる。キーの人は、横の面の行で同じ根拠を読む */}
      <path
        className="k-f7-map-edge-hit"
        d={pathOf(points)}
        data-map-edge-hit={id}
        strokeWidth={HIT * thickOf(scale)}
      />
    </>
  );
});

export const TIPS = ["open", "done", "near"] as const;
export function MapTips({ tip, scale, cardH }: { tip: string; scale: number; cardH: number }) {
  const size = (k: (typeof TIPS)[number]): number => (k === "near" ? 13 : 9) * thickOf(scale);
  return (
    <defs>
      <clipPath id={faceClip(tip)}>
        <rect width={CARD.w} height={cardH} rx={ROUND} />
      </clipPath>
      {TIPS.map((k) => (
        <marker
          key={k}
          id={`${tip}-${k}`}
          viewBox="0 0 8 8"
          refX={7}
          refY={4}
          markerWidth={size(k)}
          markerHeight={size(k)}
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path className="k-f7-map-tip" data-kind={k} d="M0 0L8 4L0 8Z" />
        </marker>
      ))}
    </defs>
  );
}
