"use client";
// 保留中のチケットを指したときの出し方（案・D-125.33）：理由と再開の条件。保留の小窓と帯は段 7 の物なので、ここは「見る」だけ。
//   詰まっている（保留が会社の日数より続いた・手で上げた。詳細の答えの stuck・K-1965）ときだけ「詰まり」の印を足す
import { ColorTag, type ColorKey } from "@/components/k";
import "./gantt.css";

export interface HoldHintProps {
  number: string;
  title: string;
  /** 状態の名前（会社が付けた名前）と色の鍵（colorOf の答え） */
  stage: { name: string; color: ColorKey };
  reason: string;
  resume: string;
  /** 「保留から 12 日」 */
  since: string;
  /** 詰まりの訳の 1 行（詰まっていなければ渡さない） */
  stuck?: string | undefined;
}

export function HoldHint({ number, title, stage, reason, resume, since, stuck }: HoldHintProps) {
  return (
    <div className="k-f7-gantt-hold" role="note" aria-label={`${number} の保留`}>
      <div className="k-f7-gantt-hold-head">
        <ColorTag size="sm" color={stage.color}>
          {stage.name}
        </ColorTag>
        <b>
          {number} {title}
        </b>
        <span className="k-list-dim">{since}</span>
        {stuck !== undefined ? (
          <span className="k-f7-gantt-stuck" title={stuck}>
            詰まり
          </span>
        ) : null}
      </div>
      <dl className="k-f7-gantt-hold-body">
        <div>
          <dt>理由</dt>
          <dd>{reason}</dd>
        </div>
        <div>
          <dt>再開の条件</dt>
          <dd>{resume}</dd>
        </div>
      </dl>
    </div>
  );
}
