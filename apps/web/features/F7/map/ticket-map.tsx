"use client";
// チケットの地図（K-2073・ロードマップ型の見え方）。今あるチケット（listTickets の行）とつながり（ticket_links の follows）だけから描く。
//   口は呼ばない：読んだ物を渡され、開く・矢印を足す・外す・確かめるは呼び手に渡す（渡されない操作は出さない）。
//   PC は地図から、スマホ（767 以下）は一覧の形から始まる。どちらの形でも「地図・一覧」で替えられる
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Button, Callout, Empty, notify } from "@/components/k";
import { matchesSearch } from "@/lib/fold-for-search";
import { usePhone } from "@/lib/use-phone";
import { bandsOf, type BandBy, type MapBand } from "./map-bands";
import { MapCanvas } from "./map-canvas";
import { flowBand, flowGraph, flowOf } from "./map-flow";
import { flowLayout, layoutOf } from "./map-layout";
import { MapList } from "./map-list";
import {
  LINK_PROBLEM,
  SOURCE_LABEL,
  STATES,
  buildGraph,
  linkProblem,
  sourceOf,
  type MapGraph,
  type MapLink,
  type MapNode,
  type MapState,
  type MapTicket,
} from "./map-model";
import { MapSide } from "./map-side";
import { FIRST_FILTER, MapTools, type MapFilter, type MapForm } from "./map-tools";
import "./map.css";

export interface TicketMapProps {
  tickets: readonly MapTicket[];
  links: readonly MapLink[];
  onOpen?: (t: MapTicket) => void;
  /** 自動の矢印が違う時に、人が足す：先にやる物・あとに続く物。付けてよいかはここへ来る前に確かめてある */
  onConnect?: (beforeId: string, afterId: string) => void;
  onDisconnect?: (linkId: string) => void;
  /** 推測の矢印が合っていると確かめた */
  onConfirm?: (linkId: string) => void;
  defaultBy?: BandBy;
  /** スマホの形で描く（下絵用。渡さなければ画面の幅で決める） */
  phone?: boolean;
  /** 最初に選んでおく物（チケットの番号）。only は「動線だけ見る」の形で開く */
  first?: { number: string; only: boolean };
}

const SOURCES = ["text", "guess", "hand"] as const;

const fits = (n: MapNode, f: MapFilter): boolean =>
  (f.showDone || n.state !== "done") && (f.states.length === 0 || f.states.includes(n.state));

const inBands = (bands: readonly MapBand[], id: string): boolean =>
  bands.some((b) => b.headId === id || b.blocks.some((x) => x.headId === id || x.ids.includes(id)));

/** 1 つのチケットの動線だけの地図。地図に 2 件以上出せない時は無い */
function useFlow(graph: MapGraph, at: string | null) {
  return useMemo(() => {
    const self = at === null ? undefined : graph.nodes.get(at);
    if (!self) return null;
    const only = flowGraph(graph, flowOf(graph, self.ticket.id));
    if (only.nodes.size < 2) return null;
    const bands = [flowBand(only, `${self.ticket.number} の動線`)];
    return { id: self.ticket.id, number: self.ticket.number, graph: only, bands, layout: flowLayout(only, bands) };
  }, [graph, at]);
}

/** 小窓・選ぶ欄・書く欄の中の Esc は、その物を閉じるための物 */
const ownEsc = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('input, [role="listbox"], [role="dialog"]') !== null;

export function TicketMap(p: TicketMapProps) {
  const { tickets, links, onOpen, onConnect, onDisconnect, onConfirm, defaultBy, phone, first } = p;
  const narrow = usePhone();
  const onPhone = phone ?? narrow ?? false;
  const [filter, setFilter] = useState<MapFilter>({ ...FIRST_FILTER, by: defaultBy ?? FIRST_FILTER.by });
  const [form, setForm] = useState<MapForm | null>(null);
  const [picked, setPicked] = useState<string | null>(
    () => tickets.find((t) => t.number === first?.number)?.id ?? null,
  );
  const [flowAt, setFlowAt] = useState<string | null>(first?.only ? picked : null);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const shape = form ?? (onPhone ? "list" : "map");

  const graph = useMemo(() => buildGraph(tickets, links), [tickets, links]);
  const nodes = useMemo(() => [...graph.nodes.values()], [graph]);
  const counts = useMemo(
    () =>
      Object.fromEntries(STATES.map((s) => [s, nodes.filter((n) => n.state === s).length])) as Record<MapState, number>,
    [nodes],
  );
  const allBands = useMemo(() => bandsOf(graph, filter.by, new Set(graph.nodes.keys())), [graph, filter.by]);
  const filtered = useMemo(() => {
    const shown = new Set(nodes.filter((n) => fits(n, filter)).map((n) => n.ticket.id));
    const some = bandsOf(graph, filter.by, shown);
    return filter.bands.length === 0 ? some : some.filter((b) => filter.bands.includes(b.key));
  }, [graph, nodes, filter]);
  const whole = useMemo(() => layoutOf(graph, filtered), [graph, filtered]);
  const flow = useFlow(graph, flowAt);
  const layout = flow?.layout ?? whole;
  const bands = flow?.bands ?? filtered;

  const query = useDeferredValue(filter.query).trim();
  const hits = useMemo(() => {
    if (!query) return null;
    const on = [...layout.placed.values()].sort((a, b) => a.y - b.y || a.x - b.x);
    return new Set(
      on.flatMap(({ id }) => {
        const t = graph.nodes.get(id)?.ticket;
        return t && matchesSearch([t.number, t.title], query) ? [id] : [];
      }),
    );
  }, [query, layout, graph]);

  const selected = picked !== null && layout.placed.has(picked) ? picked : null;
  const node = selected ? graph.nodes.get(selected) : undefined;
  const from = linkFrom ? graph.nodes.get(linkFrom) : undefined;

  const connect = useCallback(
    (before: string, after: string): void => {
      const problem = linkProblem(graph, before, after);
      if (problem) notify(LINK_PROBLEM[problem]);
      else onConnect?.(before, after);
    },
    [graph, onConnect],
  );
  /** 選ぶ。動線の外なら全部の地図に戻し、絞り込みで隠れているなら絞り込みを外す（押したのに何も出ない、を作らない） */
  const pick = (id: string | null): void => {
    setPicked(id);
    if (id === null || layout.placed.has(id)) return;
    setFlowAt(null);
    if (!inBands(filtered, id)) setFilter({ ...FIRST_FILTER, by: filter.by });
  };
  /** 絞り方を替えたら、全部の地図に戻す（探す字だけは、動線の中でも使える） */
  const onFilter = (next: MapFilter): void => {
    if (next.query === filter.query) setFlowAt(null);
    setFilter(next);
  };
  const flowOn = flow !== null;
  useEffect(() => {
    if (!flowOn) return;
    const on = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !e.defaultPrevented && !ownEsc(e.target)) setFlowAt(null);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [flowOn]);
  const stopLink = useCallback(() => setLinkFrom(null), []);
  const nextHit = (): void => {
    const all = [...(hits ?? [])];
    const at = selected ? all.indexOf(selected) : -1;
    const next = all[(at + 1) % Math.max(1, all.length)];
    if (next) setPicked(next);
  };
  const pickRow = (id: string): void => {
    if (linkFrom) {
      connect(linkFrom, id);
      setLinkFrom(null);
    } else setPicked(id === selected ? null : id);
  };

  if (tickets.length === 0)
    return (
      <div className="k-root k-f7-map k-fixed-scroll">
        <Empty title="チケットがまだありません">チケットを作ると、ここに地図が出ます。</Empty>
      </div>
    );

  const side = node ? (
    <MapSide
      graph={graph}
      node={node}
      onPick={pick}
      onClose={() => setPicked(null)}
      onOpen={onOpen}
      onLink={onConnect ? () => setLinkFrom(linkFrom ? null : node.ticket.id) : undefined}
      onConfirm={onConfirm}
      onUnlink={onDisconnect}
      linking={linkFrom !== null}
      only={flow?.id === node.ticket.id}
      onOnly={() => setFlowAt(node.ticket.id)}
    />
  ) : null;
  const nothing =
    bands.length === 0 || (shape === "list" && hits?.size === 0) ? (
      <div className="k-f7-map-none">
        <Empty
          title="合うチケットがありません"
          action={
            <Button variant="outlined" onClick={() => setFilter({ ...FIRST_FILTER, by: filter.by })}>
              絞り込みを外す
            </Button>
          }
        >
          絞り込みか、探す字を替えてください。
        </Empty>
      </div>
    ) : null;

  return (
    <div className="k-root k-f7-map k-fixed" data-phone={onPhone || undefined}>
      <MapTools
        filter={filter}
        onFilter={onFilter}
        bands={allBands}
        counts={counts}
        form={shape}
        onForm={setForm}
        hitCount={hits?.size ?? null}
        onNextHit={nextHit}
      />
      <p className="k-f7-map-sum">
        {`チケット ${nodes.length} 件・矢印 ${graph.links.length} 本`}
        {SOURCES.map((s) => {
          const count = graph.links.filter((l) => sourceOf(l) === s).length;
          return count > 0 ? (
            <span key={s} className="k-f7-map-legend" data-source={s}>{`${SOURCE_LABEL[s]} ${count} 本`}</span>
          ) : null;
        })}
        <span className="k-f7-map-dim">矢印を押すと、元になった一文が出ます。推測の矢印は、待つ物に数えません</span>
      </p>
      {graph.links.length === 0 ? (
        <Callout title="順番が書かれた本文がまだありません">
          矢印は、本文の「〜の後」「〜が終わってから」から自動で付きます。今は待つ物が分からないので、未着手のチケットは「始められる」と出ています。
        </Callout>
      ) : null}
      {from ? (
        <div className="k-f7-map-linking" role="status">
          <span>{`${from.ticket.number}「${from.ticket.title}」が終わったら始めるチケットを選んでください`}</span>
          <Button size="sm" variant="outlined" onClick={stopLink}>
            足すのをやめる
          </Button>
        </div>
      ) : null}
      {flow ? (
        <div className="k-f7-map-linking" role="status">
          <span>{`${flow.number} の動線だけを見ています（${flow.graph.nodes.size} 件）`}</span>
          <Button size="sm" variant="outlined" onClick={() => setFlowAt(null)}>
            全部に戻す
          </Button>
        </div>
      ) : null}
      <div className="k-f7-map-body k-fixed">
        {shape === "map" ? (
          <MapCanvas
            graph={flow?.graph ?? graph}
            layout={layout}
            resetKey={flow ? `flow|${flow.id}` : `${filter.by}|${filter.bands.join(",")}`}
            only={flow !== null}
            selected={selected}
            onSelect={pick}
            hits={hits}
            linkFrom={linkFrom}
            onLinkCancel={stopLink}
            onConnect={onConnect ? connect : undefined}
            onConfirm={onConfirm}
            onUnlink={onDisconnect}
          >
            {nothing}
          </MapCanvas>
        ) : (
          <div className="k-f7-map-scroll k-fixed-scroll">
            {nothing}
            <MapList
              graph={graph}
              bands={bands}
              hits={hits}
              selected={selected}
              linkFrom={linkFrom}
              onPick={pickRow}
              {...(onPhone ? { under: side } : {})}
            />
          </div>
        )}
        {onPhone && shape === "list" ? null : side}
      </div>
    </div>
  );
}
