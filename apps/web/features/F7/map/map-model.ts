// チケットの地図の中身（K-2073）。今ある口の答え（listTickets の行・つながり）から、印と前後を出す純な関数。口も時計も読まない。
//   つながりは ticket_links の follows だけを見る：from＝あとに続く方・to＝先にやる方。
//   待つ物が 1 つでも残っていれば「始められる」と出さない。上の親に付いた待つ物は下の子にも当てる。
//   先にやる物が地図に無い・見えない時は、終わったと分からないので待つ物に数える
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import type { ApiLink } from "@/features/F4/links/link-search";

/** 地図の 1 件：一覧の口の行のうち使う欄。milestone は口の行にまだ無い（渡されなければ「マイルストーンなし」） */
export type MapTicket = Pick<ListItem, "id" | "number" | "title" | "stage" | "due_on" | "overdue"> &
  Partial<Pick<ListItem, "assignee" | "parent_ticket_id" | "stuck" | "handed">> & {
    milestone?: { id: string; name: string } | null;
  };

/** 矢印の出どころ：text＝本文に順番が書いてある・guess＝本文の中身から読み取った推測・hand＝人が足した・確かめた物（書いていなければ hand） */
export type LinkSource = "text" | "guess" | "hand";
/** 矢印の根拠：どのチケットの本文の、どの一文か */
export interface LinkBasis {
  number: string;
  quote: string;
  /** 本文が空で、題名に書いてある時 */
  inTitle?: boolean;
  /** 推測の時の、読み取った訳 */
  why?: string;
}

/** つながり 1 本（ticket_links の行と同じ欄の名前） */
export interface MapLink {
  id: string;
  kind: "follows" | "related" | "derived_from";
  /** あとに続く方 */
  from_ticket_id: string;
  /** 先にやる方 */
  to_ticket_id: string;
  /** 地図に無い相手（別のグループ・見えないチケット）。done は終わったと分かる時だけ true */
  outside?: { number: string; title: string | null; done: boolean };
  source?: LinkSource;
  /** 動線だけの地図で子の線に直した時の、元の矢印の id */
  origin?: string;
  basis?: LinkBasis;
}
export const sourceOf = (l: MapLink): LinkSource => l.source ?? "hand";
export const SOURCE_LABEL: Readonly<Record<LinkSource, string>> = {
  text: "本文に書いてある",
  guess: "本文からの推測",
  hand: "人が決めた",
};

export type MapState = "ready" | "waiting" | "doing" | "done";
export const STATES: readonly MapState[] = ["ready", "doing", "waiting", "done"];
export const STATE_LABEL: Readonly<Record<MapState, string>> = {
  ready: "始められる",
  waiting: "待っている",
  doing: "進めている",
  done: "終わった",
};

/** 先にやる物 1 つ */
export interface MapWait {
  id: string;
  linkId: string;
  number: string;
  title: string;
  done: boolean;
  /** 推測の矢印。待つ物には数えない（確かめるまで「待っている」にしない） */
  guess: boolean;
  /** 上の親に付いた待ちなら、その親の番号 */
  via: string | null;
}
/** つながりのほかの、待っている訳（kids＝下のチケットがどれも待っている） */
export type HoldReason = "hold" | "approval" | "handed" | "stuck" | "kids";

export interface MapNode {
  ticket: MapTicket;
  state: MapState;
  waits: readonly MapWait[];
  /** 終わっていない先の物の数（推測は数えない） */
  open: number;
  hold: HoldReason | null;
  /** あとに続く物 */
  next: readonly { id: string; linkId: string }[];
  kids: readonly string[];
}
export interface MapGraph {
  nodes: ReadonlyMap<string, MapNode>;
  links: readonly MapLink[];
}

const DONE = "done";
const TODO = "todo";
/** 状態の鍵。会社が足した状態は鍵が無いので、未着手でも終わりでもない物として扱う */
const stageKey = (t: MapTicket): string => (t.stage ? (t.stage.key ?? "custom") : TODO);
const isDone = (t: MapTicket): boolean => stageKey(t) === DONE;

/** 上の親を近い順に。親の輪が在っても止まる */
export function parentsOf(byId: ReadonlyMap<string, MapTicket>, id: string): MapTicket[] {
  const out: MapTicket[] = [];
  const seen = new Set([id]);
  let up = byId.get(id)?.parent_ticket_id;
  while (up && !seen.has(up)) {
    const t = byId.get(up);
    if (!t) break;
    out.push(t);
    seen.add(up);
    up = t.parent_ticket_id;
  }
  return out;
}

interface Judge {
  state: MapState;
  hold: HoldReason | null;
}

function holdOf(t: MapTicket): HoldReason | null {
  const key = stageKey(t);
  if (key === "hold") return "hold";
  if (key === "awaiting_approval") return "approval";
  if (t.handed) return "handed";
  return t.stuck ? "stuck" : null;
}

function groupBy<T>(items: readonly T[], keyOf: (x: T) => string | null | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of items) {
    const key = keyOf(x);
    if (!key) continue;
    out.set(key, [...(out.get(key) ?? []), x]);
  }
  return out;
}

/** 待つ物として数えるか：終わっていない・推測でない */
export const isOpen = (w: MapWait): boolean => !w.done && !w.guess;

export function buildGraph(tickets: readonly MapTicket[], links: readonly MapLink[]): MapGraph {
  const byId = new Map(tickets.map((t) => [t.id, t] as const));
  const follows = links.filter((l) => l.kind === "follows");
  const before = groupBy(follows, (l) => l.from_ticket_id);
  const after = groupBy(follows, (l) => l.to_ticket_id);
  const kids = groupBy(tickets, (t) => t.parent_ticket_id);

  const waitOf = (l: MapLink, via: string | null): MapWait => {
    const t = byId.get(l.to_ticket_id);
    return {
      id: l.to_ticket_id,
      linkId: l.id,
      number: t?.number ?? l.outside?.number ?? "",
      title: t?.title ?? l.outside?.title ?? "見られないチケット",
      done: t ? isDone(t) : (l.outside?.done ?? false),
      guess: sourceOf(l) === "guess",
      via,
    };
  };
  const waitsOf = (t: MapTicket): MapWait[] => {
    const own = (before.get(t.id) ?? []).map((l) => waitOf(l, null));
    const above = parentsOf(byId, t.id).flatMap((p) => (before.get(p.id) ?? []).map((l) => waitOf(l, p.number)));
    // 同じ相手が 2 つあれば、はっきりした方を残す
    return [...own, ...above]
      .sort((a, b) => Number(a.guess) - Number(b.guess))
      .filter((w, i, all) => w.id !== t.id && all.findIndex((x) => x.id === w.id) === i);
  };
  const waits = new Map(tickets.map((t) => [t.id, waitsOf(t)] as const));
  const openOf = (id: string): number => (waits.get(id) ?? []).filter(isOpen).length;

  const judged = new Map<string, Judge>();
  const judge = (t: MapTicket): Judge => {
    const known = judged.get(t.id);
    if (known) return known;
    judged.set(t.id, { state: "ready", hold: null }); // 親の輪が在っても止まる
    const value = judgeNew(t);
    judged.set(t.id, value);
    return value;
  };
  const judgeNew = (t: MapTicket): Judge => {
    const key = stageKey(t);
    const hold = holdOf(t);
    if (key === DONE) return { state: "done", hold: null };
    if (hold) return { state: "waiting", hold };
    if (key !== TODO) return { state: "doing", hold: null };
    if (openOf(t.id) > 0) return { state: "waiting", hold: null };
    const under = (kids.get(t.id) ?? []).map((k) => judge(k).state);
    const left = under.filter((s) => s !== "done");
    if (left.length > 0 && left.every((s) => s === "waiting")) return { state: "waiting", hold: "kids" };
    return { state: under.some((s) => s === "done" || s === "doing") ? "doing" : "ready", hold: null };
  };

  const nodes = new Map<string, MapNode>();
  for (const t of tickets) {
    nodes.set(t.id, {
      ticket: t,
      ...judge(t),
      waits: waits.get(t.id) ?? [],
      open: openOf(t.id),
      next: (after.get(t.id) ?? [])
        .filter((l) => byId.has(l.from_ticket_id))
        .map((l) => ({ id: l.from_ticket_id, linkId: l.id })),
      kids: (kids.get(t.id) ?? []).map((k) => k.id),
    });
  }
  return { nodes, links: follows };
}

/** 片方の向きにたどった全部（自分は含まない）。waits＝先にやる物・next＝あとに続く物 */
export function walkOf(graph: MapGraph, id: string, way: "waits" | "next"): ReadonlySet<string> {
  const seen = new Set([id]);
  const queue = [id];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const x of graph.nodes.get(at)?.[way] ?? []) {
      if (seen.has(x.id)) continue;
      seen.add(x.id);
      queue.push(x.id);
    }
  }
  seen.delete(id);
  return seen;
}

/** 前と後をたどった全部（自分を含む）。親を選んだ時は直の子も入れる */
export const chainOf = (graph: MapGraph, id: string): ReadonlySet<string> =>
  new Set([id, ...(graph.nodes.get(id)?.kids ?? []), ...walkOf(graph, id, "waits"), ...walkOf(graph, id, "next")]);

/** 直のつながりの数（親から受けた待ちは数えない） */
export const linkCounts = (n: MapNode): { before: number; after: number } => ({
  before: n.waits.filter((w) => w.via === null).length,
  after: n.next.length,
});

export type LinkProblem = "same" | "duplicate" | "cycle" | "family";
export const LINK_PROBLEM: Readonly<Record<LinkProblem, string>> = {
  same: "同じチケットの間には矢印を付けません",
  duplicate: "この矢印はもうあります",
  cycle: "先と後がひと回りしてしまうので、この矢印は付けられません。違う方の矢印を先に外してください",
  family: "親と、その下のチケットの間には矢印を付けません",
};

/** つないでよいか。同じ・重なり・輪の断り方は口（app.ticket_link_put）と同じ */
export function linkProblem(graph: MapGraph, beforeId: string, afterId: string): LinkProblem | null {
  if (beforeId === afterId) return "same";
  const byId = new Map([...graph.nodes].map(([id, n]) => [id, n.ticket] as const));
  const related = (a: string, b: string): boolean => parentsOf(byId, a).some((p) => p.id === b);
  if (related(beforeId, afterId) || related(afterId, beforeId)) return "family";
  if (graph.links.some((l) => l.to_ticket_id === beforeId && l.from_ticket_id === afterId)) return "duplicate";
  const seen = new Set<string>();
  const queue = [beforeId];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    if (at === afterId) return "cycle";
    if (seen.has(at)) continue;
    seen.add(at);
    queue.push(...(graph.nodes.get(at)?.waits ?? []).map((w) => w.id));
  }
  return null;
}

/** 今ある口（listTicketLinks）の、チケット 1 件から見た答え → 地図の線。1 件も地図に無い物・関連・派生元は出さない */
export function linksFromApi(ticketId: string, answer: readonly ApiLink[]): MapLink[] {
  return answer
    .filter((l) => l.kind === "follows")
    .map((l) => {
      const other = l.other.id ?? `hidden:${l.other.number}`;
      const before = l.side === "before";
      return {
        id: l.id,
        kind: l.kind,
        from_ticket_id: before ? other : ticketId,
        to_ticket_id: before ? ticketId : other,
        outside: { number: l.other.number, title: l.other.title, done: l.other.stage?.key === DONE },
      };
    });
}

/** 「次にやる事」。推測の先の物が残っていれば、確かめる事も添える */
export function nextStepOf(node: MapNode): string {
  const maybe = node.state === "ready" ? node.waits.filter((w) => w.guess && !w.done) : [];
  const first = maybe[0]?.number;
  if (!first) return mainStepOf(node);
  const names = maybe.length > 1 ? `${first} など ${maybe.length} 件` : `${first} `;
  return `始められます。ただし、本文からは ${names}が先と読めます。合っているかを確かめます。`;
}
function mainStepOf(node: MapNode): string {
  const first = node.waits.find(isOpen);
  const name = first ? `${first.number}「${first.title}」` : "";
  if (node.state === "done") return "終わっています。";
  if (node.hold === "hold") return "保留になっています。また始められるかを確かめます。";
  if (node.hold === "approval") return "承認を待っています。承認する人の返事を待ちます。";
  if (node.hold === "handed") return "渡した相手の返事を待っています。";
  if (node.hold === "stuck") return "詰まっています。困っている事をやり取りで確かめます。";
  if (node.hold === "kids") return "下のチケットが、どれも待っています。下のチケットの待つ物から終わらせます。";
  if (node.state === "waiting") return `先に ${name}を終わらせます。`;
  if (node.state === "doing")
    return first ? `進めていますが、先の ${name}がまだ終わっていません。` : "このまま進めて、終わらせます。";
  if (node.ticket.assignee === null) return "始められます。まず担当者を決めます。";
  return node.ticket.overdue
    ? "始められます。期限を過ぎているので、すぐ始めるか期限を見直します。"
    : "始められます。待つ物はありません。";
}
