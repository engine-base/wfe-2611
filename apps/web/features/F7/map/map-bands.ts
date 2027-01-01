// 地図の帯（K-2073）：チケットをまとめ方ごとに分ける。地図の形も一覧の形も、この同じ並びを使う。口を読まない
//   親：いちばん上の親が帯。その下の、子を持つチケットは囲みになる。子を持たない一番上の物は最後の「親のないチケット」
//   ほか（マイルストーン・状態・担当者）：値ごとに 1 つの帯。値の無い物は最後の「…なし」
import { parentsOf, type MapGraph, type MapNode, type MapState } from "./map-model";

export type BandBy = "parent" | "milestone" | "stage" | "assignee";
export const BAND_LABEL: Readonly<Record<BandBy, string>> = {
  parent: "親チケット",
  milestone: "マイルストーン",
  stage: "状態",
  assignee: "担当者",
};
const NONE_NAME: Readonly<Record<BandBy, string>> = {
  parent: "親のないチケット",
  milestone: "マイルストーンなし",
  stage: "状態なし",
  assignee: "担当者なし",
};
export const NONE = "none";

export interface MapBlock {
  /** 囲みの頭（子を持つチケット）。帯の直の物は帯の頭と同じ */
  headId: string | null;
  /** 頭のチケット自身が、絞り込みに残ったか（残らなくても、中の物のために頭は描く） */
  headOn: boolean;
  ids: readonly string[];
}
export interface MapBand {
  key: string;
  name: string;
  /** 帯の頭のチケット（親でまとめた時だけ） */
  headId: string | null;
  blocks: readonly MapBlock[];
  /** 帯の中の全部の数（絞っても変わらない）と、終わった数 */
  total: number;
  done: number;
}

/** 仕事の進む順（会社が足した状態は、終わりの前に出てきた順で並べる） */
const STAGE_ORDER = ["todo", "doing", "hold", "checking", "awaiting_approval", "running"];

/** 期限の早い順（無い物は後）→ 番号の順 */
export function byDue(a: MapNode, b: MapNode): number {
  const x = a.ticket.due_on ?? "9999-12-31";
  const y = b.ticket.due_on ?? "9999-12-31";
  if (x !== y) return x < y ? -1 : 1;
  return a.ticket.number.localeCompare(b.ticket.number, "ja", { numeric: true });
}

const sorted = (nodes: readonly MapNode[]): MapNode[] => [...nodes].sort(byDue);
const count = (nodes: readonly MapNode[], state: MapState): number => nodes.filter((n) => n.state === state).length;

function parentBands(graph: MapGraph, shown: ReadonlySet<string>): MapBand[] {
  const all = [...graph.nodes.values()];
  const byId = new Map(all.map((n) => [n.ticket.id, n.ticket] as const));
  const rootOf = (n: MapNode): string => parentsOf(byId, n.ticket.id).at(-1)?.id ?? n.ticket.id;
  const nodesOf = (ids: readonly string[]): MapNode[] => ids.flatMap((id) => graph.nodes.get(id) ?? []);

  const blocksOf = (head: MapNode, seen: ReadonlySet<string>): MapBlock[] => {
    const kids = sorted(nodesOf(head.kids)).filter((k) => !seen.has(k.ticket.id));
    const cards = kids.filter((k) => k.kids.length === 0 && shown.has(k.ticket.id)).map((k) => k.ticket.id);
    const headOn = shown.has(head.ticket.id);
    const own = cards.length > 0 || headOn ? [{ headId: head.ticket.id, headOn, ids: cards }] : [];
    const next = new Set([...seen, head.ticket.id]);
    return [...own, ...kids.filter((k) => k.kids.length > 0).flatMap((k) => blocksOf(k, next))];
  };

  const roots = all.filter((n) => n.kids.length > 0 && rootOf(n) === n.ticket.id);
  const bands = sorted(roots).map((root): MapBand => {
    const id = root.ticket.id;
    const inside = all.filter((n) => n.ticket.id !== id && rootOf(n) === id);
    return {
      key: id,
      name: `${root.ticket.number} ${root.ticket.title}`,
      headId: id,
      blocks: blocksOf(root, new Set()),
      total: inside.length,
      done: count(inside, "done"),
    };
  });
  const rootIds = new Set(roots.map((n) => n.ticket.id));
  const alone = all.filter((n) => !rootIds.has(rootOf(n)));
  return [...bands, ...valueBand(NONE, NONE_NAME.parent, alone, shown)];
}

function valueBand(key: string, name: string, nodes: readonly MapNode[], shown: ReadonlySet<string>): MapBand[] {
  if (nodes.length === 0) return [];
  const ids = sorted(nodes)
    .filter((n) => shown.has(n.ticket.id))
    .map((n) => n.ticket.id);
  return [
    {
      key,
      name,
      headId: null,
      blocks: [{ headId: null, headOn: false, ids }],
      total: nodes.length,
      done: count(nodes, "done"),
    },
  ];
}

function valueOf(n: MapNode, by: BandBy): { id: string; name: string } | null {
  const { stage, milestone, assignee } = n.ticket;
  if (by === "stage") return stage ? { id: stage.id, name: stage.name } : null;
  if (by === "milestone") return milestone ?? null;
  return assignee ? { id: assignee.id, name: assignee.display_name } : null;
}

function valueBands(graph: MapGraph, by: BandBy, shown: ReadonlySet<string>): MapBand[] {
  const all = by === "stage" ? [...graph.nodes.values()] : sorted([...graph.nodes.values()]);
  const groups = new Map<string, { name: string; nodes: MapNode[] }>();
  for (const n of all) {
    const v = valueOf(n, by) ?? { id: NONE, name: NONE_NAME[by] };
    const g = groups.get(v.id);
    groups.set(v.id, { name: v.name, nodes: [...(g?.nodes ?? []), n] });
  }
  const place = ([id, g]: [string, { nodes: MapNode[] }]): number => {
    if (id === NONE) return Number.MAX_SAFE_INTEGER;
    if (by !== "stage") return 0;
    const key = g.nodes[0]?.ticket.stage?.key ?? "";
    if (key === "done") return STAGE_ORDER.length + 1;
    const at = STAGE_ORDER.indexOf(key);
    return at < 0 ? STAGE_ORDER.length : at;
  };
  return [...groups].sort((a, b) => place(a) - place(b)).flatMap(([id, g]) => valueBand(id, g.name, g.nodes, shown));
}

/** 帯の並び。shown は絞り込みに残ったチケット。中に 1 件も残らない帯は出さない */
export function bandsOf(graph: MapGraph, by: BandBy, shown: ReadonlySet<string>): MapBand[] {
  const bands = by === "parent" ? parentBands(graph, shown) : valueBands(graph, by, shown);
  return bands.filter((b) => b.blocks.some((x) => x.ids.length > 0 || x.headOn));
}
