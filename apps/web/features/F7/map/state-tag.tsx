"use client";
// 印の札（K-2073）：絵と字。横の面・動線・一覧の形で使う。地図の箱の中は、同じ見た目を SVG で描く（map-card.tsx の Tag）
import { STATE_LABEL, type MapState } from "./map-model";
import { STATE_ICON } from "./map-parts";

export function StateTag({ state }: { state: MapState }) {
  const Icon = STATE_ICON[state];
  return (
    <span className="k-f7-map-tag" data-state={state}>
      <Icon size={14} aria-hidden="true" />
      {STATE_LABEL[state]}
    </span>
  );
}
