"use client";
// 一覧で選んだチケットにまとめてする事の帯（K-2040 の下見・本番の一覧は use-list-bulk.tsx が使う・K-2055）。値を受け取って描くだけ（口は呼ばない）。
//   消す・完了にする は置かない（まとめて押すと戻しにくい）。0 件なら何も出さない
import { Button } from "@/components/k";
import "./list-pick-bar.css";

export type PickAct = "assignee" | "due" | "parent";
const ACTS: readonly (readonly [PickAct, string])[] = [
  ["assignee", "担当者を変える"],
  ["due", "期限を変える"],
  ["parent", "親チケットを変える"],
];

export function ListPickBar({
  count,
  onAct,
  onClear,
}: {
  count: number;
  onAct: (act: PickAct) => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="k-list-pick-bar" role="group" aria-label="選んだチケットをまとめて変える">
      <b role="status">{count} 件を選んでいます</b>
      {ACTS.map(([key, label]) => (
        <Button key={key} size="sm" variant="outlined" onClick={() => onAct(key)}>
          {label}
        </Button>
      ))}
      <Button size="sm" variant="ghost" onClick={onClear}>
        選ぶのをやめる
      </Button>
    </div>
  );
}
