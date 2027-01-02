"use client";
// 選んだチケットの横の面（K-2073）：次にやる事・動線（前から後ろまで）・待っている物・終わると動く物・開く・つなぐ。地図でも一覧の形でも同じ物を出す
import { ArrowRight, Link2, X } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Button, ColorTag, PersonName, colorOf } from "@/components/k";
import { mmdd } from "@/features/F4/ticket-list/list-table";
import { flowOf, sizeOf } from "./map-flow";
import { nextStepOf, type MapGraph, type MapNode, type MapState, type MapTicket } from "./map-model";
import { MapPath } from "./map-path";
import { StateTag } from "./state-tag";

export interface MapSideProps {
  graph: MapGraph;
  node: MapNode;
  onPick: (id: string) => void;
  onClose: () => void;
  onOpen?: ((t: MapTicket) => void) | undefined;
  /** 「あとに続く物をつなぐ」を押した。無ければ出さない */
  onLink?: (() => void) | undefined;
  onUnlink?: ((linkId: string) => void) | undefined;
  /** つなぐ相手を選んでいる間 */
  linking: boolean;
  /** 地図がこのチケットの動線だけになっている */
  only: boolean;
  /** 「動線だけ見る」。戻すのは地図の上の帯と Esc */
  onOnly: () => void;
}

function Part({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="k-f7-map-side-part">
      <h3>
        {title}
        {count !== undefined ? <span className="k-f7-map-dim">{count} 件</span> : null}
      </h3>
      {children}
    </section>
  );
}

function RowButton({
  state,
  number,
  title,
  note,
  onPick,
  onUnlink,
}: {
  state: MapState | null;
  number: string;
  title: string;
  note?: string;
  onPick?: () => void;
  onUnlink?: () => void;
}) {
  const body = (
    <>
      <span className="k-f7-map-row-head">
        <span className="k-f7-map-dim">{number}</span>
        {state ? <StateTag state={state} /> : null}
      </span>
      <span className="k-f7-map-row-title">{title}</span>
      {note ? <span className="k-f7-map-dim">{note}</span> : null}
    </>
  );
  return (
    <li className="k-f7-map-row">
      {onPick ? (
        <button type="button" className="k-f7-map-row-main" onClick={onPick}>
          {body}
        </button>
      ) : (
        <span className="k-f7-map-row-main">{body}</span>
      )}
      {onUnlink ? (
        <button
          type="button"
          className="k-f7-map-icon-btn"
          aria-label={`${number} とのつながりを外す`}
          title="つながりを外す"
          onClick={onUnlink}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

function Waits({ graph, node, onPick, onUnlink }: Pick<MapSideProps, "graph" | "node" | "onPick" | "onUnlink">) {
  if (node.waits.length === 0) return <p className="k-f7-map-dim">先にやるチケットは、つながれていません。</p>;
  const rows = [...node.waits].sort((a, b) => Number(a.done) - Number(b.done));
  return (
    <ul className="k-f7-map-rows">
      {rows.map((w) => {
        const there = graph.nodes.get(w.id);
        const note = w.via ? `親の ${w.via} が待っています` : there ? "" : "この地図の外のチケット";
        return (
          <RowButton
            key={w.id}
            state={there?.state ?? null}
            number={w.number}
            title={w.title}
            {...(note ? { note } : {})}
            {...(there ? { onPick: () => onPick(w.id) } : {})}
            {...(onUnlink && !w.via ? { onUnlink: () => onUnlink(w.linkId) } : {})}
          />
        );
      })}
    </ul>
  );
}

/** これが終わると、どうなるか */
function afterNote(self: MapNode, next: MapNode): string {
  if (next.state === "done" || next.state === "doing") return "";
  const others = next.waits.filter((w) => !w.done && w.id !== self.ticket.id).length;
  if (others > 0) return `ほかに ${others} 件を待っています`;
  if (next.hold) return "";
  return self.state === "done" ? "始められます" : "これが終わると始められます";
}

function Nexts({ graph, node, onPick, onUnlink }: Pick<MapSideProps, "graph" | "node" | "onPick" | "onUnlink">) {
  const rows = node.next.flatMap((x) => {
    const n = graph.nodes.get(x.id);
    return n ? [{ ...x, n }] : [];
  });
  if (rows.length === 0) return <p className="k-f7-map-dim">あとに続くチケットは、つながれていません。</p>;
  return (
    <ul className="k-f7-map-rows">
      {rows.map(({ id, linkId, n }) => {
        const note = afterNote(node, n);
        return (
          <RowButton
            key={id}
            state={n.state}
            number={n.ticket.number}
            title={n.ticket.title}
            {...(note ? { note } : {})}
            onPick={() => onPick(id)}
            {...(onUnlink ? { onUnlink: () => onUnlink(linkId) } : {})}
          />
        );
      })}
    </ul>
  );
}

export function MapSide({
  graph,
  node,
  onPick,
  onClose,
  onOpen,
  onLink,
  onUnlink,
  linking,
  only,
  onOnly,
}: MapSideProps) {
  const t = node.ticket;
  const steps = useMemo(() => flowOf(graph, t.id), [graph, t.id]);
  const drawn = steps.flatMap((s) => s.items).filter((x) => x.state !== null).length;
  const parent = t.parent_ticket_id ? graph.nodes.get(t.parent_ticket_id) : undefined;
  const kidsDone = node.kids.filter((k) => graph.nodes.get(k)?.state === "done").length;
  return (
    <aside className="k-f7-map-panel" aria-label="選んだチケット">
      <header className="k-f7-map-side-head">
        <span className="k-f7-map-dim">{t.number}</span>
        <StateTag state={node.state} />
        <button type="button" className="k-f7-map-icon-btn" aria-label="閉じる" title="閉じる" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <h2>{t.title}</h2>
      <div className="k-f7-map-side-acts">
        {onOpen ? (
          <Button size="sm" icon={<ArrowRight size={14} />} onClick={() => onOpen(t)}>
            チケットを開く
          </Button>
        ) : null}
        {onLink ? (
          <Button size="sm" variant="outlined" icon={<Link2 size={14} />} aria-pressed={linking} onClick={onLink}>
            {linking ? "つなぐのをやめる" : "あとに続く物をつなぐ"}
          </Button>
        ) : null}
      </div>
      <Part title="次にやる事">
        <p>{nextStepOf(node)}</p>
      </Part>
      <Part title="動線" {...(steps.length > 1 ? { count: sizeOf(steps) } : {})}>
        <MapPath
          key={t.id}
          steps={steps}
          onPick={onPick}
          onOnly={drawn > 1 && !only ? onOnly : undefined}
          onLink={linking ? undefined : onLink}
        />
      </Part>
      <Part title="待っている物" count={node.open}>
        <Waits graph={graph} node={node} onPick={onPick} onUnlink={onUnlink} />
      </Part>
      <Part title="終わると動く物" count={node.next.length}>
        <Nexts graph={graph} node={node} onPick={onPick} onUnlink={onUnlink} />
      </Part>
      <dl className="k-f7-map-facts">
        {t.stage ? (
          <div>
            <dt>状態</dt>
            <dd>
              <ColorTag color={colorOf(t.stage)}>{t.stage.name}</ColorTag>
            </dd>
          </div>
        ) : null}
        {t.assignee !== undefined ? (
          <div>
            <dt>担当者</dt>
            <dd>{t.assignee ? <PersonName id={t.assignee.id} name={t.assignee.display_name} /> : "なし"}</dd>
          </div>
        ) : null}
        <div>
          <dt>期限</dt>
          <dd data-late={(t.overdue && node.state !== "done") || undefined}>
            {t.due_on ? `${mmdd(t.due_on)}${t.overdue && node.state !== "done" ? "（過ぎています）" : ""}` : "なし"}
          </dd>
        </div>
        {parent ? (
          <div>
            <dt>親</dt>
            <dd>
              <button type="button" className="k-f7-map-text-btn" onClick={() => onPick(parent.ticket.id)}>
                {parent.ticket.number} {parent.ticket.title}
              </button>
            </dd>
          </div>
        ) : null}
        {node.kids.length > 0 ? (
          <div>
            <dt>子</dt>
            <dd>{`${node.kids.length} 件のうち ${kidsDone} 件が終わった`}</dd>
          </div>
        ) : null}
      </dl>
    </aside>
  );
}
