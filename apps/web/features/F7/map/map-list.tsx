"use client";
// 地図の一覧の形（K-2073）：地図と同じ帯・同じ絞り込みを、縦の並びで出す。スマホはこの形から始まり、押した行のすぐ下に中身が開く
import { Flame } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { ColorTag, colorOf } from "@/components/k";
import { mmdd } from "@/features/F4/ticket-list/list-table";
import type { MapBand } from "./map-bands";
import type { MapGraph, MapNode } from "./map-model";
import { StateTag } from "./state-tag";

const PERCENT = 100;

export interface MapListProps {
  graph: MapGraph;
  bands: readonly MapBand[];
  /** 探した字に当たった物だけを出す（探していなければ null） */
  hits: ReadonlySet<string> | null;
  selected: string | null;
  linkFrom: string | null;
  onPick: (id: string) => void;
  /** 選んだ行のすぐ下に出す物（スマホ）。無ければ横の面に出す */
  under?: ReactNode;
}

function Row({ n, p }: { n: MapNode; p: MapListProps }) {
  const t = n.ticket;
  const on = p.selected === t.id;
  const late = t.overdue && n.state !== "done";
  return (
    <li>
      <button
        type="button"
        className="k-f7-map-item"
        data-map-row={t.id}
        data-selected={on || undefined}
        data-target={(p.linkFrom !== null && p.linkFrom !== t.id) || undefined}
        aria-expanded={p.under !== undefined ? on : undefined}
        aria-pressed={p.under === undefined ? on : undefined}
        onClick={() => p.onPick(t.id)}
      >
        <StateTag state={n.state} />
        <span className="k-f7-map-item-title">
          <span className="k-f7-map-dim">{t.number}</span> {t.title}
        </span>
        <span className="k-f7-map-item-meta">
          {n.open > 0 ? <span>待つ物 {n.open} 件</span> : null}
          {t.stage ? (
            <ColorTag size="sm" color={colorOf(t.stage)}>
              {t.stage.name}
            </ColorTag>
          ) : null}
          {t.assignee ? <span>{t.assignee.display_name}</span> : null}
          {t.due_on ? (
            <span className="k-f7-map-item-due" data-late={late || undefined}>
              {late ? <Flame size={14} role="img" aria-label="期限切れ" /> : null}
              {mmdd(t.due_on)}
            </span>
          ) : null}
        </span>
      </button>
      {on && p.under ? p.under : null}
    </li>
  );
}

export function MapList(p: MapListProps) {
  const keep = (id: string): boolean => !p.hits || p.hits.has(id);
  const nodesOf = (ids: readonly string[]): MapNode[] => ids.filter(keep).flatMap((id) => p.graph.nodes.get(id) ?? []);
  // 動線や待つ物から移った行を、見える所へ（もう見えている行は動かさない）
  const box = useRef<HTMLDivElement>(null);
  const shape = p.bands[0]?.key;
  useEffect(() => {
    if (p.selected === null) return;
    const row = box.current?.querySelector(`[data-map-row="${CSS.escape(p.selected)}"]`);
    const r = row?.getBoundingClientRect();
    if (r && (r.top < 0 || r.bottom > window.innerHeight)) row?.scrollIntoView({ block: "start" });
  }, [p.selected, shape]);
  return (
    <div ref={box} className="k-f7-map-list">
      {p.bands.map((b) => {
        const blocks = b.blocks
          .map((x) => ({ headId: x.headId, rows: nodesOf(x.headId && x.headOn ? [x.headId, ...x.ids] : x.ids) }))
          .filter((x) => x.rows.length > 0);
        if (blocks.length === 0) return null;
        return (
          <section key={b.key} className="k-f7-map-list-band" aria-label={b.name}>
            <header>
              <h2>{b.name}</h2>
              <progress
                className="k-f7-map-progress"
                max={PERCENT}
                value={b.total > 0 ? (b.done / b.total) * PERCENT : 0}
                aria-label={`${b.name} の進み具合`}
              />
              <span className="k-f7-map-dim">{`${b.total} 件のうち ${b.done} 件が終わった`}</span>
            </header>
            <ul>{blocks.flatMap((x) => x.rows.map((n) => <Row key={n.ticket.id} n={n} p={p} />))}</ul>
          </section>
        );
      })}
    </div>
  );
}
