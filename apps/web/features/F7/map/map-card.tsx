"use client";
// 地図の箱と見出し（K-2073）。箱は 3 段：番号と状態・印の札 → 題名（主役）→ 細い線の下に前後の数・期限・担当者。見出し（帯・囲みの頭）も同じ並びと字の強さ
//   縁は面（k-f7-map-face）の 1 枚だけが持つ。色と縁の太さは map.css（--k-*）、状態の色は部品 ColorRect。位置と大きさは SVG の属性で書く
import { Flame, UserRound } from "lucide-react";
import { memo } from "react";
import { colorOf } from "@/components/k/color-of";
import { initialOf, personTone } from "@/components/k/tone";
import { mmdd } from "@/features/F4/ticket-list/list-table";
import "@/features/F7/overview/tones.css";
import { ColorRect } from "../gantt/gantt-bar";
import { CARD, type BandBox, type Placed } from "./map-layout";
import { STATE_LABEL, linkCounts, type MapNode, type MapState } from "./map-model";
import { ROUND, SCALE_MAX, STATE_ICON, type Tone } from "./map-parts";
import { cutTo, emOf, linesOf } from "./map-text";

/** 字の大きさ（map.css の --k-text-body-md・--k-text-body-sm・--k-text-label-md と同じ） */
const TITLE = 14;
const SMALL = 12;
const TAG = 11;
const ICON = 14;
/** 100% の時の、箱の中の決まった場所 */
const AT = { pad: 12, head: 22, title: 63, line: 20, rule: 87, foot: 101 } as const;
const END = CARD.w - AT.pad;
const ROOM = END - AT.pad;
const FACE = 10;
const BAR_H = 6;

export interface NodeFlags {
  tone: Tone;
  /** 探した字に当たった */
  hit: boolean;
  /** 矢印のキーで来られる 1 つだけ 0 */
  tab: 0 | -1;
  selected: boolean;
  /** つなぐ相手として選べる間 */
  target: boolean;
}
interface NodeProps extends NodeFlags {
  node: MapNode;
  at: Placed;
  /** 中身の倍率（scaleFor の答え） */
  scale: number;
  /** 縁を面の内側だけに見せる型の id */
  clip: string;
  /** 線を引ける時だけ、右の丸を出す */
  port: boolean;
}

const dueText = (n: MapNode): string => (n.ticket.due_on ? mmdd(n.ticket.due_on) : "");
const late = (n: MapNode): boolean => n.ticket.overdue && n.state !== "done";
const linkText = (n: MapNode): string => {
  const { before, after } = linkCounts(n);
  return before + after === 0 ? "つながりなし" : `前 ${before}・後 ${after}`;
};

export function labelOf(n: MapNode): string {
  const t = n.ticket;
  return [
    `${t.number} ${t.title}`,
    STATE_LABEL[n.state],
    n.open > 0 ? `終わっていない先のチケット ${n.open} 件` : "",
    linkText(n),
    t.stage ? `状態 ${t.stage.name}` : "",
    t.assignee ? `担当者 ${t.assignee.display_name}` : t.assignee === null ? "担当者なし" : "",
    t.due_on ? `期限 ${dueText(n)}${late(n) ? "（期限切れ）" : ""}` : "",
  ]
    .filter(Boolean)
    .join("、");
}

const attrsOf = (p: Omit<NodeProps, "clip" | "scale" | "port">) => ({
  "data-map-id": p.at.id,
  "data-state": p.node.state,
  "data-tone": p.tone,
  "data-hit": p.hit || undefined,
  "data-selected": p.selected || undefined,
  "data-target": p.target || undefined,
  role: "button",
  tabIndex: p.tab,
  "aria-pressed": p.selected,
  "aria-label": labelOf(p.node),
});

function Face({ clip, h = CARD.h }: { clip: string; h?: number }) {
  return <rect className="k-f7-map-face" width={CARD.w} height={h} rx={ROUND} clipPath={`url(#${clip})`} />;
}

function StateMark({ state, x, y, size = ICON }: { state: MapState; x: number; y: number; size?: number }) {
  const Icon = STATE_ICON[state];
  return <Icon className="k-f7-map-icon" x={x} y={y} width={size} height={size} aria-hidden="true" />;
}

const TAG_H = 20;
const tagWidth = (state: MapState): number => 8 + ICON + 4 + emOf(STATE_LABEL[state]) * TAG + 8;
/** 印の札（横の面の StateTag と同じ見た目）。end は右の端・mid は上下の真ん中 */
function Tag({ state, end, mid }: { state: MapState; end: number; mid: number }) {
  const w = tagWidth(state);
  return (
    <g className="k-f7-map-tagged">
      <rect className="k-f7-map-tag-face" x={end - w} y={mid - TAG_H / 2} width={w} height={TAG_H} rx={TAG_H / 2} />
      <StateMark state={state} x={end - w + 8} y={mid - ICON / 2} />
      <text className="k-f7-map-tag-text" x={end - w + 8 + ICON + 4} y={mid + 4}>
        {STATE_LABEL[state]}
      </text>
    </g>
  );
}

/** 1 段目：番号と状態・右に印の札 */
function HeadLine({ node, pad, end, mid }: { node: MapNode; pad: number; end: number; mid: number }) {
  const t = node.ticket;
  const from = pad + emOf(t.number) * SMALL + 15;
  const room = end - tagWidth(node.state) - 8 - from - 13;
  const name = t.stage && room >= SMALL * 2 ? cutTo(t.stage.name, room / SMALL) : "";
  return (
    <>
      <text className="k-f7-map-sub" x={pad} y={mid + 4}>
        {t.number}
      </text>
      {t.stage && name ? (
        <>
          <g transform={`translate(${from} ${mid - 4}) scale(8)`}>
            <ColorRect color={colorOf(t.stage)} width={1} />
          </g>
          <text className="k-f7-map-sub" x={from + 13} y={mid + 4}>
            {name}
          </text>
        </>
      ) : null}
      <Tag state={node.state} end={end} mid={mid} />
    </>
  );
}

/** 題名。1 行の時は 2 行分の真ん中に置き、下だけを空けない */
function FullTitle({ title, mid = AT.title, max = 2 }: { title: string; mid?: number; max?: number }) {
  const lines = linesOf(title, ROOM / TITLE, max);
  const top = mid - ((lines.length - 1) * AT.line) / 2;
  return lines.map((line, i) => (
    <text key={i} className="k-f7-map-title" x={AT.pad} y={top + i * AT.line}>
      {line}
    </text>
  ));
}

const Rule = () => <line className="k-f7-map-rule" x1={AT.pad} x2={END} y1={AT.rule} y2={AT.rule} />;
const Links = ({ node }: { node: MapNode }) => (
  <text className="k-f7-map-sub" x={AT.pad} y={AT.foot + 4}>
    {linkText(node)}
  </text>
);

/** 担当者の丸（頭の字）。居ない時は点線の丸。読んでいない時（undefined）は出さない */
function Person({ who, x, y }: { who: MapNode["ticket"]["assignee"]; x: number; y: number }) {
  if (who === undefined) return null;
  if (who === null)
    return (
      <g className="k-f7-map-nobody">
        <circle cx={x} cy={y} r={FACE - 0.5} strokeDasharray="3 2" />
        <UserRound x={x - 6} y={y - 6} width={12} height={12} aria-hidden="true" />
      </g>
    );
  return (
    <g className="k-f7-map-person" data-f7-tone={personTone(who.id)}>
      <circle cx={x} cy={y} r={FACE} />
      <text x={x} y={y + 4} textAnchor="middle">
        {initialOf(who.display_name)}
      </text>
    </g>
  );
}

/** 箱の中身の全部。高い箱では、増えた分を題名に使い、線から下を下の端に寄せる */
function FullBody({ node, h }: { node: MapNode; h: number }) {
  const t = node.ticket;
  const more = h - CARD.h;
  const isLate = late(node);
  const due = dueText(node);
  const dueEnd = t.assignee === undefined ? END : END - FACE * 2 - 8;
  return (
    <>
      <HeadLine node={node} pad={AT.pad} end={END} mid={AT.head} />
      <FullTitle title={t.title} mid={AT.title + more / 2} max={2 + Math.floor(more / AT.line)} />
      <g transform={`translate(0 ${more})`}>
        <Rule />
        <Links node={node} />
        {isLate ? (
          <Flame
            className="k-f7-map-late"
            x={dueEnd - emOf(due) * SMALL - 6 - ICON}
            y={AT.foot - ICON / 2}
            width={ICON}
            height={ICON}
            aria-hidden="true"
          />
        ) : null}
        <text className="k-f7-map-sub" x={dueEnd} y={AT.foot + 4} textAnchor="end" data-late={isLate || undefined}>
          {due}
        </text>
        <Person who={t.assignee} x={END - FACE} y={AT.foot} />
      </g>
    </>
  );
}

/** 引いた時の 1 段ずつ：番号の行の高さ・題名の字と行 */
interface Short {
  tag: boolean;
  mid: number;
  title: { at: number; step: number; lines: number; size: number } | null;
}
function shortOf(scale: number, cardH: number = CARD.h): Short {
  if (scale <= 1.25) return { tag: true, mid: 18, title: { at: 47, step: 20, lines: 2, size: TITLE } };
  if (scale <= 1.6) return { tag: false, mid: 14, title: { at: 40, step: 19, lines: 2, size: TITLE } };
  if (scale <= 2) return { tag: false, mid: 12, title: { at: 34, step: 16, lines: 2, size: SMALL } };
  if (scale <= 2.8) return { tag: false, mid: 11, title: { at: 33, step: 16, lines: 1, size: SMALL } };
  return { tag: false, mid: cardH / scale / 2, title: null };
}

const ShortTitle = ({
  title,
  short,
  pad,
  w,
  lines,
}: {
  title: string;
  short: Short;
  pad: number;
  w: number;
  lines: number;
}) =>
  short.title
    ? linesOf(title, (w - pad * 2) / short.title.size, lines).map((line, i) => (
        <text
          key={i}
          className="k-f7-map-title"
          data-small={short.title?.size === SMALL || undefined}
          x={pad}
          y={(short.title?.at ?? 0) + i * (short.title?.step ?? 0)}
        >
          {line}
        </text>
      ))
    : null;

/** 引いて見ている時の中身：番号・印・題名 → 番号と印の絵 → 印の絵だけ。大きさは倍率で割った箱の中で決める */
function ShortBody({ node, scale, cardH }: { node: MapNode; scale: number; cardH: number }) {
  const t = node.ticket;
  const w = CARD.w / scale;
  const h = cardH / scale;
  const short = shortOf(scale, cardH);
  const pad = short.title ? 10 : 6;
  const lines = short.title
    ? Math.max(short.title.lines, 1 + Math.floor((h - short.title.at - 5) / short.title.step))
    : 0;
  if (scale >= SCALE_MAX) return <StateMark state={node.state} x={(w - ICON) / 2} y={(h - ICON) / 2} />;
  const wide = emOf(t.number) * SMALL;
  const mark = wide + ICON + 4 <= w - pad * 2;
  return (
    <>
      <text className="k-f7-map-sub" data-strong={short.title ? undefined : ""} x={pad} y={short.mid + 4}>
        {cutTo(t.number, (w - pad * 2) / SMALL)}
      </text>
      {short.tag ? (
        <Tag state={node.state} end={w - pad} mid={short.mid} />
      ) : mark ? (
        <StateMark state={node.state} x={w - pad - ICON} y={short.mid - ICON / 2} />
      ) : null}
      <ShortTitle
        title={t.title}
        short={short}
        pad={pad}
        w={w}
        lines={cardH > CARD.h ? lines : (short.title?.lines ?? 0)}
      />
    </>
  );
}

export const MapCard = memo(function MapCard(p: NodeProps) {
  const { node, at, scale } = p;
  return (
    <g className="k-f7-map-card" transform={`translate(${at.x} ${at.y})`} {...attrsOf(p)}>
      <title>{`${node.ticket.number} ${node.ticket.title}`}</title>
      <Face clip={p.clip} h={at.h} />
      {scale === 1 ? (
        <FullBody node={node} h={at.h} />
      ) : (
        <g transform={`scale(${scale})`}>
          <ShortBody node={node} scale={scale} cardH={at.h} />
        </g>
      )}
      {p.port ? (
        <g className="k-f7-map-port" data-map-port="" aria-hidden="true">
          <circle className="k-f7-map-port-hit" cx={at.w} cy={at.h / 2} r={14} />
          <circle className="k-f7-map-port-dot" cx={at.w} cy={at.h / 2} r={6} strokeWidth={2} />
        </g>
      ) : null}
    </g>
  );
});

/** 囲みの頭（帯の中の、子を持つチケット） */
export const MapFrameHead = memo(function MapFrameHead(p: NodeProps) {
  const { node, at, scale } = p;
  return (
    <g className="k-f7-map-card k-f7-map-head" transform={`translate(${at.x} ${at.y})`} {...attrsOf(p)}>
      <title>{`${node.ticket.number} ${node.ticket.title}`}</title>
      <Face clip={p.clip} />
      {scale === 1 ? (
        <>
          <HeadLine node={node} pad={AT.pad} end={END} mid={AT.head} />
          <FullTitle title={node.ticket.title} />
          <Rule />
          <Links node={node} />
          <text className="k-f7-map-sub" x={END} y={AT.foot + 4} textAnchor="end">
            {`子 ${node.kids.length} 件`}
          </text>
        </>
      ) : (
        <g transform={`scale(${scale})`}>
          <ShortBody node={node} scale={scale} cardH={at.h} />
        </g>
      )}
    </g>
  );
});

function Progress({ done, total, x, y, width }: { done: number; total: number; x: number; y: number; width: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect className="k-f7-map-bar" width={width} height={BAR_H} rx={BAR_H / 2} />
      {done > 0 && total > 0 ? (
        <rect className="k-f7-map-bar-done" width={(width * done) / total} height={BAR_H} rx={BAR_H / 2} />
      ) : null}
    </g>
  );
}

/** 引いた時の帯の見出し：番号・題名・進みの棒。棒はどこまで引いても残す */
function BandShort({ node, name, done, total, scale }: BandBodyProps) {
  const w = CARD.w / scale;
  const h = CARD.h / scale;
  const full = shortOf(scale);
  // 低い箱では、番号と題名を上に詰めて、棒との間を空ける
  const short = scale > 2 && full.title ? { ...full, mid: 10, title: { ...full.title, at: 28 } } : full;
  const pad = short.title ? 10 : 6;
  const bar = scale >= SCALE_MAX ? (h - BAR_H) / 2 : h - BAR_H - (scale <= 2 ? 8 : 3);
  const lines = scale <= 1.25 ? 2 : 1;
  const mid = short.title ? short.mid : bar / 2 + 1;
  // 番号の無い見出しは、題名を棒の上の真ん中に置く
  const placed = !node && short.title ? { ...short, title: { ...short.title, at: bar / 2 + 4, lines: 1 } } : short;
  return (
    <>
      {scale >= SCALE_MAX ? null : node || !short.title ? (
        <text className="k-f7-map-sub" data-strong={short.title ? undefined : ""} x={pad} y={mid + 4}>
          {cutTo(node?.ticket.number ?? name, (w - pad * 2) / SMALL)}
        </text>
      ) : null}
      <ShortTitle title={node?.ticket.title ?? name} short={placed} pad={pad} w={w} lines={node ? lines : 1} />
      <Progress done={done} total={total} x={pad} y={bar} width={w - pad * 2} />
    </>
  );
}

interface BandBodyProps {
  /** 見出しがチケットの時だけ */
  node: MapNode | null;
  name: string;
  done: number;
  total: number;
  scale: number;
}
function BandFull({ node, name, done, total }: BandBodyProps) {
  const count = `終わった ${done} / ${total}`;
  return (
    <>
      {node ? <HeadLine node={node} pad={AT.pad} end={END} mid={AT.head} /> : null}
      <FullTitle title={node?.ticket.title ?? name} mid={node ? AT.title : AT.rule / 2 + 5} />
      <Rule />
      <Progress done={done} total={total} x={AT.pad} y={AT.foot - BAR_H / 2} width={ROOM - emOf(count) * SMALL - 12} />
      <text className="k-f7-map-sub" x={END} y={AT.foot + 4} textAnchor="end">
        {count}
      </text>
    </>
  );
}

/** 帯の見出し：名前と進み具合。見出しがチケットなら押せる */
export function MapBandHead({
  box,
  flags,
  scale,
  clip,
}: {
  box: BandBox;
  flags: (NodeFlags & { node: MapNode; at: Placed }) | null;
  scale: number;
  clip: string;
}) {
  const { band, head } = box;
  const count = `${band.total} 件のうち ${band.done} 件が終わった`;
  const inside = { node: flags?.node ?? null, name: band.name, done: band.done, total: band.total, scale };
  const body = (
    <>
      <title>{`${band.name}、${count}`}</title>
      <Face clip={clip} />
      {scale === 1 ? (
        <BandFull {...inside} />
      ) : (
        <g transform={`scale(${scale})`}>
          <BandShort {...inside} />
        </g>
      )}
    </>
  );
  const place = `translate(${head.x} ${head.y})`;
  if (!flags)
    return (
      <g className="k-f7-map-head" transform={place}>
        {body}
      </g>
    );
  return (
    <g
      className="k-f7-map-card k-f7-map-head"
      transform={place}
      {...attrsOf(flags)}
      aria-label={`${labelOf(flags.node)}、${count}`}
    >
      {body}
    </g>
  );
}
