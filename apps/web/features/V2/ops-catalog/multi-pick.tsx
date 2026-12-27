"use client";
// 運営：配るもの の、複数から選ぶ行（K-2011・決める人 2026-12-27「クリックしたら、コマンドみたいなのを出してから、そこでやったらいい」）。見た目だけ（値と口は props）。
//   押すと、上に打って探す欄が付いた選ぶ窓が出る（本体の KSelect の searchable＋multiple＝チケットの詳細で担当者を選ぶ窓と同じ部品。選ぶと印が付き、閉じずに続けて選べる）。
//   選んだ物は、欄の中に詰めず、札で 1 つずつ並べる（名前を途中で切らない・折り返す。札の × で外せる）。KSelect の口 chosenOutside を使う。
//   使う所：スキルの「使えるテンプレ」（template-pick.tsx）・タグ（tag-pick.tsx）・配るプラン（item-fields.tsx の PlansRow・plan-checks.tsx）
import { X } from "lucide-react";
import { Face, KSelect, type KOption } from "@/components/k";
import "./ops-catalog.css";

export interface MultiPickProps {
  /** 選ぶ欄の name（半角） */
  name: string;
  /** 項目名（row の時は目に見せない。読み上げの名前には残す） */
  label: string;
  /** field＝小窓の欄（項目名が上）／row＝項目の行の中（枠を出さない） */
  size: "field" | "row";
  /** 選べる物（並びの順） */
  options: readonly KOption[];
  /** いま選んでいる物の value */
  value: readonly string[];
  /** 選ぶ窓を開く欄の字（「テンプレを選ぶ」） */
  placeholder: string;
  /** 選ぶ窓の上の、打って探す欄の薄い字 */
  searchPlaceholder: string;
  required?: boolean | undefined;
  error?: string | undefined;
  /** 選ぶ窓を開いた形で描く（状態の入口だけが使う） */
  open?: boolean | undefined;
  /** 選び直した後の value の並び（options の並びの順） */
  onChange?: ((values: string[]) => void) | undefined;
}

export function MultiPick(p: MultiPickProps) {
  const row = p.size === "row";
  const chosen = p.options.filter((o) => p.value.includes(o.value));
  const emit = (values: readonly string[]): void =>
    p.onChange?.(p.options.map((o) => o.value).filter((v) => values.includes(v)));
  const chips =
    chosen.length > 0 ? (
      <span className="k-v2oc-chips" role="list" aria-label={`選んだ${p.label}`}>
        {chosen.map((o) => (
          <span key={o.value} className="k-v2oc-chip" role="listitem">
            {o.look.kind === "plain" ? <span className="k-v2oc-chip-text">{o.label}</span> : <Face look={o.look} />}
            <button
              type="button"
              className="k-person-tag-x"
              aria-label={`${o.label} を外す`}
              onClick={() => emit(p.value.filter((v) => v !== o.value))}
            >
              <span aria-hidden="true">
                <X size={12} />
              </span>
            </button>
          </span>
        ))}
      </span>
    ) : null;
  const select = (
    <KSelect
      multiple
      searchable
      chosenOutside
      label={p.label}
      labelHidden={row}
      name={p.name}
      size={p.size}
      placeholder={p.placeholder}
      searchPlaceholder={p.searchPlaceholder}
      required={p.required ?? false}
      error={p.error ?? null}
      defaultOpen={p.open ?? false}
      options={p.options}
      value={p.value}
      onChange={emit}
    />
  );
  // 行の中：札 → 選ぶ窓を開く欄（折り返す）。小窓の欄：項目名と開く欄 → その下に札
  return row ? (
    <span className="k-v2oc-pair">
      {chips}
      {select}
    </span>
  ) : (
    <div className="k-v2oc-pick">
      {select}
      {chips}
    </div>
  );
}
