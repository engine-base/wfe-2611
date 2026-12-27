"use client";
// 運営：配るもの の 1 件の中身の、その場で直せる欄（K-2011）。見た目だけ（値と口は props）。スキル・フック・テンプレが同じ物を使う。
//   PlansRow＝項目の行「配るプラン」（押すと、打って探す欄の付いた選ぶ窓。選んだプランは札で並び、× で外せる：multi-pick.tsx）。VersionRow＝項目の行「版」（下書きの版が在れば札）。
//   EditText＝項目の行の字（本体の属性の並びの字の欄 k-prop-text と同じ形：押すと書ける・外へ出るか Enter で決まる）。
//   ItemDoc＝本文（本体の本文の器 k-f4d-doc k-ndoc と行 BlockRow）。区切りの見出しごとに行が並び、行を押すとそのまま書ける。
//     行を空にすると消える・並びの終わりの薄い行に書くと 1 行増える。readOnly なら読むだけ（前の版の中身）。
//   VersionChips＝見る版を切り替える札（前の版と今の版。スキルとテンプレの「版の履歴」で同じ物）
import { Fragment, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { GitBranch, Layers } from "lucide-react";
import { Badge, type KOption } from "@/components/k";
import { Chip } from "@/features/F12/ops/ops-parts";
import { BlockRow, PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Inline } from "@/features/V2/parts";
import { MultiPick } from "./multi-pick";
import "./ops-catalog.css";

/** 選ぶ欄の 1 つ（字だけの顔） */
export const plainOption = (value: string, label: string): KOption => ({
  value,
  label,
  look: { kind: "plain", name: label },
});

/** 書き終えた時（外へ出た）：前と違う字の時だけ渡す */
const onDone =
  (value: string, onChange: ((text: string) => void) | undefined) =>
  (e: FocusEvent<HTMLElement>): void => {
    const text = (e.currentTarget.textContent ?? "").replace(/[\r\n]+/g, " ").trim();
    if (text !== value) onChange?.(text);
  };
/** Enter は改行を入れずに決める（変換を確定する Enter は何もしない） */
const onEnter = (e: KeyboardEvent<HTMLElement>): void => {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  e.currentTarget.blur();
};

/** 項目の行「配るプラン」：プランの並びは「プラン」の画面で決めたとおり。選び直すと、その並びの順で鍵を渡す */
export function PlansRow(p: {
  /** 選ぶ欄の name（半角） */
  name: string;
  plans: readonly { key: string; name: string }[];
  value: readonly string[];
  /** 選ぶ窓を開いた形で描く（状態の入口だけが使う） */
  open?: boolean | undefined;
  onChange?: ((next: string[]) => void) | undefined;
}) {
  return (
    <PropRow icon={Layers} name="配るプラン" propKey="plans">
      <MultiPick
        label="配るプラン"
        name={p.name}
        size="row"
        placeholder="プランを選ぶ"
        searchPlaceholder="プランの名前で探す"
        open={p.open}
        options={p.plans.map((d) => plainOption(d.key, d.name))}
        value={p.value}
        onChange={(v) => p.onChange?.(p.plans.map((d) => d.key).filter((k) => v.includes(k)))}
      />
    </PropRow>
  );
}

/** 項目の行「版」：いまの版の字と、まだ出していない下書きの版の札 */
export function VersionRow({ version, pending }: { version: string; pending?: string | undefined }) {
  return (
    <PropRow icon={GitBranch} name="版" propKey="version">
      <Inline>
        {version}
        {pending ? <Badge tone="neutral">{`${pending} の下書き`}</Badge> : null}
      </Inline>
    </PropRow>
  );
}

/** 見る版を切り替える札（on＝いま見ている版の鍵） */
export function VersionChips(p: {
  items: readonly { key: string; label: string }[];
  on: string;
  onPick?: ((key: string) => void) | undefined;
}) {
  return (
    <div className="k-op-chips" role="group" aria-label="見る版">
      {p.items.map((v) => (
        <Chip key={v.key} on={v.key === p.on} onClick={() => p.onPick?.(v.key)}>
          {v.label}
        </Chip>
      ))}
    </div>
  );
}

/** 題名を直した時の受け方：受けられない名前なら文を返し、受けられて前と違う時だけ rename を呼ぶ */
export const renameWith =
  (now: string, nameError: (name: string) => string | null, rename: (name: string) => void) =>
  (name: string): string | null => {
    const error = nameError(name);
    if (!error && name !== now) rename(name);
    return error;
  };

export interface EditTextProps {
  /** 読み上げの欄の名前 */
  label: string;
  value: string;
  /** 空の時の薄い字 */
  placeholder?: string;
  onChange?: ((text: string) => void) | undefined;
}

/** 項目の行の字の欄。key に値を入れて、値が替わったら欄を作り直す（書いた字の上に描き直さない） */
export function EditText({ label, value, placeholder, onChange }: EditTextProps) {
  return (
    <span
      key={value}
      className="k-prop-text k-v2oc-edit"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      data-placeholder={placeholder ?? "押して書く"}
      onBlur={onDone(value, onChange)}
      onKeyDown={onEnter}
    >
      {value}
    </span>
  );
}

/** 本文の区切り 1 つ */
export interface DocPart {
  key: string;
  label: string;
  lines: readonly string[];
  /** 上から順の手順（行の頭に番号を出す） */
  numbered?: boolean;
  /** 1 つの文だけを持つ区切り（終わりに足す行を出さない） */
  single?: boolean;
  /** 空の時の薄い字 */
  placeholder?: string;
}

/** 行を直した後の並び：空にした行は消える・終わりの行に書くと増える（元の並びは変えない） */
export function linesAfter(lines: readonly string[], at: number, text: string): string[] {
  if (at >= lines.length) return text === "" ? [...lines] : [...lines, text];
  if (text === "") return lines.filter((_, i) => i !== at);
  return lines.map((l, i) => (i === at ? text : l));
}

function DocLine(p: {
  label: string;
  value: string;
  lead?: string;
  placeholder: string;
  readOnly: boolean;
  onChange: (t: string) => void;
}) {
  if (p.readOnly) {
    return (
      <BlockRow>
        <p>
          {p.lead}
          {p.value}
        </p>
      </BlockRow>
    );
  }
  return (
    <BlockRow>
      <p>
        {p.lead}
        <span
          key={p.value}
          className="k-v2oc-edit"
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          role="textbox"
          aria-label={p.label}
          data-placeholder={p.placeholder}
          onBlur={onDone(p.value, p.onChange)}
          onKeyDown={onEnter}
        >
          {p.value}
        </span>
      </p>
    </BlockRow>
  );
}

export interface ItemDocProps {
  parts: readonly DocPart[];
  /** 行を直した時：区切りの鍵と、直した後のその区切りの行の並び */
  onChange?: ((key: string, lines: string[]) => void) | undefined;
  /** 本文の終わりに置く物（テンプレの実物の見た目 など） */
  after?: ReactNode;
  /** 読むだけ（前の版の中身を見ている時）。行を押しても書けず、足す行も出さない */
  readOnly?: boolean;
}

/** 本文：区切りの見出し → 行。本体のチケットの本文と同じ器・同じ行 */
export function ItemDoc({ parts, onChange, after, readOnly = false }: ItemDocProps) {
  return (
    <div className="k-f4d-doc k-ndoc">
      {parts.map((part) => {
        const rows = readOnly || (part.single && part.lines.length > 0) ? part.lines : [...part.lines, ""];
        return (
          <Fragment key={part.key}>
            <BlockRow>
              <h2>{part.label}</h2>
            </BlockRow>
            {rows.map((line, i) => (
              <DocLine
                key={`${i}-${line}`}
                label={`${part.label} ${i + 1} 行目`}
                value={line}
                {...(part.numbered && line !== "" ? { lead: `${i + 1}. ` } : {})}
                placeholder={line === "" && i > 0 ? "行を足す" : (part.placeholder ?? "押して書く")}
                readOnly={readOnly}
                onChange={(text) => onChange?.(part.key, linesAfter(part.lines, i, text))}
              />
            ))}
          </Fragment>
        );
      })}
      {after}
    </div>
  );
}
