// 地図の置き場（K-2073）。帯 → 囲み → 行と列の順に、全部の位置を計算で決める（手で置いた位置は持たない）。口も画面も読まない
//   見出し（帯・囲みの頭）は左の端の列に置き、箱と同じ大きさにする。線は見出しも箱として避ける
//   列：つながりのある箱は、先の物より必ず右（先をたどった段の数）。つながりの無い箱は、左の空いた所から期限の順で詰める
//   行：先の箱と同じ行が空いていればそこに置き、線をまっすぐにする
//   箱の間（道）の太さは、そこを通る線の筋の数で決める（線の道は map-route.ts）
import type { MapGraph } from "./map-model";
import type { MapBand, MapBlock } from "./map-bands";
import { drawRoutes, planRoutes, type Lane, type Point, type Spot } from "./map-route";

export const CARD = { w: 248, h: 136 } as const;
/** 動線だけの形で、引かないと収まらない長い道の時の箱の高さ。題名を 4 行まで出す */
const TALL = 216;
/** これより横に長ければ引いて見る形になる・縦がこの割合までなら、箱を高くしても横の大きさは替わらない */
const LONG = 1000;
const FLAT = 0.5;
const PAD = 16;
const FRAME_PAD = 12;
const BAND_GAP = 24;
/** 道の、線が無い時の太さ（縦の道・横の道） */
const COLUMN_GAP = 40;
const ROW_GAP = 16;
/** 縦の道の左と右の空き（右は矢じりの分） */
const LANE_EDGE = { left: 10, right: 18 } as const;
const ROW_EDGE = 8;
/** 筋と筋の間。多い時は詰めて、道を太らせすぎない */
const TRACK = 8;
const TRACK_MIN = 3;
const TRACKS_WIDE = 96;
/** 左の余白の道（見出しどうしの線）の筋。引いて「全体を見る」時も 1 本ずつ追えるように広く取る */
const MARGIN_TRACK = 16;
const MARGIN_WIDE = 192;
/** つながりの無い箱を横に並べる数 */
const GRID_MIN = 6;
const GRID_MAX = 10;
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
  /** 見出しの箱 */
  head: Rect;
}
export interface MapLayout {
  /** 箱・囲みの頭・帯の頭（チケットの物だけ） */
  placed: ReadonlyMap<string, Placed>;
  frames: readonly FrameBox[];
  bands: readonly BandBox[];
  /** つながりの id → 線の折れ点（両端が地図に在る物だけ） */
  routes: ReadonlyMap<string, readonly Point[]>;
  w: number;
  h: number;
  /** 箱 1 つの高さ（どの箱も同じ） */
  cardH: number;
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

/** つながりの無い箱のます：つながる箱の行の左の空き → その下の行 */
function restCells(ids: readonly string[], cells: readonly Cell[], cols: number): Cell[] {
  const base = Math.max(-1, ...cells.map((c) => c.row)) + 1;
  const open = Array.from({ length: base }, (_, row) => {
    const first = Math.min(...cells.filter((c) => c.row === row).map((c) => c.col));
    return Array.from({ length: Number.isFinite(first) ? first : 0 }, (_x, col) => ({ row, col }));
  }).flat();
  return ids.map((id, i) => {
    const at = open[i];
    const below = i - open.length;
    return { id, ...(at ?? { col: below % cols, row: base + Math.floor(below / cols) }) };
  });
}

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
  const rest = block.ids.filter((id) => !linked(id));
  return [...cells, ...restCells(rest, cells, cols)];
}

/** ます目の 1 行。見出しの列は 0・箱の列は 1 から */
interface Row {
  band: number;
  frame: string | null;
}
interface Seat extends Spot {
  kind: Placed["kind"];
}
interface Grid {
  rows: Row[];
  seats: Map<string, Seat>;
  /** 帯ごとの、見出しの行 */
  heads: number[];
}

/** first は、箱の列の始まり（見出しの列の分） */
function gridOf(
  graph: MapGraph,
  bands: readonly MapBand[],
  colOf: (id: string) => number,
  cols: number,
  first: number,
): Grid {
  const rows: Row[] = [];
  const seats = new Map<string, Seat>();
  const heads: number[] = [];
  bands.forEach((band, b) => {
    const top = rows.length;
    heads.push(top);
    if (band.headId) seats.set(band.headId, { row: top, col: 0, kind: "band" });
    for (const block of band.blocks) {
      const frame = block.headId !== null && block.headId !== band.headId ? block.headId : null;
      // 囲みから始まる帯は、帯の見出しだけの行を先に置く
      if (frame && rows.length === top) rows.push({ band: b, frame: null });
      const cells = cellsOf(graph, block, colOf, cols);
      const from = rows.length;
      const count = Math.max(frame ? 1 : 0, ...cells.map((c) => c.row + 1));
      if (frame) seats.set(frame, { row: from, col: 0, kind: "frame" });
      for (const c of cells) seats.set(c.id, { row: from + c.row, col: c.col + first, kind: "card" });
      rows.push(...Array.from({ length: count }, () => ({ band: b, frame })));
    }
    if (rows.length === top) rows.push({ band: b, frame: null });
  });
  return { rows, seats, heads };
}

const trackStep = (count: number, margin = false): number =>
  Math.min(
    margin ? MARGIN_TRACK : TRACK,
    Math.max(TRACK_MIN, (margin ? MARGIN_WIDE : TRACKS_WIDE) / Math.max(1, count - 1)),
  );
const tracksWide = (count: number, margin = false): number => Math.max(0, count - 1) * trackStep(count, margin);
const countOf = (lanes: ReadonlyMap<number, Lane>, at: number): number => lanes.get(at)?.count ?? 0;

/** 列の左の端（最後は全体の右の端） */
function columnsAt(cols: number, lanes: ReadonlyMap<number, Lane>): { left: number[]; w: number } {
  const wide = (g: number): number => {
    const n = countOf(lanes, g);
    const need = n === 0 ? 0 : LANE_EDGE.left + tracksWide(n, g === 0) + LANE_EDGE.right;
    return Math.max(g === 0 || g === cols ? PAD * 1.5 : COLUMN_GAP, need);
  };
  const left: number[] = [];
  let x = 0;
  for (let c = 0; c < cols; c += 1) {
    x += wide(c);
    left.push(x);
    x += CARD.w;
  }
  return { left, w: x + wide(cols) };
}

/** 行の上の端と、横の道の始まり。帯と囲みの四角もここで決まる */
function rowsAt(rows: readonly Row[], lanes: ReadonlyMap<number, Lane>, cardH: number) {
  const top: number[] = [];
  const lane: number[] = [];
  const bandAt = new Map<number, { y: number; end: number }>();
  const frameAt = new Map<string, { y: number; end: number }>();
  let y = 0;
  for (let c = 0; c <= rows.length; c += 1) {
    const above = rows[c - 1];
    const below = rows[c];
    const bandEnds = above?.band !== below?.band;
    const frameEnds = bandEnds || above?.frame !== below?.frame;
    if (above?.frame && frameEnds) {
      y += FRAME_PAD;
      const f = frameAt.get(above.frame);
      if (f) frameAt.set(above.frame, { ...f, end: y });
    }
    if (above && bandEnds) {
      y += PAD;
      const b = bandAt.get(above.band);
      if (b) bandAt.set(above.band, { ...b, end: y });
    }
    const n = countOf(lanes, c);
    const least = !above || !below ? 0 : bandEnds ? BAND_GAP : ROW_GAP;
    const room = Math.max(least, n === 0 ? 0 : tracksWide(n) + ROW_EDGE * 2);
    lane.push(y + (room - tracksWide(n)) / 2);
    y += room;
    if (!below) break;
    if (bandEnds) {
      bandAt.set(below.band, { y, end: y });
      y += PAD;
    }
    if (below.frame && frameEnds) {
      frameAt.set(below.frame, { y, end: y });
      y += FRAME_PAD;
    }
    top.push(y);
    y += cardH;
  }
  return { top, lane, bandAt, frameAt, h: y };
}

/** bare は「動線だけ見る」の形：見出しの列も帯の四角も無く、箱だけを左から詰める（帯の頭のチケットも、ほかと同じ箱） */
export function layoutOf(graph: MapGraph, bands: readonly MapBand[], bare = false, cardH: number = CARD.h): MapLayout {
  const ranks = ranksOf(graph);
  const blocks = bands.flatMap((b) => b.blocks);
  const linked = linkedIn(graph);
  const chained = blocks.flatMap((x) => x.ids).filter(linked);
  // 絞り込みで丸ごと消えた段は詰める（左に空の列を残さない）
  const steps = [...new Set(chained.map((id) => ranks.get(id) ?? 0))].sort((a, b) => a - b);
  const colOf = (id: string): number => steps.indexOf(ranks.get(id) ?? 0);
  const wide = Math.min(GRID_MAX, Math.max(GRID_MIN, steps.length));
  const { rows, seats, heads } = gridOf(graph, bands, colOf, wide, bare ? 0 : 1);
  const cols = Math.max(bare ? 0 : COLS_MIN, ...[...seats.values()].map((s) => s.col)) + 1;

  const taken = new Set([...seats.values()].map((s) => `${s.row}:${s.col}`));
  const free = (row: number, from: number, to: number): boolean => {
    for (let c = from; c <= to; c += 1) if (taken.has(`${row}:${c}`)) return false;
    return true;
  };
  const wires = graph.links.flatMap((l) => {
    const from = seats.get(l.to_ticket_id);
    const to = seats.get(l.from_ticket_id);
    return from && to ? [{ id: l.id, from, to }] : [];
  });
  const plan = planRoutes(wires, free);
  const x = columnsAt(cols, plan.columns);
  const y = rowsAt(rows, plan.rows, cardH);
  const leftOf = (col: number): number => x.left[col] ?? 0;
  const topOf = (row: number): number => y.top[row] ?? 0;
  const boxOf = (s: Spot): Rect => ({ x: leftOf(s.col), y: topOf(s.row), w: CARD.w, h: cardH });
  const routes = drawRoutes(plan, {
    left: leftOf,
    right: (col) => leftOf(col) + CARD.w,
    middle: (row) => topOf(row) + cardH / 2,
    columnLane: (g, track) =>
      (g === 0 ? 0 : leftOf(g - 1) + CARD.w) + LANE_EDGE.left + track * trackStep(countOf(plan.columns, g), g === 0),
    rowLane: (c, track) => (y.lane[c] ?? 0) + track * trackStep(countOf(plan.rows, c)),
  });
  return {
    placed: new Map([...seats].map(([id, s]) => [id, { id, kind: s.kind, ...boxOf(s) }] as const)),
    frames: [...y.frameAt].map(([id, f]) => ({ id, x: PAD / 2, y: f.y, w: x.w - PAD, h: f.end - f.y })),
    bands: (bare ? [] : bands).map((band, b) => {
      const at = y.bandAt.get(b) ?? { y: 0, end: 0 };
      return { band, x: 0, y: at.y, w: x.w, h: at.end - at.y, head: boxOf({ row: heads[b] ?? 0, col: 0 }) };
    }),
    routes,
    w: x.w,
    h: y.h,
    cardH,
  };
}

/** 「動線だけ見る」の置き場。長い道は引いて全部を収めるので、縦に余る分だけ箱を高くして題名を読めるようにする */
export function flowLayout(graph: MapGraph, bands: readonly MapBand[]): MapLayout {
  const plain = layoutOf(graph, bands, true);
  if (plain.w <= LONG) return plain;
  const tall = layoutOf(graph, bands, true, TALL);
  return tall.h <= tall.w * FLAT ? tall : plain;
}

/** 折れ線が収まる四角（見えている分だけ描くため） */
export function spanOf(points: readonly Point[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export const meets = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 矢印の向きの隣：向いている側で、いちばん近い物（横のずれは重く見る） */
export function neighborOf(layout: MapLayout, id: string, dir: "left" | "right" | "up" | "down"): string | null {
  const at = layout.placed.get(id);
  if (!at) return null;
  const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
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
