// チケットの動線（K-2073）：1 つのチケットの、前から後ろまでの道すじを段に分ける純な関数。横の面の「動線」と「動線だけ見る」が同じ答えを使う。口も画面も読まない
//   段：自分を真ん中に、前は「自分までのいちばん長い道」、後は「自分からのいちばん長い道」で分ける（先の物は必ず上の段に来る）
import type { MapBand } from "./map-bands";
import { walkOf, type MapGraph, type MapLink, type MapState } from "./map-model";

export interface FlowItem {
  id: string;
  number: string;
  title: string;
  /** 地図の外のチケットは null */
  state: MapState | null;
  done: boolean;
}
export type FlowSide = "before" | "self" | "after";
export interface FlowStep {
  side: FlowSide;
  items: readonly FlowItem[];
  /** 段の全部が終わった */
  done: boolean;
  /** 上から見て、終わっていない最初の段（次に動かす段） */
  next: boolean;
}

/** from からのいちばん長い道の長さ。into は、その物の 1 つ手前（from に近い側）の並び。輪が在っても止まる */
function depthsOf(
  from: string,
  ids: ReadonlySet<string>,
  into: (id: string) => readonly string[],
): ReadonlyMap<string, number> {
  const known = new Map<string, number>([[from, 0]]);
  const open = new Set<string>();
  const depth = (id: string): number => {
    const v = known.get(id);
    if (v !== undefined) return v;
    if (open.has(id)) return 0;
    open.add(id);
    const near = into(id).filter((x) => x === from || ids.has(x));
    const value = 1 + Math.max(0, ...near.map(depth));
    open.delete(id);
    known.set(id, value);
    return value;
  };
  for (const id of ids) depth(id);
  return known;
}

/** 番号の小さい順 */
const byNumber = (a: FlowItem, b: FlowItem): number => a.number.localeCompare(b.number, "ja", { numeric: true });

function itemOf(graph: MapGraph, id: string): FlowItem {
  const n = graph.nodes.get(id);
  if (n) return { id, number: n.ticket.number, title: n.ticket.title, state: n.state, done: n.state === "done" };
  for (const x of graph.nodes.values()) {
    const w = x.waits.find((y) => y.id === id);
    if (w) return { id, number: w.number, title: w.title, state: null, done: w.done };
  }
  return { id, number: "", title: "見られないチケット", state: null, done: false };
}

/** 動線の段。上が先・下が後。つながりが無ければ自分の段だけ */
export function flowOf(graph: MapGraph, id: string): FlowStep[] {
  const before = walkOf(graph, id, "waits");
  const after = new Set([...walkOf(graph, id, "next")].filter((x) => !before.has(x)));
  const waitsOf = (x: string): string[] => (graph.nodes.get(x)?.waits ?? []).map((w) => w.id);
  const nextOf = new Map<string, string[]>();
  for (const x of [id, ...before]) for (const w of waitsOf(x)) nextOf.set(w, [...(nextOf.get(w) ?? []), x]);

  const split = (ids: ReadonlySet<string>, depths: ReadonlyMap<string, number>): FlowItem[][] => {
    const levels = [...new Set([...ids].map((x) => depths.get(x) ?? 1))].sort((a, b) => a - b);
    return levels.map((l) =>
      [...ids]
        .filter((x) => (depths.get(x) ?? 1) === l)
        .map((x) => itemOf(graph, x))
        .sort(byNumber),
    );
  };
  const rows: { side: FlowSide; items: FlowItem[] }[] = [
    ...split(
      before,
      depthsOf(id, before, (x) => nextOf.get(x) ?? []),
    )
      .reverse()
      .map((items) => ({ side: "before" as const, items })),
    { side: "self", items: [itemOf(graph, id)] },
    ...split(after, depthsOf(id, after, waitsOf)).map((items) => ({ side: "after" as const, items })),
  ];
  const first = rows.findIndex((r) => r.items.some((x) => !x.done));
  return rows.map((r, i) => ({ ...r, done: r.items.every((x) => x.done), next: i === first }));
}

export const sizeOf = (steps: readonly FlowStep[]): number => steps.reduce((sum, s) => sum + s.items.length, 0);

/** 長い動線で、はじめに出す段の範囲（from〜to）。自分に近い段から、max 行まで入れる。前と後の隣の段は必ず入れる */
export function nearSteps(steps: readonly FlowStep[], max: number): { from: number; to: number } {
  const self = steps.findIndex((s) => s.side === "self");
  let from = Math.max(0, self - 1);
  let to = Math.min(steps.length - 1, self + 1);
  const sizeAt = (i: number): number => steps[i]?.items.length ?? Number.POSITIVE_INFINITY;
  let used = sizeOf(steps.slice(from, to + 1));
  for (;;) {
    const up = used + sizeAt(from - 1) <= max;
    if (up) used += sizeAt(--from);
    const down = used + sizeAt(to + 1) <= max;
    if (down) used += sizeAt(++to);
    if (!up && !down) return { from, to };
  }
}

/** 動線の中のチケットだけの地図。親に付いた線は、その子から見た線に直して描く（親が動線に居ない時も、道が切れない） */
export function flowGraph(graph: MapGraph, steps: readonly FlowStep[]): MapGraph {
  const nodes = new Map(
    steps
      .flatMap((s) => s.items)
      .flatMap(({ id }) => {
        const n = graph.nodes.get(id);
        return n ? [[id, n] as const] : [];
      }),
  );
  const byId = new Map(graph.links.map((l) => [l.id, l] as const));
  const links = [...nodes].flatMap(([id, n]) =>
    n.waits.flatMap((w): MapLink[] => {
      const l = byId.get(w.linkId);
      if (!l || !nodes.has(w.id)) return [];
      // 手前の物も同じ親の線を受けているなら、そちらの線だけで道がつながる
      if (w.via && n.waits.some((x) => x.id !== w.id && nodes.get(x.id)?.waits.some((y) => y.linkId === w.linkId)))
        return [];
      // 別の道でもう先と分かる推測の線は、重ねて引かない（横の面の一覧には残る）
      if (w.guess && n.waits.some((x) => x.id !== w.id && nodes.has(x.id) && walkOf(graph, x.id, "waits").has(w.id)))
        return [];
      return [w.via ? { ...l, id: `${l.id}>${id}`, origin: l.id, from_ticket_id: id } : l];
    }),
  );
  return { nodes, links };
}

/** 「動線だけ見る」の時の、ただ 1 つの帯（段の順） */
export function flowBand(graph: MapGraph, name: string): MapBand {
  const all = [...graph.nodes.values()];
  return {
    key: "flow",
    name,
    headId: null,
    blocks: [{ headId: null, headOn: false, ids: [...graph.nodes.keys()] }],
    total: all.length,
    done: all.filter((n) => n.state === "done").length,
  };
}
