// 地図の線の通り道（K-2073）。箱のます目（行と列）だけを見て、どの道のどの筋を通るかを決める純な関数。画面も字も読まない
//   縦の道：列と列の間（道 g は列 g の左）。横の道：行と行の間（道 c は行 c の上）。線はこの 2 つと、箱の無いますだけを通る
//   見出しどうしの線だけは、左の端から出て、左の余白の道（道 0）を通り、相手の左の端に入る
//   同じ道で範囲が重なる線は、別の筋に分ける。道の太さは筋の数から map-layout.ts が決める
export interface Point {
  x: number;
  y: number;
}
export interface Spot {
  row: number;
  col: number;
}
export interface Wire {
  id: string;
  /** 先にやる物・あとに続く物のます */
  from: Spot;
  to: Spot;
}
/** 道の中の 1 区間。lo・hi は道に沿った場所の番号（両端を含む） */
interface Span {
  key: string;
  lo: number;
  hi: number;
}
export interface Lane {
  /** 区間の鍵 → 筋の番号 */
  at: ReadonlyMap<string, number>;
  count: number;
}
interface Course {
  wire: Wire;
  /** straight＝同じ行をまっすぐ・turn＝縦の道を 1 本・around＝縦・横・縦・side＝左の余白の道を 1 本 */
  way: "straight" | "turn" | "around" | "side";
  leave: number;
  enter: number;
  cross: number;
}
export interface RoutePlan {
  courses: readonly Course[];
  columns: ReadonlyMap<number, Lane>;
  rows: ReadonlyMap<number, Lane>;
  /** 出る口（id>out）・入る口（id>in）の、箱の真ん中からのずれ */
  ports: ReadonlyMap<string, number>;
}
/** 道の場所を点に直す物（map-layout.ts が渡す） */
export interface RouteGrid {
  left: (col: number) => number;
  right: (col: number) => number;
  middle: (row: number) => number;
  columnLane: (g: number, track: number) => number;
  rowLane: (c: number, track: number) => number;
}

/** 口と口の間 */
const PORT = 8;
/** 口は真ん中からここまで（角に寄せない） */
const PORT_MAX = 36;
const CORNER = 6;
const NO_LANE: Lane = { at: new Map(), count: 0 };

const rowPlace = (row: number): number => row * 2 + 1;
const lanePlace = (c: number): number => c * 2;
const spotKey = (s: Spot): string => `${s.row}:${s.col}`;

function courseOf(wire: Wire, free: (row: number, from: number, to: number) => boolean): Course {
  const { from, to } = wire;
  const leave = from.col + 1;
  const base = { wire, leave, enter: to.col, cross: 0 };
  if (from.col === 0 && to.col === 0) return { ...base, way: "side" };
  const ahead = to.col >= leave;
  const open = ahead && free(to.row, leave, to.col - 1);
  if (open) return { ...base, way: from.row === to.row ? "straight" : "turn" };
  return { ...base, way: "around", cross: to.row > from.row ? to.row : to.row + 1 };
}

/** 長い区間から、空いている一番若い筋に入れる（長い線が外側に来て、同じ箱から出る線どうしが交わらない） */
function laneOf(spans: readonly Span[]): Lane {
  const tracks: Span[][] = [];
  const at = new Map<string, number>();
  for (const s of [...spans].sort((a, b) => b.hi - b.lo - (a.hi - a.lo) || a.lo - b.lo)) {
    const found = tracks.findIndex((t) => t.every((o) => o.hi < s.lo || s.hi < o.lo));
    const track = found < 0 ? tracks.length : found;
    if (found < 0) tracks.push([s]);
    else tracks[found]?.push(s);
    at.set(s.key, track);
  }
  return { at, count: tracks.length };
}

function grouped<T>(items: readonly T[], keyOf: (x: T) => string): T[][] {
  const out = new Map<string, T[]>();
  for (const x of items) {
    const list = out.get(keyOf(x));
    if (list) list.push(x);
    else out.set(keyOf(x), [x]);
  }
  return [...out.values()];
}

/** 線の片方の端（箱の口） */
interface End {
  key: string;
  at: Spot;
  side: "left" | "right";
  straight: boolean;
  /** 箱の中で上から並べる順 */
  order: readonly [number, number];
}
/** 左の余白の道から入る口の順：上から来る線は近い方が上、下から来る線は遠い方が上（外側の筋の線が、内側の筋の縦の線を横切らない） */
const marginOrder = (reach: number): End["order"] => [reach < 0 ? 0 : 1, -reach];

function endsOf({ wire, way, cross }: Course): End[] {
  const { id, from, to } = wire;
  const level = (here: Spot, there: Spot): End["order"] => [
    there.row * 2 + (way !== "straight" && there.row === here.row ? 1 : 0),
    there.col,
  ];
  const straight = way === "straight";
  const far = (to.row - from.row) * 2;
  const into = way === "side" ? -far : lanePlace(cross) - rowPlace(to.row);
  return [
    way === "side"
      ? { key: `${id}>out`, at: from, side: "left", straight, order: marginOrder(far) }
      : { key: `${id}>out`, at: from, side: "right", straight, order: level(from, to) },
    { key: `${id}>in`, at: to, side: "left", straight, order: to.col === 0 ? marginOrder(into) : level(to, from) },
  ];
}

/** 口の並び。まっすぐの線を真ん中に、上へ行く線を上、下へ行く線を下に。左の口だけを半分ずらす（隣の箱の右の口と重ねない） */
function portsOf(courses: readonly Course[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const all of grouped(courses.flatMap(endsOf), (e) => `${spotKey(e.at)}:${e.side}`)) {
    const list = [...all].sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]);
    const straight = list.findIndex((e) => e.straight);
    const pivot = straight < 0 ? Math.floor((list.length - 1) / 2) : straight;
    const step = Math.min(PORT, PORT_MAX / Math.max(1, pivot, list.length - 1 - pivot));
    list.forEach((e, i) => {
      const shift = e.side === "right" || i === straight ? 0 : straight >= 0 && i > straight ? -0.5 : 0.5;
      out.set(e.key, (i - pivot + shift) * step);
    });
  }
  return out;
}

/** 全部の線の道と筋を決める。free は、その行の from〜to の列に箱が無いか（from > to なら空いている） */
export function planRoutes(
  wires: readonly Wire[],
  free: (row: number, from: number, to: number) => boolean,
): RoutePlan {
  const courses = wires.map((w) => courseOf(w, free));
  const columns = new Map<number, Span[]>();
  const rows = new Map<number, Span[]>();
  const put = (lanes: Map<number, Span[]>, lane: number, key: string, a: number, b: number): void => {
    const span = { key, lo: Math.min(a, b), hi: Math.max(a, b) };
    const list = lanes.get(lane);
    if (list) list.push(span);
    else lanes.set(lane, [span]);
  };
  for (const { wire, way, leave, enter, cross } of courses) {
    const a = rowPlace(wire.from.row);
    const b = rowPlace(wire.to.row);
    if (way === "turn") put(columns, leave, `${wire.id}>out`, a, b);
    if (way === "side") put(columns, 0, `${wire.id}>out`, a, b);
    if (way !== "around") continue;
    put(columns, leave, `${wire.id}>out`, a, lanePlace(cross));
    put(rows, cross, wire.id, leave, enter);
    put(columns, enter, `${wire.id}>in`, lanePlace(cross), b);
  }
  const lanes = (all: Map<number, Span[]>): Map<number, Lane> =>
    new Map([...all].map(([k, spans]) => [k, laneOf(spans)] as const));
  return {
    courses,
    columns: lanes(columns),
    rows: lanes(rows),
    ports: portsOf(courses),
  };
}

/** 決めた道と筋を、折れ線の点に直す */
export function drawRoutes(plan: RoutePlan, grid: RouteGrid): Map<string, readonly Point[]> {
  const trackOf = (lanes: ReadonlyMap<number, Lane>, lane: number, key: string): number =>
    (lanes.get(lane) ?? NO_LANE).at.get(key) ?? 0;
  return new Map(
    plan.courses.map(({ wire, way, leave, enter, cross }): readonly [string, readonly Point[]] => {
      const side = way === "side";
      const a = {
        x: side ? grid.left(wire.from.col) : grid.right(wire.from.col),
        y: grid.middle(wire.from.row) + (plan.ports.get(`${wire.id}>out`) ?? 0),
      };
      const b = {
        x: grid.left(wire.to.col),
        y: grid.middle(wire.to.row) + (plan.ports.get(`${wire.id}>in`) ?? 0),
      };
      if (way === "straight") return [wire.id, [a, b]];
      const lane = side ? 0 : leave;
      const x1 = grid.columnLane(lane, trackOf(plan.columns, lane, `${wire.id}>out`));
      if (way === "turn" || side) return [wire.id, [a, { x: x1, y: a.y }, { x: x1, y: b.y }, b]];
      const x2 = grid.columnLane(enter, trackOf(plan.columns, enter, `${wire.id}>in`));
      const y = grid.rowLane(cross, trackOf(plan.rows, cross, wire.id));
      return [wire.id, [a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]];
    }),
  );
}

/** 折れ線の角を丸めた path。丸みは折れ線の内側だけを通る */
export function pathOf(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first) return "";
  const toward = (from: Point, to: Point, by: number): Point => {
    const far = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + ((to.x - from.x) / far) * by, y: from.y + ((to.y - from.y) / far) * by };
  };
  const parts = rest.map((p, i) => {
    const before = points[i] ?? first;
    const after = points[i + 2];
    if (!after) return `L${p.x} ${p.y}`;
    const r = Math.min(
      CORNER,
      Math.hypot(p.x - before.x, p.y - before.y) / 2,
      Math.hypot(after.x - p.x, after.y - p.y) / 2,
    );
    const a = toward(p, before, r);
    const b = toward(p, after, r);
    return `L${a.x} ${a.y}Q${p.x} ${p.y} ${b.x} ${b.y}`;
  });
  return `M${first.x} ${first.y}${parts.join("")}`;
}
