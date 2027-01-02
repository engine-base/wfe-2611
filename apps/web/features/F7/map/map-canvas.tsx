"use client";
// 地図の本体（K-2073）：帯・囲み・線・箱を 1 枚の SVG に描き、見えている分だけを DOM に置く（数百本でも重くしない）。
//   箱に触れるか焦点が来ると前後を強める。矢印のキーで隣の箱へ・Enter で選ぶ・Esc でやめる。
//   矢印を押すと、その根拠の一文を出す。
//   矢印を足す間（linkFrom）は、次に押した箱を「あとに続く物」にする（マウスで引けない人の道）
import { Minus, Maximize2, Plus } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { meets, neighborOf, spanOf, type MapLayout, type Placed, type Rect } from "./map-layout";
import { chainOf, sourceOf, type MapGraph } from "./map-model";
import { MapBandHead, MapCard, MapFrameHead, type NodeFlags } from "./map-card";
import { EdgePanel, type FixActions } from "./map-basis";
import { MapEdge, MapTips, curve, faceClip, intoOf, outOf, scaleFor, type Tone } from "./map-parts";
import { mapIdOf, useMapPointer } from "./use-map-pointer";
import { useMapView } from "./use-map-view";

/** これより引いたら、線を引く丸を出さない（狙えない大きさになる） */
const PORT_SCALE = 1.6;
/** 見えている所の外側に、先に描いておく幅（地図の点） */
const MARGIN = 240;
const ZOOM_STEP = 1.25;
const ARROWS: Readonly<Record<string, "left" | "right" | "up" | "down">> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export interface MapCanvasProps extends FixActions {
  graph: MapGraph;
  layout: MapLayout;
  resetKey: string;
  /** 1 つの動線だけを出している間：いつも全部を画面に収め、Esc は地図を戻す方（呼び手）に任せる */
  only: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** 探した字に当たった物（探していなければ null） */
  hits: ReadonlySet<string> | null;
  linkFrom: string | null;
  onLinkCancel: () => void;
  onConnect?: ((before: string, after: string) => void) | undefined;
  /** 地図の上に重ねる知らせ（合う物が無い時など） */
  children?: ReactNode;
}

export function MapCanvas(p: MapCanvasProps) {
  const { graph, layout, selected, onSelect, hits, linkFrom, onConnect } = p;
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const tip = `k-map-${useId().replace(/[^\w-]/g, "")}`;
  const todo = useMemo(
    () =>
      [...layout.placed.values()].filter((at) => {
        const state = graph.nodes.get(at.id)?.state;
        return at.kind === "card" && (state === "ready" || state === "doing");
      }),
    [graph, layout],
  );
  const map = useMapView(box, layout, p.resetKey, todo, p.only);
  const { view, size, reveal } = map;
  const { pull, wasDrag, handlers } = useMapPointer(map, onConnect);
  const [over, setOver] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  /** 押して根拠を出している矢印 */
  const [edgeAt, setEdgeAt] = useState<string | null>(null);
  const edge = edgeAt === null ? undefined : graph.links.find((l) => l.id === edgeAt);
  const goTo = useRef<string | null>(null);

  const first = layout.placed.keys().next().value ?? null;
  const home = [active, selected, first].find((id) => id !== null && layout.placed.has(id)) ?? null;
  const lit = over && layout.placed.has(over) ? over : selected;
  // つながりの無い物では、ほかを薄くしない（動線が無いのに、全部が消えたように見せない）
  const chain = useMemo(() => {
    const all = lit ? chainOf(graph, lit) : null;
    return all && all.size > 1 ? all : null;
  }, [graph, lit]);

  // 選んだ箱を見える所へ（横の面の並びや、探した結果から選んだ時も）
  useEffect(() => {
    const at = selected ? layout.placed.get(selected) : undefined;
    if (at) reveal(at);
  }, [selected, layout, reveal, size]);
  // キーで移った先は、描かれてから焦点を渡す
  useEffect(() => {
    if (goTo.current === null) return;
    const el = svg.current?.querySelector<SVGGElement>(`[data-map-id="${CSS.escape(goTo.current)}"]`);
    goTo.current = null;
    el?.focus({ preventScroll: true });
  });

  const seen: Rect | null = size
    ? {
        x: -view.x / view.k - MARGIN,
        y: -view.y / view.k - MARGIN,
        w: size.w / view.k + MARGIN * 2,
        h: size.h / view.k + MARGIN * 2,
      }
    : null;
  const inView = (r: Rect): boolean => seen !== null && meets(seen, r);
  const toneOf = (id: string): Tone => (!chain ? undefined : id === lit ? "self" : chain.has(id) ? "near" : "far");
  const flagsOf = (id: string): NodeFlags => ({
    tone: hits && !hits.has(id) ? "far" : hits ? undefined : toneOf(id),
    hit: hits?.has(id) ?? false,
    tab: id === home ? 0 : -1,
    selected: id === selected,
    target: pull ? pull.over === id && pull.from !== id : linkFrom !== null && linkFrom !== id,
  });
  const scale = scaleFor(view.k);

  const edges = graph.links
    .flatMap((l) => {
      const points = layout.routes.get(l.id);
      if (!points || !inView(spanOf(points))) return [];
      const near = chain !== null && chain.has(l.to_ticket_id) && chain.has(l.from_ticket_id);
      const tone: Tone = !chain ? undefined : near ? "near" : "far";
      return [{ l, points, tone, done: graph.nodes.get(l.to_ticket_id)?.state === "done" }];
    })
    .sort((a, b) => Number(a.tone === "near") - Number(b.tone === "near"));

  const pick = (id: string | null): void => {
    if (linkFrom && id) {
      onConnect?.(linkFrom, id);
      p.onLinkCancel();
      return;
    }
    if (id) setActive(id);
    onSelect(id);
  };
  const onClick = (e: MouseEvent<SVGSVGElement>): void => {
    if (wasDrag()) return;
    const hit = linkFrom ? null : (e.target as Element).closest("[data-map-edge-hit]");
    setEdgeAt(hit?.getAttribute("data-map-edge-hit") ?? null);
    if (hit) return;
    pick(mapIdOf(e.target));
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>): void => {
    const id = mapIdOf(e.target);
    if (e.key === "Escape") {
      if (linkFrom) {
        e.stopPropagation(); // つなぐのをやめるだけ。動線だけの地図は戻さない
        p.onLinkCancel();
      } else if (!p.only) onSelect(null);
      return;
    }
    if (!id) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(id);
      return;
    }
    const dir = ARROWS[e.key];
    if (!dir) return;
    e.preventDefault();
    const next = neighborOf(layout, id, dir);
    const at = next ? layout.placed.get(next) : undefined;
    if (!next || !at) return;
    goTo.current = next;
    setActive(next);
    setOver(next);
    reveal(at);
  };

  const placed = [...layout.placed.values()];
  const nodeOf = (at: Placed) => graph.nodes.get(at.id);
  const pullFrom = pull ? layout.placed.get(pull.from) : undefined;
  const pullTo = pull?.over && pull.over !== pull.from ? layout.placed.get(pull.over) : undefined;
  const port = onConnect !== undefined && linkFrom === null && scale <= PORT_SCALE;

  return (
    <div ref={box} className="k-f7-map-canvas" role="region" aria-label="チケットの地図">
      <svg
        ref={svg}
        className="k-f7-map-svg"
        data-linking={pull || linkFrom ? "" : undefined}
        role="group"
        aria-label="矢印のキーでチケットを移り、Enter で中身を開きます"
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerOver={(e) => setOver(mapIdOf(e.target))}
        onPointerLeave={() => setOver(null)}
        onFocus={(e) => setOver(mapIdOf(e.target))}
        onBlur={() => setOver(null)}
        {...handlers}
      >
        <MapTips tip={tip} scale={scale} cardH={layout.cardH} />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {layout.bands.map((b) =>
            inView(b) ? (
              <rect
                key={b.band.key}
                className="k-f7-map-band"
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={10}
                strokeWidth={1}
              />
            ) : null,
          )}
          {layout.frames.map((f) =>
            inView(f) ? (
              <rect
                key={f.id}
                className="k-f7-map-frame"
                x={f.x}
                y={f.y}
                width={f.w}
                height={f.h}
                rx={8}
                strokeWidth={1}
              />
            ) : null,
          )}
          {edges.map(({ l, points, tone, done }) => (
            <MapEdge
              key={l.id}
              id={l.id}
              points={points}
              done={done}
              guess={sourceOf(l) === "guess"}
              picked={l.id === edgeAt}
              tone={tone}
              tip={tip}
              scale={scale}
            />
          ))}
          {layout.bands.map((b) => {
            const at = b.band.headId ? layout.placed.get(b.band.headId) : undefined;
            const node = at ? nodeOf(at) : undefined;
            if (!inView(b.head) && home !== at?.id) return null;
            const flags = at && node ? { ...flagsOf(at.id), node, at } : null;
            return <MapBandHead key={b.band.key} box={b} flags={flags} scale={scale} clip={faceClip(tip)} />;
          })}
          {placed.map((at) => {
            const node = nodeOf(at);
            if (at.kind === "band" || !node || (!inView(at) && at.id !== home)) return null;
            const Part = at.kind === "frame" ? MapFrameHead : MapCard;
            return (
              <Part
                key={at.id}
                node={node}
                at={at}
                scale={scale}
                clip={faceClip(tip)}
                port={port}
                {...flagsOf(at.id)}
              />
            );
          })}
          {pull && pullFrom ? (
            <path
              className="k-f7-map-edge"
              data-kind="near"
              data-pull=""
              d={curve(outOf(pullFrom), pullTo ? intoOf(pullTo) : pull)}
              strokeWidth={2.5}
              strokeDasharray="6 4"
              markerEnd={`url(#${tip}-near)`}
            />
          ) : null}
        </g>
      </svg>
      {p.children}
      {edge ? (
        <EdgePanel
          graph={graph}
          link={edge}
          onPick={onSelect}
          onClose={() => setEdgeAt(null)}
          onConfirm={p.onConfirm}
          onUnlink={p.onUnlink}
        />
      ) : null}
      <div className="k-f7-map-zoom" role="group" aria-label="地図の大きさ">
        <button
          type="button"
          className="k-f7-map-zoom-btn"
          aria-label="小さくする"
          title="小さくする"
          onClick={() => map.zoom(1 / ZOOM_STEP)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <span aria-live="polite">{Math.round(view.k * 100)}%</span>
        <button
          type="button"
          className="k-f7-map-zoom-btn"
          aria-label="大きくする"
          title="大きくする"
          onClick={() => map.zoom(ZOOM_STEP)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button type="button" className="k-f7-map-zoom-btn" onClick={map.fitAll}>
          <Maximize2 size={14} aria-hidden="true" />
          全体を見る
        </button>
      </div>
    </div>
  );
}
