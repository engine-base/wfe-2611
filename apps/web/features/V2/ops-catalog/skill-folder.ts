// 運営：配るもの の、スキルのフォルダの決まり（K-2011・決める人 2026-12-27「スキルを作る所を、Claude のスキルの形に」）。
//   スキル＝スキル名のフォルダ 1 つ。必ず要るのは SKILL.md（頭に name と description・その下に本文）。任意で references/・assets/・scripts/。
//     name＝小文字・数字・ハイフンだけ・64 字まで／description＝何をするか＋いつ使うか・1,024 字まで／本文＝500 行以内が目安。
//     自分のAI は、まず description だけを読んで、そのスキルを使うかを決める。
//   assets/ は持たない：スキルに付けた「使えるテンプレ」のいまの版のデザインを、そのまま並べる（出どころ 1 つ・写しを作らない）。
//   頼み方の例で試した結果（スキルあり・なしの比べ）も、ここに持つ。中身を直したら「まだ試していない」に戻る。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）
import type { CatalogAbility } from "./abilities";
import { currentOf, type CatalogTemplate } from "./template";
import type { TemplateDesign } from "./template-design";
import type { TemplateFile } from "./template-file";
import { assetFile } from "./template-out";

/** フォルダの中の字のファイル 1 つ（references/・scripts/）。name はフォルダの名前を除いた字（「tone.md」） */
export interface SkillFile {
  name: string;
  text: string;
}

/** 頼み方の例 1 つと、スキルあり・なしで試した結果 */
export interface SkillTry {
  ask: string;
  withSkill: string;
  without: string;
}

/** 「自分のAI と話して作る」で開いた下書きの、頼んだ事と、もう下書きを書いてもらったか */
export interface SkillTalk {
  ask: string;
  done: boolean;
}

export interface SkillFolder {
  /** SKILL.md の name（小文字・数字・ハイフン・64 字まで） */
  slug: string;
  /** SKILL.md の description（何をするか＋いつ使うか・1,024 字まで） */
  description: string;
  /** references/ のファイル（要る時だけ読む、細かい決まり） */
  refs: readonly SkillFile[];
  /** scripts/ のファイル（決まった計算・確かめを、毎回同じに実行する物） */
  scripts: readonly SkillFile[];
  /** 頼み方の例と、試した結果 */
  tries: readonly SkillTry[];
  /** いまの中身で試したか（中身を直すと false に戻る） */
  tried: boolean;
  /** 「自分のAI と話して作る」で開いた下書きだけが持つ */
  talk?: SkillTalk;
}

export const EMPTY_FOLDER: SkillFolder = { slug: "", description: "", refs: [], scripts: [], tries: [], tried: false };

export const SLUG_MAX = 64;
export const DESC_MAX = 1024;
/** 本文の行の目安 */
export const BODY_LINES = 500;
export const SKILL_MD = "SKILL.md";

const count = (n: number): string => n.toLocaleString("ja-JP");

/** name の誤り（無ければ null） */
export function slugError(slug: string): string | null {
  if (slug === "") return "name を入れてください（小文字・数字・ハイフン）";
  if (!/^[a-z0-9-]+$/.test(slug)) return "name に使えるのは、小文字・数字・ハイフンだけです";
  if (slug.length > SLUG_MAX) return `name は ${SLUG_MAX} 字までです（いま ${slug.length} 字）`;
  return null;
}

/** description の誤り（無ければ null） */
export function descError(description: string): string | null {
  if (description.trim() === "") return "description を入れてください（何をするか・いつ使うか）";
  if (description.length > DESC_MAX) {
    return `description は ${count(DESC_MAX)} 字までです（いま ${count(description.length)} 字）`;
  }
  return null;
}

/** SKILL.md の頭の誤りの並び（版を出す前に確かめる） */
export const folderErrors = (f: Pick<SkillFolder, "slug" | "description">): string[] =>
  [slugError(f.slug), descError(f.description)].filter((e): e is string => e !== null);

/** 字数の字（「18 / 64 字」） */
export const countText = (now: number, max: number): string => `${count(now)} / ${count(max)} 字`;

const section = (label: string, lines: readonly string[], numbered = false): string[] =>
  lines.length === 0 ? [] : [`## ${label}`, "", ...lines.map((l, i) => (numbered ? `${i + 1}. ${l}` : `- ${l}`)), ""];

/** SKILL.md の本文（頭の name・description を除く。画面の区切りと同じ並び） */
function bodyOf(a: Pick<CatalogAbility, "name" | "body">): string[] {
  const g = a.body.goal;
  return [
    `# ${a.name}`,
    "",
    ...(a.body.what ? ["## 目的", "", a.body.what, ""] : []),
    ...(g
      ? [
          ...section("工程の並び", g.stages, true),
          ...section("置く数", g.numbers),
          ...section("ふりかえりの観点", g.views),
        ]
      : []),
    ...section("手順", a.body.steps, true),
    ...section("確認項目", a.body.checks),
    ...(a.body.done ? ["## 完了の条件", "", a.body.done, ""] : []),
  ];
}

/** SKILL.md の本文の行の数（目安の 500 行と比べる） */
export const bodyLines = (a: Pick<CatalogAbility, "name" | "body">): number => bodyOf(a).length;

/** SKILL.md の実物の字（取り出す時に使う） */
export const skillMd = (a: Pick<CatalogAbility, "name" | "body" | "folder">): string =>
  ["---", `name: ${a.folder.slug}`, `description: ${a.folder.description}`, "---", "", ...bodyOf(a)].join("\n");

/** assets/ の 1 つ：スキルに付けたテンプレの、いまの版のデザイン */
export interface SkillAsset {
  /** テンプレの id */
  id: string;
  /** 開いているファイルの道（「assets/invoice-v3.html」） */
  path: string;
  /** テンプレの名前と版（「請求書（税込・内訳あり）」「v3」） */
  template: string;
  version: string;
  /** デザインから作ったファイル（自分のAI が読む形：紙の書類＝HTML・メールの文＝.txt・会社モデルの定義＝.json） */
  file: TemplateFile;
  design: TemplateDesign;
}

/** スキルに付けた「使えるテンプレ」→ assets/ の並び（まだ 1 度も配っていないテンプレは、下書きの版のデザイン） */
export function assetsOf(ids: readonly string[], templates: readonly CatalogTemplate[]): SkillAsset[] {
  return ids.flatMap((id) => {
    const t = templates.find((x) => x.id === id);
    const v = t ? (currentOf(t) ?? t.versions[0]) : undefined;
    if (!t || !v) return [];
    const file = assetFile(v.design, v.base, t.name);
    return [{ id, path: `assets/${file.name}`, template: t.name, version: v.v, file, design: v.design }];
  });
}

/** もう在る名前と重ならない名前（重なれば「（2）」「（3）」…を足す） */
export function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  for (let n = 2; n < taken.length + 3; n += 1) {
    const next = `${name}（${n}）`;
    if (!taken.includes(next)) return next;
  }
  return `${name}（${taken.length + 3}）`;
}
