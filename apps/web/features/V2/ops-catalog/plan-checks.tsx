"use client";
// 運営：配るもの の、小窓の中の「配るプラン」の印（K-2011）。見た目だけ。作る小窓（create.tsx）とテンプレの小窓（template-form.tsx）が同じ物を使う。
//   丸い選択の組（本体の RadioGroup）と同じ枠と見出し。中身は四角い選択。1 つ以上選ぶ（誤りは枠の下）
import { Callout, Checkbox } from "@/components/k";
import { type PlanKey, type PlanName } from "./abilities";

export interface PlanChecksProps {
  /** 印の name の頭（「create」→ create-plan-free） */
  name: string;
  /** 印の並び（プランの画面で決めた並びと名前） */
  plans: readonly PlanName[];
  /** いま印が付いている鍵 */
  value: readonly PlanKey[];
  error?: string | undefined;
  /** 印を付け外しした後の鍵の並び（プランの並びの順） */
  onChange: (next: PlanKey[]) => void;
}

export function PlanChecks({ name, plans, value, error, onChange }: PlanChecksProps) {
  const toggle = (key: PlanKey, on: boolean): void =>
    onChange(plans.map((x) => x.key).filter((k) => (k === key ? on : value.includes(k))));
  return (
    <fieldset className="k-choice-group">
      <legend>配るプラン</legend>
      {plans.map((x) => (
        <Checkbox
          key={x.key}
          name={`${name}-plan-${x.key}`}
          checked={value.includes(x.key)}
          onChange={(e) => toggle(x.key, e.target.checked)}
        >
          {x.name}
        </Checkbox>
      ))}
      {error ? <Callout tone="danger">{error}</Callout> : null}
    </fieldset>
  );
}
