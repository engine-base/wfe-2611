"use client";
// 「選択」の項目の選び肢を入れる欄（K-2064）。台帳の形の小窓と、台帳の 1 件の追加項目の小窓が同じ物を使う。
//   見た目はチケットの追加項目を足す小窓と同じ（features/F9/settings/field-dialogs.tsx）。台帳の選び肢は名前だけ（色を持たない）
import { Button } from "@/components/k";
import { AddOptionButton } from "@/features/F9/settings/options-editor";
import "@/features/F9/settings/settings.css";

export function OptionNames({
  options,
  error,
  onChange,
}: {
  options: readonly string[];
  error?: string | undefined;
  onChange: (next: readonly string[]) => void;
}) {
  return (
    <fieldset className="k-f9s-options">
      <legend className="k-label">選ぶ物</legend>
      <ul>
        {options.map((o, i) => (
          <li key={i}>
            <input
              className="k-input"
              value={o}
              aria-label={`選ぶ物 ${i + 1}`}
              aria-invalid={error ? true : undefined}
              onChange={(e) => onChange(options.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`選ぶ物 ${i + 1}を外す`}
              onClick={() => onChange(options.filter((_, j) => j !== i))}
            >
              外す
            </Button>
          </li>
        ))}
      </ul>
      <AddOptionButton onClick={() => onChange([...options, ""])} />
      {error ? <p className="k-err">{error}</p> : null}
    </fieldset>
  );
}
