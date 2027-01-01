// 地図の置き場（K-2073）。帯 → 囲み → 列の順に、全部の位置を計算で決める（手で置いた位置は持たない）。口も画面も読まない
//   列：つながりのある箱は、先の物より必ず右（先をたどった段の数）。つながりの無い箱は、その下に期限の順で詰める
//   行：先の箱と同じ行が空いていればそこに置き、線をまっすぐにする
import type { MapGraph } from "./map-model";
import type { MapBand, MapBlock } from "./map-bands";

export const CARD = { w: 232, h: 92 } as const;
const GAP = { x: 40, y: 16 } as const;
const PAD = 16;
const BAND_HEAD = 48;
const FRAME_HEAD = 32;
const BAND_GAP = 24;
/** つながりの無い箱を横に並べる数 */
const GRID_MIN = 6;
const GRID_MAX = 10;
/** 帯の名前が入る幅 */
const COLS_MIN = 3;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Placed extends Rect {
  id: string;
  kind: "card" | "frame" | "band";
}
export interface FrameBox extends Rect {
  id: string;
}
export interface BandBox extends Rect {
  band: MapBand;
}
export interface MapLayout {
  /** 箱・囲みの頭・帯の頭（チケットの物だけ） */
  placed: ReadonlyMap<string, Placed>;
  frames: readonly FrameBox[];
  bands: readonly BandBox[];
  w: number;
  h: number;
}

/** 先をたどった段の数（0 はじまり）。親に付いた線は下の子にも当て、先が親ならその下の全部より右に置く。輪が在っても止まる */
export function ranksOf(graph: MapGraph): ReadonlyMap<string, number> {
  const done = new Map<string, number>();
  const open = new Set<string>();
  const rank = (id: string): number => {
    const known = done.get(id);
    if (known !== undefined) return known;
    if (open.has(id)) return 0;
    open.add(id);
    const waits = graph.nodes.get(id)?.waits ?? [];
    const value = Math.max(0, ...waits.filter((w) => graph.nodes.has(w.id)).map((w) => 1 + last(w.id, new Set())));
    open.delete(id);
    done.set(id, value);
    return value;
  };
  const last = (id: string, seen: Set<string>): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    return Math.max(rank(id), ...(graph.nodes.get(id)?.kids ?? []).map((k) => last(k, seen)));
  };
  for (const id of graph.nodes.keys()) rank(id);
  return done;
}

interface Cell {
  id: string;
  col: number;
  row: number;
}

const linkedIn =
  (graph: MapGraph) =>
  (id: string): boolean => {
    const n = graph.nodes.get(id);
    return n !== undefined && (n.waits.length > 0 || n.next.length > 0);
  };

/** 囲み 1 つの中の、列と行。colOf はつながりのある箱の列 */
function cellsOf(graph: MapGraph, block: MapBlock, colOf: (id: string) => number, cols: number): Cell[] {
  const linked = linkedIn(graph);
  const taken = new Map<number, Set<number>>();
  const rows = new Map<string, number>();
  const wish = (id: string): number =>
    Math.min(...(graph.nodes.get(id)?.waits ?? []).flatMap((w) => rows.get(w.id) ?? []), Number.POSITIVE_INFINITY);
  const cells: Cell[] = [];
  const chained = block.ids.filter(linked);
  for (const col of [...new Set(chained.map(colOf))].sort((a, b) => a - b)) {
    const ids = chained
      .filter((id) => colOf(id) === col)
      .sort((a, b) => {
        const d = wish(a) - wish(b);
        return Number.isNaN(d) ? 0 : d;
      });
    for (const id of ids) {
      const used = taken.get(col) ?? new Set<number>();
      let row = Number.isFinite(wish(id)) ? wish(id) : 0;
      while (used.has(row)) row += 1;
      taken.set(col, new Set([...used, row]));
      rows.set(id, row);
      cells.push({ id, col, row });
    }
  }
  const base = Math.max(-1, ...cells.map((c) => c.row)) + 1;
  const rest = block.ids.filter((id) => !linked(id));
  return [...cells, ...rest.map((id, i) => ({ id, col: i % cols, row: base + Math.floor(i / cols) }))];
}

const rowsHeight = (rows: number): number => (rows === 0 ? 0 : rows * CARD.h + (rows - 1) * GAP.y);

export function layoutOf(graph: MapGraph, bands: readonly MapBand[]): MapLayout {
  const ranks = ranksOf(graph);
  const blocks = bands.flatMap((b) => b.blocks);
  const linked = linkedIn(graph);
  const chained = blocks.flatMap((x) => x.ids).filter(linked);
  // 絞り込みで丸ごと消えた段は詰める（左に空の列を残さない）
  const steps = [...new Set(chained.map((id) => ranks.get(id) ?? 0))].sort((a, b) => a - b);
  const colOf = (id: string): number => steps.indexOf(ranks.get(id) ?? 0);
  const grid = Math.min(GRID_MAX, Math.max(GRID_MIN, steps.length));
  const widest = Math.max(0, ...blocks.map((x) => x.ids.filter((id) => !linked(id)).length));
  const cols = Math.max(COLS_MIN, steps.length, Math.min(grid, widest));
  const w = cols * CARD.w + (cols - 1) * GAP.x + PAD * 4;
  const placed = new Map<string, Placed>();
  const frames: FrameBox[] = [];
  const boxes: BandBox[] = [];
  let y = 0;
  for (const band of bands) {
    const top = y;
    if (band.headId) placed.set(band.headId, { id: band.headId, kind: "band", x: 0, y: top, w, h: BAND_HEAD });
    y += BAND_HEAD;
    for (const block of band.blocks) {
      const framed = block.headId !== null && block.headId !== band.headId;
      const cells = cellsOf(graph, block, colOf, grid);
      const height = rowsHeight(Math.max(0, ...cells.map((c) => c.row + 1)));
      if (!framed && height === 0) continue;
      const from = y + (framed ? FRAME_HEAD + PAD / 2 : 0);
      for (const c of cells) {
        placed.set(c.id, {
          id: c.id,
          kind: "card",
          x: PAD * 2 + c.col * (CARD.w + GAP.x),
          y: from + c.row * (CARD.h + GAP.y),
          w: CARD.w,
          h: CARD.h,
        });
      }
      const end = from + height;
      if (framed && block.headId) {
        const box = { x: PAD, y, w: w - PAD * 2 };
        placed.set(block.headId, { id: block.headId, kind: "frame", ...box, h: FRAME_HEAD });
        frames.push({ id: block.headId, ...box, h: end - y + PAD });
      }
      y = end + PAD * (framed ? 2 : 1);
    }
    boxes.push({ band, x: 0, y: top, w, h: y - top });
    y += BAND_GAP;
  }
  return { placed, frames, bands: boxes, w, h: Math.max(0, y - BAND_GAP) };
}

export const meets = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 矢印の向きの隣：向いている側で、いちばん近い物（横のずれは重く見る） */
export function neighborOf(layout: MapLayout, id: string, dir: "left" | "right" | "up" | "down"): string | null {
  const at = layout.placed.get(id);
  if (!at) return null;
  const mid = (r: Rect) => ({ x: r.x + Math.min(r.w, CARD.w) / 2, y: r.y + r.h / 2 });
  const a = mid(at);
  const level = dir === "left" || dir === "right";
  const sign = dir === "right" || dir === "down" ? 1 : -1;
  let best: { id: string; far: number } | null = null;
  for (const p of layout.placed.values()) {
    if (p.id === id) continue;
    const b = mid(p);
    const ahead = (level ? b.x - a.x : b.y - a.y) * sign;
    const aside = Math.abs(level ? b.y - a.y : b.x - a.x);
    if (ahead <= 1) continue;
    const far = ahead + aside * 3;
    if (!best || far < best.far) best = { id: p.id, far };
  }
  return best?.id ?? null;
}
