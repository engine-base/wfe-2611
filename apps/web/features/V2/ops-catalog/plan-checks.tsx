"use client";
// 運営：配るもの の、小窓の中の「配るプラン」の欄（K-2011）。見た目だけ。テンプレの小窓（template-form.tsx）が使う。
//   1 件の中身の項目の行「配るプラン」と同じ部品（multi-pick.tsx）：押すと、打って探す欄の付いた選ぶ窓が出て、選んだプランは札で並び、× で外せる。
//   1 つ以上選ぶ（誤りは欄の下）
import { type PlanKey, type PlanName } from "./abilities";
import { plainOption } from "./item-fields";
import { MultiPick } from "./multi-pick";

export interface PlanChecksProps {
  /** 選ぶ欄の name の頭（「template」→ template-plans） */
  name: string;
  /** 選べるプランの並び（プランの画面で決めた並びと名前） */
  plans: readonly PlanName[];
  /** いま選んでいる鍵 */
  value: readonly PlanKey[];
  error?: string | undefined;
  /** 選び直した後の鍵の並び（プランの並びの順） */
  onChange: (next: PlanKey[]) => void;
}

export function PlanChecks({ name, plans, value, error, onChange }: PlanChecksProps) {
  return (
    <MultiPick
      label="配るプラン"
      name={`${name}-plans`}
      size="field"
      required
      error={error}
      placeholder="プランを選ぶ"
      searchPlaceholder="プランの名前で探す"
      options={plans.map((x) => plainOption(x.key, x.name))}
      value={value}
      onChange={(v) => onChange(plans.map((x) => x.key).filter((k) => v.includes(k)))}
    />
  );
}
