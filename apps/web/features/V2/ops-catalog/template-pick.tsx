"use client";
// 運営：配るもの の、スキルの「使えるテンプレ」を選ぶ欄（K-2011・決める人 2026-12-27「スキルから選ぶようにする。そのスキルでどのテンプレを使えるようにするかを決めておけばいい」）。
//   見た目だけ（値と口は props）。運営が配るテンプレの一覧から、選んで足す・外す（いくつでも。同じテンプレを、ほかのスキルも使える）。
//   押すと、打って探す欄の付いた選ぶ窓が出て、その中で選ぶ。選んだテンプレは札で 1 つずつ並び、札の × で外せる（multi-pick.tsx＝本体の KSelect の searchable＋multiple）。
//   スキルの中身の項目の行（size="row"）で使う（作っている下書きも、同じ中身の画面で開くので、同じこの行。欄の形 size="field" も受ける）。
//   テンプレの側（一覧の列・中身の項目の行「使っているスキル」）は、ここで選んだ結果を出すだけ（template.ts の usedBy）
import { plainOption } from "./item-fields";
import { MultiPick } from "./multi-pick";
import { currentOf, pickable, type CatalogTemplate } from "./template";
import { TEMPLATE_KIND } from "./template-design";

export interface TemplatePickProps {
  /** 選ぶ欄の name（半角） */
  name: string;
  /** field＝欄（項目名が上）／row＝項目の行の中（枠を出さない） */
  size: "field" | "row";
  /** 運営が配るテンプレ（一覧の並びの順） */
  templates: readonly CatalogTemplate[];
  /** いま使えるテンプレの id */
  value: readonly string[];
  /** 選ぶ窓を開いた形で描く（状態の入口だけが使う） */
  open?: boolean | undefined;
  /** 選び直した後の id の並び（一覧の並びの順） */
  onChange?: ((ids: string[]) => void) | undefined;
}

/** 選ぶ物の字：名前（種類）。形式は取り出す時に選ぶので、ここには出さない。まだ 1 度も配っていないテンプレは「下書き」と分かるようにする */
const labelOf = (t: CatalogTemplate): string =>
  `${t.name}（${TEMPLATE_KIND[t.kind]}${currentOf(t) ? "" : "・下書き"}）`;

export function TemplatePick(p: TemplatePickProps) {
  const options = p.templates.filter((t) => pickable(t, p.value));
  return (
    <MultiPick
      label="使えるテンプレ"
      name={p.name}
      size={p.size}
      placeholder="テンプレを選ぶ"
      searchPlaceholder="テンプレの名前で探す"
      open={p.open}
      options={options.map((t) => plainOption(t.id, labelOf(t)))}
      value={p.value}
      onChange={(v) => p.onChange?.(p.templates.map((t) => t.id).filter((id) => v.includes(id)))}
    />
  );
}
