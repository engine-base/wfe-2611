// 地図の中に描く物（K-2073）：箱・囲みの頭・帯の頭・矢印。SVG だけで描き、色は map.css（--k-*）と状態の色の部品 ColorRect が持つ
//   印は色だけで見せず、絵と字を付ける。押す・触れるの受けは map-canvas.tsx がまとめて持つ（ここは data-map-id を置くだけ）
import { CircleCheck, CircleDot, Flame, Hourglass, Play, type LucideIcon } from "lucide-react";
import { memo } from "react";
import { colorOf } from "@/components/k/color-of";
import { mmdd } from "@/features/F4/ticket-list/list-table";
import { ColorRect } from "../gantt/gantt-bar";
import { CARD, type BandBox, type Placed } from "./map-layout";
import { STATE_LABEL, type MapNode, type MapState } from "./map-model";
import { pathOf, type Point } from "./map-route";
import { cutTo, emOf, linesOf } from "./map-text";

export const STATE_ICON: Readonly<Record<MapState, LucideIcon>> = {
  ready: Play,
  waiting: Hourglass,
  doing: CircleDot,
  done: CircleCheck,
};
/** 字の大きさ（map.css の --k-text-body-md・--k-text-body-sm・--k-text-label-md と同じ） */
const NAME = 14;
const TITLE = 12;
const SMALL = 11;
const ICON = 14;
const BAR = { w: 120, h: 8 } as const;

/** 箱の中身を大きくする倍率。引いて見ても、出す字は画面の上で 11px より小さくしない。入らない中身は出さない */
const SCALES = [1, 1.25, 1.6, 2, 2.5, 3.2, 4] as const;
/** これより引いたら字は出さず、印の絵だけにする */
export const SCALE_MAX = 5;
export const scaleFor = (k: number): number => SCALES.find((s) => s * k >= 0.999) ?? SCALE_MAX;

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
  /** 中身の倍率（scaleFor の答え） */
  scale: number;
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

/** 中身の全部：番号・印・題名 2 行・状態と担当者・期限。右の端に置く物は「絵が端・字はその左」にして、字の長さが替わっても重ならない */
function FullBody({ node }: { node: MapNode }) {
  const t = node.ticket;
  const pad = 12;
  const end = CARD.w - pad;
  const isLate = late(node);
  return (
    <>
      <text className="k-f7-map-num" x={pad} y={19}>
        {t.number}
      </text>
      <text className="k-f7-map-state" x={end - ICON - 4} y={19} textAnchor="end">
        {STATE_LABEL[node.state]}
      </text>
      <StateMark state={node.state} x={end - ICON} y={8} />
      {linesOf(t.title, (end - pad) / TITLE, 2).map((line, i) => (
        <text key={i} className="k-f7-map-title" x={pad} y={39 + i * 17}>
          {line}
        </text>
      ))}
      {t.stage ? (
        <g transform={`translate(${pad} ${CARD.h - 19}) scale(8)`}>
          <ColorRect color={colorOf(t.stage)} width={1} />
        </g>
      ) : null}
      <text className="k-f7-map-sub" x={pad + 13} y={CARD.h - 11}>
        {cutTo([t.stage?.name, t.assignee?.display_name].filter(Boolean).join("・"), (end - pad - 70) / SMALL)}
      </text>
      <text
        className="k-f7-map-due"
        x={isLate ? end - ICON - 3 : end}
        y={CARD.h - 11}
        textAnchor="end"
        data-late={isLate || undefined}
      >
        {dueText(node)}
      </text>
      {isLate ? (
        <Flame className="k-f7-map-late" x={end - ICON} y={CARD.h - 22} width={ICON} height={ICON} aria-hidden="true" />
      ) : null}
    </>
  );
}

/** 引いて見ている時の中身：番号と題名 → 番号だけ → 印の絵だけ。w・h は倍率で割った箱の大きさ */
function ShortBody({ node, scale }: { node: MapNode; scale: number }) {
  const t = node.ticket;
  const w = CARD.w / scale;
  const h = CARD.h / scale;
  const pad = 10;
  const lines = scale <= 1.6 ? 2 : scale <= 2 ? 1 : 0;
  if (lines > 0)
    return (
      <>
        <text className="k-f7-map-num" x={pad} y={15}>
          {t.number}
        </text>
        <StateMark state={node.state} x={w - pad - ICON} y={2} />
        {linesOf(t.title, (w - pad * 2) / TITLE, lines).map((line, i) => (
          <text key={i} className="k-f7-map-title" x={pad} y={32 + i * 16}>
            {line}
          </text>
        ))}
      </>
    );
  const room = w - pad - 4;
  const wide = emOf(t.number) * SMALL;
  const word = scale < SCALE_MAX && wide <= room;
  const mark = !word || wide + ICON + 4 <= room;
  return (
    <>
      {mark ? <StateMark state={node.state} x={word ? pad : (w - ICON) / 2} y={(h - ICON) / 2} /> : null}
      {word ? (
        <text className="k-f7-map-num" x={mark ? pad + ICON + 4 : pad} y={h / 2 + 4}>
          {t.number}
        </text>
      ) : null}
    </>
  );
}

export const MapCard = memo(function MapCard(p: NodeProps) {
  const { node, at, scale } = p;
  return (
    <g className="k-f7-map-card" transform={`translate(${at.x} ${at.y})`} {...attrsOf(p)}>
      <title>{`${node.ticket.number} ${node.ticket.title}`}</title>
      <rect className="k-f7-map-face" width={at.w} height={at.h} rx={8} strokeWidth={1} />
      <rect className="k-f7-map-side" width={4} height={at.h} rx={2} />
      {scale === 1 ? (
        <FullBody node={node} />
      ) : (
        <g transform={`scale(${scale})`}>
          <ShortBody node={node} scale={scale} />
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

/** 名前の下に棒を置ける高さが在るか */
const hasFoot = (scale: number): boolean => scale <= 2.5;

/** 見出しの中身：名前（2 行まで）と、foot（帯は進み具合・囲みは印）。入らない倍率では番号だけ、さらに引くと foot の絵だけ */
function HeadName({ name, short, scale }: { name: string; short: string; scale: number }) {
  const pad = scale === 1 ? 12 : 8;
  const room = CARD.w / scale - pad * 2;
  const size = scale === 1 ? NAME : TITLE;
  const lines = scale <= 1.25 ? 2 : 1;
  const top = scale === 1 ? 24 : hasFoot(scale) ? 16 : CARD.h / scale / 2 + 4;
  if (scale >= SCALE_MAX) return null;
  const text = scale > 2 ? short : name;
  return linesOf(text, room / size, lines).map((line, i) => (
    <text
      key={i}
      className={scale === 1 ? "k-f7-map-band-name" : "k-f7-map-title"}
      x={pad}
      y={top + i * (scale === 1 ? 19 : 16)}
    >
      {line}
    </text>
  ));
}

/** 囲みの頭（帯の中の、子を持つチケット） */
export const MapFrameHead = memo(function MapFrameHead({ node, at, scale, ...rest }: NodeProps) {
  const name = `${node.ticket.number} ${node.ticket.title}`;
  const h = at.h / scale;
  const pad = scale === 1 ? 12 : 8;
  return (
    <g className="k-f7-map-head" transform={`translate(${at.x} ${at.y})`} {...attrsOf({ node, at, scale, ...rest })}>
      <title>{name}</title>
      <rect className="k-f7-map-head-face" width={at.w} height={at.h} rx={8} strokeWidth={1} />
      <g transform={`scale(${scale})`}>
        <HeadName name={name} short={node.ticket.number} scale={scale} />
        {scale === 1 || scale >= SCALE_MAX ? <StateMark state={node.state} x={pad} y={h - ICON - 4} /> : null}
        {scale === 1 ? (
          <text className="k-f7-map-state" x={pad + ICON + 4} y={h - 7}>
            {STATE_LABEL[node.state]}
          </text>
        ) : null}
      </g>
    </g>
  );
});

function Progress({ done, total, width }: { done: number; total: number; width: number }) {
  return (
    <>
      <rect className="k-f7-map-bar" width={width} height={BAR.h} rx={BAR.h / 2} />
      {done > 0 && total > 0 ? (
        <rect className="k-f7-map-bar-done" width={(width * done) / total} height={BAR.h} rx={BAR.h / 2} />
      ) : null}
    </>
  );
}

/** 帯の見出し：名前と進み具合。見出しがチケットなら押せる */
export function MapBandHead({
  box,
  flags,
  scale,
}: {
  box: BandBox;
  flags: (NodeFlags & { node: MapNode; at: Placed }) | null;
  scale: number;
}) {
  const { band, head } = box;
  const count = `${band.total} 件のうち ${band.done} 件が終わった`;
  const pad = scale === 1 ? 12 : 8;
  const w = head.w / scale;
  const h = head.h / scale;
  const barY = scale === 1 ? 54 : scale >= SCALE_MAX ? (h - BAR.h) / 2 : h - BAR.h - 4;
  const body = (
    <>
      <rect className="k-f7-map-head-face" width={head.w} height={head.h} rx={8} strokeWidth={1} />
      <g transform={`scale(${scale})`}>
        <HeadName name={band.name} short={flags?.node.ticket.number ?? band.name} scale={scale} />
        {hasFoot(scale) || scale >= SCALE_MAX ? (
          <g transform={`translate(${pad} ${barY})`}>
            <Progress done={band.done} total={band.total} width={Math.min(BAR.w, w - pad * 2)} />
          </g>
        ) : null}
        {scale === 1 ? (
          <text className="k-f7-map-band-count" x={pad} y={80}>
            {count}
          </text>
        ) : null}
      </g>
    </>
  );
  const place = `translate(${head.x} ${head.y})`;
  if (!flags)
    return (
      <g transform={place}>
        <title>{`${band.name}、${count}`}</title>
        {body}
      </g>
    );
  return (
    <g
      className="k-f7-map-head"
      transform={place}
      {...attrsOf({ ...flags, scale, port: false })}
      aria-label={`${labelOf(flags.node)}、${count}`}
    >
      <title>{`${band.name}、${count}`}</title>
      {body}
    </g>
  );
}

/** 線の出る側と入る側の真ん中（引いている間の線に使う） */
export const outOf = (p: Placed): Point => ({ x: p.x + p.w, y: p.y + p.h / 2 });
export const intoOf = (p: Placed): Point => ({ x: p.x, y: p.y + p.h / 2 });

/** 引いている間の線。置いた後の線の道は map-route.ts が決める */
export function curve(a: Point, b: Point): string {
  const bend = b.x > a.x + 8 ? Math.max(20, (b.x - a.x) / 2) : Math.min(160, 60 + (a.x - b.x) / 4);
  return `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`;
}

/** 引いて見ている時も線と矢じりが消えない太さ */
export const thickOf = (scale: number): number => Math.min(2, scale);

export interface EdgeProps {
  /** つながりの id */
  id: string;
  points: readonly Point[];
  /** 先の物が終わった線 */
  done: boolean;
  draft: boolean;
  tone: Tone;
  /** 矢じりの id の頭 */
  tip: string;
  scale: number;
}
export const MapEdge = memo(function MapEdge({ id, points, done, draft, tone, tip, scale }: EdgeProps) {
  const kind = tone === "near" ? "near" : done ? "done" : "open";
  return (
    <path
      className="k-f7-map-edge"
      d={pathOf(points)}
      data-map-edge={id}
      data-kind={kind}
      data-tone={tone}
      data-draft={draft || undefined}
      strokeWidth={(kind === "near" ? 2.5 : 1.5) * thickOf(scale)}
      strokeDasharray={draft ? "6 4" : undefined}
      markerEnd={`url(#${tip}-${kind})`}
    />
  );
});

export const TIPS = ["open", "done", "near"] as const;
export function MapTips({ tip, scale }: { tip: string; scale: number }) {
  return (
    <defs>
      {TIPS.map((k) => (
        <marker
          key={k}
          id={`${tip}-${k}`}
          viewBox="0 0 8 8"
          refX={7}
          refY={4}
          markerWidth={9 * thickOf(scale)}
          markerHeight={9 * thickOf(scale)}
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path className="k-f7-map-tip" data-kind={k} d="M0 0L8 4L0 8Z" />
        </marker>
      ))}
    </defs>
  );
}
