// 運営：配るもの の画面の行 → 口に送る中身（K-2032）。to-view.ts の逆。値を受けて新しい値を返すだけ（口は呼ばない）。
//   下見と同じ決まり（shape.ts の editedAbility など）で直した後の行を作り、その行から送る中身を作る。
//   運営の自分のAI に頼む文（下書きを書いてもらう・頼み方の例で試す）もここ：写して自分の Claude に貼り、できた zip を上げる
import type { CatalogAbility } from "./abilities";
import type { HookContent, OpsCatalog, SkillContent, TemplateContent } from "./catalog-data";
import type { HookPlace } from "./hook-filter";
import type { CatalogHook, HookDraft } from "./hooks";
import { skillMd } from "./skill-folder";
import { GOAL_TAG_ID, type CatalogTag } from "./tags";
import type { TemplateDesign } from "./template-design";
import type { TemplateSource } from "./template-file";

export function skillContent(a: CatalogAbility): SkillContent {
  const { what, steps, checks, done, goal } = a.body;
  return {
    summary: a.summary,
    body: { what, steps, checks, done, ...(goal ? { goal } : {}) },
    folder: a.folder,
    out: a.out,
    ...(a.login ? { login: a.login } : {}),
    templates: a.templates,
  };
}

/** フックの行 → 中身。かける先の名前から id を引く（引けなければ null＝送らない） */
export function hookContent(
  h: Pick<CatalogHook, "action" | "scope" | "target" | "message" | "why" | "cond">,
  skills: readonly { id: string; name: string }[],
  places: readonly HookPlace[],
): HookContent | null {
  const rows: readonly { id: string; name: string }[] = h.scope === "skill" ? skills : places;
  const target = h.scope === "all" ? null : rows.find((r) => r.name === h.target)?.id;
  if (target === undefined) return null;
  return { action: h.action, scope: h.scope, target_id: target, message: h.message, why: h.why, cond: h.cond };
}

/** 「フックを足す」の小窓の値 → 中身（かける先は、選ぶ欄の値＝id） */
export const hookOfForm = (d: HookDraft): HookContent => ({
  action: d.action,
  scope: d.scope,
  target_id: d.scope === "all" ? null : d.target,
  message: d.message.trim(),
  why: "",
  cond: d.action === "quiet" ? `${d.hours.trim()} の間` : "",
});

/** 外に出さない時間の字が読めるか（「22:00〜7:00」。口が同じ読み方で始まりと終わりにする） */
export const hoursOk = (text: string): boolean =>
  /(?<!\d)([01]?\d|2[0-3]):[0-5]\d\s*[〜～~-]\s*(?:翌)?([01]?\d|2[0-3]):[0-5]\d(?!\d)/.test(text.normalize("NFKC"));

/** 体に入れる元のファイルの大きさの上限（口の体の上限 1 MB に、中身と一緒に収まる大きさ） */
export const SOURCE_MAX = 600 * 1024;
/** デザイン → 中身。元にしたファイルが大きい時は、ファイルは持たずデザインだけを送る */
export function templateContent(v: {
  base: string;
  design: TemplateDesign;
  source?: TemplateSource | null | undefined;
}): TemplateContent {
  const keep = v.source && v.source.file.size <= SOURCE_MAX ? { source: v.source } : {};
  return { base: v.base, design: v.design, ...keep };
}

/** 部品のタグの id → 口の id（決まった id「目標」を戻す） */
export const bodyTagId = (id: string, cat: Pick<OpsCatalog, "tags">): string =>
  id === GOAL_TAG_ID ? (cat.tags.find((t) => t.mark === GOAL_TAG_ID)?.id ?? id) : id;

/** タグのマスターの並び → 送る並び。口が知らない id（足したばかり）は id を付けない */
export function tagsBody(
  tags: readonly CatalogTag[],
  cat: Pick<OpsCatalog, "tags">,
): { id?: string; name: string; color_key: string }[] {
  return tags.map((t) => {
    const id = bodyTagId(t.id, cat);
    return { ...(cat.tags.some((x) => x.id === id) ? { id } : {}), name: t.name, color_key: t.color };
  });
}

// ---- 運営の人の自分のAI に頼む文 ----

const ZIP_FORM =
  "できた物は、スキル名のフォルダ（SKILL.md。頭に name と description・本文は「## 目的」「## 手順」「## 確認項目」「## 完了の条件」。要れば references/・scripts/・evals/evals.json）を .zip にして渡してください。";
const EVALS_FORM =
  'evals/evals.json は { "evals": [{ "prompt": "頼み方", "with_skill": "スキルありの結果", "without_skill": "スキルなしの結果" }] } の形です。';

/** 「下書きを書いてもらう」の文 */
export const askText = (ask: string): string =>
  [`Claude のスキルを 1 つ作ってください。`, "", ask.trim(), "", ZIP_FORM, EVALS_FORM].join("\n");

/** 「頼み方の例で試す」の文：いまの中身と例を渡し、スキルあり・なしの結果を入れた zip を返してもらう */
export const tryText = (a: Pick<CatalogAbility, "name" | "body" | "folder">): string =>
  [
    "次のスキルを、頼み方の例ごとに、スキルあり・スキルなしの 2 通りで実行して比べてください。",
    "",
    ...a.folder.tries.map((t, i) => `${i + 1}. ${t.ask}`),
    "",
    "SKILL.md：",
    skillMd(a),
    "",
    ...a.folder.refs.flatMap((f) => [`references/${f.name}：`, f.text, ""]),
    ...a.folder.scripts.flatMap((f) => [`scripts/${f.name}：`, f.text, ""]),
    "中身は変えずに、結果を evals/evals.json に入れてください。",
    ZIP_FORM,
    EVALS_FORM,
  ].join("\n");
