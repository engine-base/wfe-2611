// 地図の中に描く物（K-2073）：箱・囲みの頭・帯の頭・矢印。SVG だけで描き、色は map.css（--k-*）と状態の色の部品 ColorRect が持つ
//   印は色だけで見せず、絵と字を付ける。押す・触れるの受けは map-canvas.tsx がまとめて持つ（ここは data-map-id を置くだけ）
import { CircleCheck, CircleDot, Flame, Hourglass, Play, type LucideIcon } from "lucide-react";
import { memo } from "react";
import { colorOf } from "@/components/k/color-of";
import { mmdd } from "@/features/F4/ticket-list/list-table";
import { ColorRect } from "../gantt/gantt-bar";
import type { BandBox, Placed, Rect } from "./map-layout";
import { STATE_LABEL, type MapNode, type MapState } from "./map-model";
import { cutTo, linesOf } from "./map-text";

export const STATE_ICON: Readonly<Record<MapState, LucideIcon>> = {
  ready: Play,
  waiting: Hourglass,
  doing: CircleDot,
  done: CircleCheck,
};
/** 字の大きさ（map.css の --k-text-body-sm・--k-text-label-md と同じ） */
const TITLE = 12;
const SMALL = 11;
const ICON = 14;
const HEAD_TEXT = 420;
const BAR = 120;

/** 強め方：選んだ物・前後・それ以外 */
export type Tone = "self" | "near" | "far" | undefined;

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

function dueText(n: MapNode): string {
  return n.ticket.due_on ? mmdd(n.ticket.due_on) : "";
}
const late = (n: MapNode): boolean => n.ticket.overdue && n.state !== "done";

export function labelOf(n: MapNode): string {
  const t = n.ticket;
  return [
    `${t.number} ${t.title}`,
    STATE_LABEL[n.state],
    n.open > 0 ? `終わっていない先のチケット ${n.open} 件` : "",
    t.stage ? `状態 ${t.stage.name}` : "",
    t.assignee ? `担当者 ${t.assignee.display_name}` : t.assignee === null ? "担当者なし" : "",
    t.due_on ? `期限 ${dueText(n)}${late(n) ? "（期限切れ）" : ""}` : "",
  ]
    .filter(Boolean)
    .join("、");
}

function StateMark({ state, x, y, size = ICON }: { state: MapState; x: number; y: number; size?: number }) {
  const Icon = STATE_ICON[state];
  return <Icon className="k-f7-map-icon" x={x} y={y} width={size} height={size} aria-hidden="true" />;
}

interface NodeProps extends NodeFlags {
  node: MapNode;
  at: Placed;
  /** 引いて見ている時は、番号と印だけを大きく出す */
  small: boolean;
  /** 線を引ける時だけ、右の丸を出す */
  port: boolean;
}

const attrsOf = (p: NodeProps) => ({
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

export const MapCard = memo(function MapCard(p: NodeProps) {
  const { node, at, small } = p;
  const t = node.ticket;
  const pad = 12;
  const room = at.w - pad * 2;
  return (
    <g className="k-f7-map-card" transform={`translate(${at.x} ${at.y})`} {...attrsOf(p)}>
      <title>{`${t.number} ${t.title}`}</title>
      <rect className="k-f7-map-face" width={at.w} height={at.h} rx={8} strokeWidth={1} />
      <rect className="k-f7-map-side" width={4} height={at.h} rx={2} />
      {small ? (
        <>
          <StateMark state={node.state} x={pad + 2} y={at.h / 2 - 16} size={32} />
          <text className="k-f7-map-big" x={pad + 44} y={at.h / 2 + 8}>
            {t.number}
          </text>
        </>
      ) : (
        <>
          <text className="k-f7-map-num" x={pad} y={19}>
            {t.number}
          </text>
          <StateMark state={node.state} x={at.w - pad - SMALL * 4.5 - ICON - 2} y={8} />
          <text className="k-f7-map-state" x={at.w - pad} y={19} textAnchor="end">
            {STATE_LABEL[node.state]}
          </text>
          {linesOf(t.title, room / TITLE, 2).map((line, i) => (
            <text key={i} className="k-f7-map-title" x={pad} y={39 + i * 17}>
              {line}
            </text>
          ))}
          {t.stage ? (
            <g transform={`translate(${pad} ${at.h - 19}) scale(8)`}>
              <ColorRect color={colorOf(t.stage)} width={1} />
            </g>
          ) : null}
          <text className="k-f7-map-sub" x={pad + 13} y={at.h - 11}>
            {cutTo([t.stage?.name, t.assignee?.display_name].filter(Boolean).join("・"), (room - 70) / SMALL)}
          </text>
          {late(node) ? (
            <Flame
              className="k-f7-map-late"
              x={at.w - pad - 48}
              y={at.h - 22}
              width={13}
              height={13}
              aria-hidden="true"
            />
          ) : null}
          <text
            className="k-f7-map-due"
            x={at.w - pad}
            y={at.h - 11}
            textAnchor="end"
            data-late={late(node) || undefined}
          >
            {dueText(node)}
          </text>
        </>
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
  const { node, at } = p;
  return (
    <g className="k-f7-map-head" transform={`translate(${at.x} ${at.y})`} {...attrsOf(p)}>
      <title>{`${node.ticket.number} ${node.ticket.title}`}</title>
      <rect className="k-f7-map-head-face" width={Math.min(at.w, HEAD_TEXT + 60)} height={at.h} rx={6} />
      <StateMark state={node.state} x={12} y={9} />
      <text className="k-f7-map-head-text" x={32} y={21}>
        {cutTo(`${node.ticket.number} ${node.ticket.title}`, HEAD_TEXT / TITLE)}
      </text>
    </g>
  );
});

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <>
      <rect className="k-f7-map-bar" width={BAR} height={8} rx={4} />
      {done > 0 && total > 0 ? (
        <rect className="k-f7-map-bar-done" width={(BAR * done) / total} height={8} rx={4} />
      ) : null}
    </>
  );
}

/** 帯の頭の字と進み具合。帯の頭がチケットなら押せる */
export function MapBandHead({
  box,
  flags,
}: {
  box: BandBox;
  flags: (NodeFlags & { node: MapNode; at: Placed }) | null;
}) {
  const { band } = box;
  const name = cutTo(band.name, HEAD_TEXT / 14);
  const count = `${band.total} 件のうち ${band.done} 件が終わった`;
  const body = (
    <>
      <text className="k-f7-map-band-name" x={16} y={30}>
        {name}
      </text>
      <g transform={`translate(${HEAD_TEXT + 32} 20)`}>
        <Progress done={band.done} total={band.total} />
      </g>
      <text className="k-f7-map-band-count" x={HEAD_TEXT + BAR + 44} y={29}>
        {count}
      </text>
    </>
  );
  if (!flags) return <g transform={`translate(${box.x} ${box.y})`}>{body}</g>;
  const p: NodeProps = { ...flags, small: false, port: false };
  return (
    <g
      className="k-f7-map-head"
      transform={`translate(${box.x} ${box.y})`}
      {...attrsOf(p)}
      aria-label={`${labelOf(flags.node)}、${count}`}
    >
      <title>{band.name}</title>
      <rect className="k-f7-map-head-face" x={8} y={6} width={HEAD_TEXT + 12} height={flags.at.h - 12} rx={6} />
      {body}
    </g>
  );
}

/** 線の出る点と入る点。頭の箱は帯の幅いっぱいなので、名前の右から出す */
export const outOf = (p: Placed): { x: number; y: number } => ({
  x: p.x + (p.kind === "card" ? p.w : Math.min(p.w, HEAD_TEXT + 60)),
  y: p.y + p.h / 2,
});
export const intoOf = (p: Placed): { x: number; y: number } => ({
  x: p.x + (p.kind === "band" ? 8 : 0),
  y: p.y + p.h / 2,
});

/** 左から右へのなめらかな線。相手が左に在る時は、外へふくらませて回り込む */
export function curve(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const bend = b.x > a.x + 8 ? Math.max(20, (b.x - a.x) / 2) : Math.min(160, 60 + (a.x - b.x) / 4);
  return `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`;
}
/** 線が通る四角（見えている分だけ描くため） */
export function spanOf(a: Placed, b: Placed): Rect {
  const from = outOf(a);
  const to = intoOf(b);
  const x = Math.min(from.x, to.x) - 160;
  const y = Math.min(from.y, to.y) - 8;
  return { x, y, w: Math.abs(from.x - to.x) + 320, h: Math.abs(from.y - to.y) + 16 };
}

export interface EdgeProps {
  from: Placed;
  to: Placed;
  /** 先の物が終わった線 */
  done: boolean;
  draft: boolean;
  tone: Tone;
  /** 矢じりの id の頭 */
  tip: string;
}
export const MapEdge = memo(function MapEdge({ from, to, done, draft, tone, tip }: EdgeProps) {
  const kind = tone === "near" ? "near" : done ? "done" : "open";
  return (
    <path
      className="k-f7-map-edge"
      d={curve(outOf(from), intoOf(to))}
      data-kind={kind}
      data-tone={tone}
      data-draft={draft || undefined}
      strokeWidth={kind === "near" ? 2.5 : 1.5}
      strokeDasharray={draft ? "6 4" : undefined}
      markerEnd={`url(#${tip}-${kind})`}
    />
  );
});

export const TIPS = ["open", "done", "near"] as const;
export function MapTips({ tip }: { tip: string }) {
  return (
    <defs>
      {TIPS.map((k) => (
        <marker
          key={k}
          id={`${tip}-${k}`}
          viewBox="0 0 8 8"
          refX={7}
          refY={4}
          markerWidth={9}
          markerHeight={9}
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path className="k-f7-map-tip" data-kind={k} d="M0 0L8 4L0 8Z" />
        </marker>
      ))}
    </defs>
  );
}
