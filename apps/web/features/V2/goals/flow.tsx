// 配分と実績（目標 /goals の見方の 1 つ・K-2002）。目標値が 会社 → グループ → 個人 → AI社員 へどう配られ、実績がどう積み上がるかを 1 枚で出す。
//   部品の決まり：
//   - いつ出すか：目標の画面で「配分と実績」を選んだ時。広い幅は層ごとの列（左が上の層）。箱の高さは下の箱の数に合わせ、親の箱の右に子の箱が並ぶ。
//   - どの形で出すか：箱＝持ち主・目標の名前・実績／目標値・達成率の棒。箱の頭に「親とのつなぎ方」（そのまま足す・変換して足す・足さない＝仮説でつなぐ）。
//     親の箱の下に「配った合計／目標値」と未配分。まだ配っていない分は点線の箱（赤い字）で、配った先と同じ列に並べる（消えるまで残る）。
//     左から右へ読むと目標値の配られ方、右から左へ読むと実績の積み上がり方。767 以下は列をやめ、字下げの 1 列に積む。
//   - 押した後：箱の名前はリンク（配分の画面・自分の目標）。点線の箱の「配る」は配分の画面へ。ほかの動きは持たない（見るための図）。
//   出し方を比べた訳は結果の報告に書く（表・箱と線の図・帯の太さの流れ図・この形・木）。
import { ArrowLeft, ArrowRight, Bot, Link2 } from "lucide-react";
import { Avatar, Badge } from "@/components/k";
import { AppLink } from "@/components/k/app-link";
import { Note } from "@/features/V2/parts";
import type { NodeOwner, NodeTone } from "./tree";
import "./flow.css";

export interface FlowCell {
  id: string;
  /** 層の列（0＝いちばん上） */
  col: number;
  /** 箱の高さ（下にぶら下がる末の箱の数。子が無ければ 1） */
  span: number;
  owner: NodeOwner;
  me?: boolean;
  goal: string;
  target: string;
  actual: string;
  pct: number;
  tone: NodeTone;
  /** 親とのつなぎ方（いちばん上の箱は無し） */
  link?: string;
  /** 親の箱だけ：配った合計の字（「配った 10 ／ 10 件」） */
  allocated?: string;
  /** 行き先（本物の道） */
  href?: string;
  /** まだ配っていない分の箱（点線）。target に未配分の数を入れる */
  ghost?: boolean;
  /** 上の層の目標につないでいない箱（親へ届く線を出さない） */
  root?: boolean;
}

export interface FlowBoardProps {
  /** 層の名前（上から） */
  layers: readonly string[];
  cells: readonly FlowCell[];
  note?: string;
  /** 未配分の箱の「配る」の行き先（箱の href が先）。どちらも無ければ押す物を出さない */
  allocHref?: string;
}

function Owner({ owner }: { owner: NodeOwner }) {
  return owner.ai ? (
    <span className="k-v2flow-ai">
      <Bot aria-hidden="true" size={14} />
    </span>
  ) : (
    <Avatar id={owner.id} name={owner.name} size="sm" />
  );
}

/** 箱の高さと列は CSS の並びで決める（flow.css）。並びより深い列・高い箱は、いちばん端の値で出す（箱は順に積まれるので重ならない） */
const COL_MAX = 7;
const SPAN_MAX = 24;
const colOf = (n: number): number => Math.min(n, COL_MAX);

function Cell({ c, allocHref }: { c: FlowCell; allocHref: string | undefined }) {
  const at = { "data-col": colOf(c.col), "data-span": Math.min(c.span, SPAN_MAX) };
  const to = c.href ?? allocHref;
  if (c.ghost)
    return (
      <div className="k-v2flow-cell" {...at} data-ghost="true">
        <span className="k-v2flow-ghost-title">{`未配分 ${c.target}`}</span>
        <span className="k-v2flow-sub">{`${c.goal} · まだ誰にも配っていません`}</span>
        {to ? (
          <AppLink button={{ variant: "outlined", size: "sm" }} href={to}>
            配る
          </AppLink>
        ) : null}
      </div>
    );
  return (
    <div className="k-v2flow-cell" {...at} data-me={c.me ? "true" : undefined} data-root={c.root ? "true" : undefined}>
      {c.link ? (
        <span className="k-v2flow-link">
          <Link2 aria-hidden="true" size={12} />
          {c.link}
        </span>
      ) : null}
      <span className="k-v2flow-who">
        <Owner owner={c.owner} />
        {c.href ? <AppLink href={c.href}>{c.owner.name}</AppLink> : <span>{c.owner.name}</span>}
        {c.me ? <Badge tone="progress">あなた</Badge> : null}
      </span>
      <span className="k-v2flow-goal">{c.goal}</span>
      <span className="k-v2flow-nums" data-tone={c.tone}>
        <strong>{c.actual}</strong>
        <span>{`／ ${c.target}`}</span>
        <span className="k-v2flow-pct">{`${c.pct}%`}</span>
      </span>
      <progress
        className="k-v2flow-bar"
        data-tone={c.tone}
        value={c.pct > 100 ? 100 : c.pct}
        max={100}
        aria-label={`${c.owner.name} ${c.goal} の達成率`}
      />
      {c.allocated ? <span className="k-v2flow-sub">{c.allocated}</span> : null}
    </div>
  );
}

export function FlowBoard({ layers, cells, note, allocHref }: FlowBoardProps) {
  return (
    <div className="k-v2flow">
      <div className="k-v2flow-legend">
        <span>
          <ArrowRight aria-hidden="true" size={14} />
          左から右へ：目標値を配る
        </span>
        <span>
          <ArrowLeft aria-hidden="true" size={14} />
          右から左へ：実績が積み上がる
        </span>
      </div>
      <div className="k-v2flow-scroll" role="group" aria-label="配分と実績の図" tabIndex={0}>
        <div className="k-v2flow-grid" data-cols={colOf(layers.length - 1) + 1}>
          {layers.slice(0, COL_MAX + 1).map((l, i) => (
            <span key={`${l}-${i}`} className="k-v2flow-layer" data-col={i}>
              {l}
            </span>
          ))}
          {cells.map((c) => (
            <Cell key={c.id} c={c} allocHref={allocHref} />
          ))}
        </div>
      </div>
      {note ? <Note>{note}</Note> : null}
    </div>
  );
}
