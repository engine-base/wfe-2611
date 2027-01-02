"use client";
// 矢印の根拠（K-2073）：どのチケットの本文の、どの一文から付いた矢印か。横の面の行と、地図で矢印を押した時の小さな面が同じ物を出す
import { X } from "lucide-react";
import { Button } from "@/components/k";
import { SOURCE_LABEL, sourceOf, type MapGraph, type MapLink } from "./map-model";

export function Basis({ link }: { link: MapLink }) {
  const source = sourceOf(link);
  const b = link.basis;
  return (
    <span className="k-f7-map-basis" data-source={source}>
      <span className="k-f7-map-basis-tag">{SOURCE_LABEL[source]}</span>
      {b ? (
        <>
          <span className="k-f7-map-basis-quote">{`「${b.quote}」`}</span>
          <span className="k-f7-map-dim">{`${b.number} の${b.inTitle ? "題名" : "本文"}${b.why ? `・${b.why}` : ""}`}</span>
        </>
      ) : null}
    </span>
  );
}

/** 推測の矢印を「合っている」にする・違う矢印を外す。渡されない操作は出さない */
export interface FixActions {
  onConfirm?: ((linkId: string) => void) | undefined;
  onUnlink?: ((linkId: string) => void) | undefined;
}

export interface EdgePanelProps extends FixActions {
  graph: MapGraph;
  link: MapLink;
  onPick: (id: string) => void;
  onClose: () => void;
}

export function EdgePanel({ graph, link, onPick, onClose, onConfirm, onUnlink }: EdgePanelProps) {
  const id = link.origin ?? link.id;
  const end = (at: string) => {
    const t = graph.nodes.get(at)?.ticket;
    return t ? (
      <button type="button" className="k-f7-map-text-btn" title={t.title} onClick={() => onPick(at)}>
        {t.number}
      </button>
    ) : (
      <span>{link.outside?.number ?? ""}</span>
    );
  };
  return (
    <section className="k-f7-map-edge-panel" aria-label="矢印の根拠">
      <header>
        <p>
          {end(link.to_ticket_id)} の後に {end(link.from_ticket_id)}
        </p>
        <button type="button" className="k-f7-map-icon-btn" aria-label="根拠を閉じる" title="閉じる" onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </button>
      </header>
      <Basis link={link} />
      {onConfirm || onUnlink ? (
        <div className="k-f7-map-side-acts">
          {onConfirm && sourceOf(link) === "guess" ? (
            <Button size="sm" variant="outlined" onClick={() => onConfirm(id)}>
              合っている
            </Button>
          ) : null}
          {onUnlink ? (
            <Button size="sm" variant="outlined" onClick={() => onUnlink(id)}>
              違うので外す
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
