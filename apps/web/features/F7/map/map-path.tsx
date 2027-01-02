"use client";
// 横の面の「動線」（K-2073）：先にやる物（たどった全部）→ このチケット → あとに続く物（たどった全部）を、段の順に縦の線でつないで出す。押すとそのチケットへ移る
import { Check, Route } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/k";
import { nearSteps, sizeOf, type FlowItem, type FlowSide, type FlowStep } from "./map-flow";
import "./map-path.css";
import { StateTag } from "./state-tag";

/** はじめに出す行の数。これより長い動線は、自分から遠い段をたたむ */
const ROWS_MAX = 14;

export interface MapPathProps {
  steps: readonly FlowStep[];
  onPick: (id: string) => void;
  /** 「動線だけ見る」を押した。もうこの動線だけになっている時・地図に 2 件以上出せない時は無い */
  onOnly?: (() => void) | undefined;
  /** つなぐ相手を選ぶ（つながりが無い時の道）。つなげない時は無い */
  onLink?: (() => void) | undefined;
}

function Item({ item, self, onPick }: { item: FlowItem; self: boolean; onPick: (id: string) => void }) {
  const body = (
    <>
      <span className="k-f7-map-dim">{item.number}</span>
      <span className="k-f7-map-path-title">{item.title}</span>
      {item.state ? <StateTag state={item.state} /> : <span className="k-f7-map-dim">地図の外</span>}
    </>
  );
  if (self || !item.state)
    return (
      <span className="k-f7-map-path-item" aria-current={self ? "step" : undefined}>
        {body}
      </span>
    );
  return (
    <button type="button" className="k-f7-map-path-item" title={item.title} onClick={() => onPick(item.id)}>
      {body}
    </button>
  );
}

/** 段の上に出す字。前・後とも、出している中のはじめの段にだけ付ける */
const CAP: Readonly<Record<FlowSide, string>> = {
  before: "先にやる物",
  self: "今見ているチケット",
  after: "あとに続く物",
};
const capOf = (step: FlowStep, prev: FlowStep | undefined): string => (prev?.side === step.side ? "" : CAP[step.side]);

export function MapPath({ steps, onPick, onOnly, onLink }: MapPathProps) {
  const [all, setAll] = useState(false);
  if (steps.length < 2)
    return (
      <div className="k-f7-map-path-none">
        <p className="k-f7-map-dim">
          まだつながっていません。先にやる物とあとに続く物をつなぐと、ここに道すじが出ます。
        </p>
        {onLink ? (
          <Button size="sm" variant="outlined" onClick={onLink}>
            つなぐ相手を選ぶ
          </Button>
        ) : null}
      </div>
    );
  const { from, to } = all ? { from: 0, to: steps.length - 1 } : nearSteps(steps, ROWS_MAX);
  const above = sizeOf(steps.slice(0, from));
  const below = sizeOf(steps.slice(to + 1));
  const more = (text: string) => (
    <button type="button" className="k-f7-map-text-btn" onClick={() => setAll(true)}>
      {text}
    </button>
  );
  return (
    <>
      {above > 0 ? more(`もっと前の ${above} 件も出す`) : null}
      <ol className="k-f7-map-path">
        {steps.slice(from, to + 1).map((s, i) => {
          const cap = capOf(s, i === 0 ? undefined : steps[from + i - 1]);
          return (
            <li key={s.items[0]?.id} data-side={s.side} data-done={s.done || undefined} data-next={s.next || undefined}>
              <span className="k-f7-map-path-dot" aria-hidden="true">
                {s.done ? <Check size={12} /> : null}
              </span>
              {cap || s.next ? (
                <p className="k-f7-map-path-cap">
                  {cap}
                  {s.next ? <span className="k-f7-map-path-next">次に動かす段</span> : null}
                </p>
              ) : null}
              <div className="k-f7-map-path-items">
                {s.items.map((x) => (
                  <Item key={x.id} item={x} self={s.side === "self"} onPick={onPick} />
                ))}
              </div>
            </li>
          );
        })}
      </ol>
      {below > 0 ? more(`もっと後の ${below} 件も出す`) : null}
      {onOnly ? (
        <Button size="sm" variant="outlined" icon={<Route size={14} />} onClick={onOnly}>
          動線だけ見る
        </Button>
      ) : null}
    </>
  );
}
