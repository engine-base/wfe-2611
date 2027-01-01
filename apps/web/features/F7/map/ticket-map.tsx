"use client";
// チケットの地図（K-2073・ロードマップ型の見え方）。今あるチケット（listTickets の行）とつながり（ticket_links の follows）だけから描く。
//   口は呼ばない：読んだ物を渡され、開く・つなぐ・外すは呼び手に渡す（渡されない操作は出さない）。
//   PC は地図から、スマホ（767 以下）は一覧の形から始まる。どちらの形でも「地図・一覧」で替えられる
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { Button, Callout, Empty, notify } from "@/components/k";
import { matchesSearch } from "@/lib/fold-for-search";
import { usePhone } from "@/lib/use-phone";
import { bandsOf, type BandBy } from "./map-bands";
import { MapCanvas } from "./map-canvas";
import { layoutOf } from "./map-layout";
import { MapList } from "./map-list";
import {
  LINK_PROBLEM,
  STATES,
  buildGraph,
  linkProblem,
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
  /** 先にやる物・あとに続く物。つないでよいかはここへ来る前に確かめてある */
  onConnect?: (beforeId: string, afterId: string) => void;
  onDisconnect?: (linkId: string) => void;
  defaultBy?: BandBy;
  /** スマホの形で描く（下絵用。渡さなければ画面の幅で決める） */
  phone?: boolean;
}

const fits = (n: MapNode, f: MapFilter): boolean =>
  (f.showDone || n.state !== "done") && (f.states.length === 0 || f.states.includes(n.state));

export function TicketMap({ tickets, links, onOpen, onConnect, onDisconnect, defaultBy, phone }: TicketMapProps) {
  const narrow = usePhone();
  const onPhone = phone ?? narrow ?? false;
  const [filter, setFilter] = useState<MapFilter>({ ...FIRST_FILTER, by: defaultBy ?? FIRST_FILTER.by });
  const [form, setForm] = useState<MapForm | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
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
  const bands = useMemo(() => {
    const shown = new Set(nodes.filter((n) => fits(n, filter)).map((n) => n.ticket.id));
    const some = bandsOf(graph, filter.by, shown);
    return filter.bands.length === 0 ? some : some.filter((b) => filter.bands.includes(b.key));
  }, [graph, nodes, filter]);
  const layout = useMemo(() => layoutOf(graph, bands), [graph, bands]);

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
      onPick={setPicked}
      onClose={() => setPicked(null)}
      onOpen={onOpen}
      onLink={onConnect ? () => setLinkFrom(linkFrom ? null : node.ticket.id) : undefined}
      onUnlink={onDisconnect}
      linking={linkFrom !== null}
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
        onFilter={setFilter}
        bands={allBands}
        counts={counts}
        form={shape}
        onForm={setForm}
        hitCount={hits?.size ?? null}
        onNextHit={nextHit}
      />
      <p className="k-f7-map-sum">
        {`チケット ${nodes.length} 件・つながり ${graph.links.length} 本`}
        <span className="k-f7-map-dim">矢印の元が先にやる物、矢印の先があとに続く物です</span>
      </p>
      {graph.links.length === 0 ? (
        <Callout title="つながりがまだありません">
          待つ物が分からないので、未着手のチケットは全部「始められる」と出ています。先にやる物とあとに続く物をつなぐと、待つ順番が出ます。
        </Callout>
      ) : null}
      {from ? (
        <div className="k-f7-map-linking" role="status">
          <span>{`${from.ticket.number}「${from.ticket.title}」が終わったら始めるチケットを選んでください`}</span>
          <Button size="sm" variant="outlined" onClick={stopLink}>
            つなぐのをやめる
          </Button>
        </div>
      ) : null}
      <div className="k-f7-map-body k-fixed">
        {shape === "map" ? (
          <MapCanvas
            graph={graph}
            layout={layout}
            resetKey={`${filter.by}|${filter.bands.join(",")}`}
            selected={selected}
            onSelect={setPicked}
            hits={hits}
            linkFrom={linkFrom}
            onLinkCancel={stopLink}
            onConnect={onConnect ? connect : undefined}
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
