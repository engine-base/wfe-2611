"use client";
// 概要の右の列の「残りの量」（折れ線）と「分類ごと」（選択肢ごとの完了／全部）。値を受け取って描くだけ（K-1958・キャンバス Overview）。
//   値が無い（null）ときは、何を入れると出るかの 1 行。データで決まる位置と幅は style でなく svg の属性で書く
import { AppLink } from "@/components/k/app-link";
import { ColorTag, type ColorKey } from "@/components/k";
import { ColorRect } from "../gantt/gantt-bar";
import { Box } from "./box";

export interface RemainingLineProps {
  milestone: string;
  /** 実績の点（0〜1・左上が 0） */
  actual: readonly { x: number; y: number }[];
  /** 予定の線が 0 に着く所（0〜1） */
  planEnd: number;
  from: string;
  to: string;
  /** 左の上の目盛り（合計） */
  top: string;
  /** 今の残り */
  left: string;
  behind: string;
  late: boolean;
}

// 絵の中の置き場（キャンバスの viewBox 0 0 360 150 と同じ）
const LEFT = 34;
const RIGHT = 350;
const TOP = 20;
const BOTTOM = 125;
const GRID = [20, 55, 90, 125] as const;
const px = (x: number): number => Math.round((LEFT + x * (RIGHT - LEFT)) * 10) / 10;
const py = (y: number): number => Math.round((TOP + y * (BOTTOM - TOP)) * 10) / 10;

/** 残りは次に終わるまで変わらないので、点と点の間は横に進んでから下りる */
const stepsOf = (points: RemainingLineProps["actual"]): string =>
  points
    .flatMap((p, i) => {
      const before = points[i - 1];
      return before ? [`${px(p.x)},${py(before.y)}`, `${px(p.x)},${py(p.y)}`] : [`${px(p.x)},${py(p.y)}`];
    })
    .join(" ");

/** 残りの量：実績の線・予定の点線・予定との差 */
export function RemainingLine({ value }: { value: RemainingLineProps | null }) {
  if (!value)
    return (
      <Box id="k-f7-overview-remaining" title="残りの量">
        <p className="k-f7-overview-none">マイルストーンのチケットに予定の時間を入れると出ます</p>
      </Box>
    );
  const now = value.actual[value.actual.length - 1];
  return (
    <Box id="k-f7-overview-remaining" title="残りの量" aside={`マイルストーン：${value.milestone}`}>
      <svg
        className="k-f7-overview-line"
        viewBox="0 0 360 150"
        role="img"
        aria-label={`残りの量の推移。いまの残り ${value.left}・${value.behind}`}
      >
        <g className="k-f7-overview-line-grid">
          {GRID.map((y) => (
            <line key={y} x1={LEFT} y1={y} x2={RIGHT} y2={y} />
          ))}
        </g>
        <line
          className="k-f7-overview-line-plan"
          x1={LEFT}
          y1={TOP}
          x2={px(value.planEnd)}
          y2={BOTTOM}
          strokeDasharray="4 4"
        />
        <polyline className="k-f7-overview-line-actual" points={stepsOf(value.actual)} />
        {now ? <circle className="k-f7-overview-line-now" cx={px(now.x)} cy={py(now.y)} r="3.5" /> : null}
        <g className="k-f7-overview-line-text" fontSize="10">
          <text x="0" y="24">
            {value.top}
          </text>
          <text x="0" y="128">
            0
          </text>
          <text x={LEFT} y="142">
            {value.from}
          </text>
          <text x={RIGHT} y="142" textAnchor="end">
            {value.to}
          </text>
        </g>
      </svg>
      <div className="k-f7-overview-legend">
        <span aria-hidden="true">━ 実績</span>
        <span aria-hidden="true">┅ 予定</span>
        <span className="k-f7-overview-behind" data-late={value.late || undefined}>
          {value.behind}
        </span>
      </div>
    </Box>
  );
}

export interface ClassCountsProps {
  /** 数えた追加項目の名前 */
  field: string;
  items: readonly { id: string; name: string; color: ColorKey; total: number; done: number; href: string }[];
}

/** 分類ごと：名前・完了の割合の帯・「完了 / 全部」 */
export function ClassCounts({ value }: { value: ClassCountsProps | null }) {
  if (!value)
    return (
      <Box id="k-f7-overview-classes" title="分類ごと">
        <p className="k-f7-overview-none">「1 つ選ぶ」の追加項目を足すと出ます</p>
      </Box>
    );
  return (
    <Box id="k-f7-overview-classes" title="分類ごと" aside={value.field}>
      <ul className="k-f7-overview-classes">
        {value.items.map((c) => (
          <li key={c.id}>
            <AppLink className="k-list-link" href={c.href}>
              <ColorTag color={c.color} size="sm">
                {c.name}
              </ColorTag>
            </AppLink>
            <div className="k-f7-overview-meter" aria-hidden="true">
              <svg className="k-f7-overview-svg" viewBox="0 0 100 1" preserveAspectRatio="none">
                <ColorRect color={c.color} width={c.total > 0 ? (c.done / c.total) * 100 : 0} />
              </svg>
            </div>
            <span className="k-list-dim" aria-label={`${c.total} 件のうち ${c.done} 件が完了`} role="img">
              {c.done} / {c.total}
            </span>
          </li>
        ))}
      </ul>
    </Box>
  );
}
