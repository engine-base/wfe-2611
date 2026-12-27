// 運営：配るもの の「テンプレ」の形と決まり（K-2011・決める人 2026-12-27「テンプレはいろんな形式で作れる物なのに、この画面で中身が見られない」）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）。
//   テンプレ＝スキルが作る物の書式。形式（書類・メールの文・表・スライド・PDF・会社モデルの定義）を持ち、版ごとに中身を持つ（新しい順）。
//   どのスキルが使うかは、テンプレの側では決めない（決める人 2026-12-27「スキルから選ぶようにする」）：スキルの「使えるテンプレ」で選び、
//   ここは選ばれた結果（使っているスキルの名前）を出すだけ（出どころは 1 つ：スキルの側の値から作る usedBy）。同じテンプレを、いくつのスキルでも使える。
//   止める：スキルが 1 つでも使っている間は止められない（先に、スキルの「使えるテンプレ」から外す）。
//   テンプレは実物（決める人 2026-12-27）：版ごとに元のファイル（請求書なら PDF・メールならメールの文のファイル・表なら表のファイル）を持つ。
//     自分のAIは、その実物のファイルを見て、同じ形で作る・そのまま使う。画面に出す中身（body）は、ファイルから読んだ物（決まりは template-file.ts）。
//   作る・直すと下書きの版が頭に入り、「版を出す」で配る（いまの版は配ったまま）。形式「会社モデルの定義」は決定ログ「テンプレ＝会社モデルのスナップショット」から足した
import type { PlanKey, PlanName } from "./abilities";
import { FILTER_ALL } from "./hook-filter";
import { planNamesOf, versionNo } from "./shape";
import type { TemplateFile } from "./template-file";
import type { ReleaseDraft } from "./views";

/** テンプレの形式 */
export type TemplateFormat = "doc" | "mail" | "sheet" | "slide" | "pdf" | "model";

/** 形式ごとの字：名前・受けるファイルの拡張子（上げたファイルの拡張子から、形式を自動で入れる） */
export const TEMPLATE_FORMAT: Record<TemplateFormat, { label: string; ext: readonly string[] }> = {
  doc: { label: "書類", ext: [".docx", ".md"] },
  mail: { label: "メールの文", ext: [".txt", ".eml"] },
  sheet: { label: "表", ext: [".xlsx", ".csv"] },
  slide: { label: "スライド", ext: [".pptx"] },
  pdf: { label: "PDF", ext: [".pdf"] },
  model: { label: "会社モデルの定義", ext: [".json"] },
};
export const TEMPLATE_FORMAT_ORDER: readonly TemplateFormat[] = ["doc", "mail", "sheet", "slide", "pdf", "model"];

export interface TemplateKV {
  k: string;
  v: string;
}
/** テンプレの中身の見え方（元のファイルから読んだ物。形式に合った見せ方をする）。〔 〕の中は、スキルが実行の時に入れる所。
 *  pdf＝ファイルそのものを、ブラウザの PDF の見え方で出す（中の字は読まない） */
export type TemplateBody =
  | { kind: "pdf" }
  | { kind: "mail"; subject: string; paragraphs: readonly string[] }
  | { kind: "model"; sections: readonly { title: string; items: readonly TemplateKV[] }[] }
  | { kind: "sheet"; head: readonly string[]; rows: readonly (readonly string[])[] }
  | { kind: "slides"; slides: readonly { title: string; points: readonly string[] }[] }
  | { kind: "text"; lines: readonly string[] };

/** テンプレの版 1 つ。v＝「v3」・at＝配った日（下書きは作った日）・note＝この版で変えた事 */
export interface TemplateVersion {
  v: string;
  at: string;
  note: string;
  /** 元のファイル（実物）。取り出せる */
  file: TemplateFile;
  /** ファイルから読んだ中身（実物の見え方） */
  body: TemplateBody;
  /** まだ配っていない下書きの版（頭の 1 つだけが持てる） */
  draft?: boolean;
}

export interface CatalogTemplate {
  id: string;
  name: string;
  format: TemplateFormat;
  plans: readonly PlanKey[];
  /** 使っているワークスペースの数 */
  using: number;
  /** 運営が配るのを止めた（行は残る。版を出すと、もう一度配る） */
  stopped?: boolean;
  /** 版（新しい順）。1 つ以上 */
  versions: readonly TemplateVersion[];
}

/** そのテンプレを使っているスキルの名前（スキルの「使えるテンプレ」で選ばれた結果。テンプレの側では決めない） */
export const usedBy = (id: string, skills: readonly { name: string; templates: readonly string[] }[]): string[] =>
  skills.filter((s) => s.templates.includes(id)).map((s) => s.name);

/** どのスキルも使っていない時に出す字。形式「会社モデルの定義」はスキルの書式ではないので、訳も添える */
export const NO_SKILL = "—";
export const NO_SKILL_WHY: Partial<Record<TemplateFormat, string>> = {
  model: "スキルの書式ではありません。会社モデルを作る時に、自分のAIが読むたたき台です",
};

/** スキルの「使えるテンプレ」に選べるか（止めた物は選べない。もう付いている物は、外せるように残す） */
export const pickable = (t: CatalogTemplate, picked: readonly string[]): boolean => !t.stopped || picked.includes(t.id);

/** いま配っている版（まだ 1 度も配っていなければ無い） */
export const currentOf = (t: CatalogTemplate): TemplateVersion | undefined => t.versions.find((v) => !v.draft);
/** まだ配っていない下書きの版（無ければ無い） */
export const draftOf = (t: CatalogTemplate): TemplateVersion | undefined => t.versions.find((v) => v.draft);

/** 表の「版」の列の字（「v3」・1 度も配っていなければ「v1（下書き）」） */
export function templateVersionText(t: CatalogTemplate): string {
  const now = currentOf(t);
  return now ? now.v : `${draftOf(t)?.v ?? "v1"}（下書き）`;
}

/** 版を選ぶ札の字（「v4（下書き）」「v3（いまの版）」「v2」） */
export function versionLabel(t: CatalogTemplate, v: TemplateVersion): string {
  if (v.draft) return `${v.v}（下書き）`;
  return v === currentOf(t) ? `${v.v}（いまの版）` : v.v;
}

/** 次に配る版の字：下書きが在ればその版・無ければいまの版の 1 つ上 */
const nextV = (t: CatalogTemplate): string => draftOf(t)?.v ?? `v${versionNo(currentOf(t)?.v ?? "v0") + 1}`;

/** 版を配る確かめの中身 */
export function templateRelease(t: CatalogTemplate, defs: readonly PlanName[]): ReleaseDraft {
  return {
    name: t.name,
    from: currentOf(t)?.v ?? "",
    to: nextV(t),
    to_plans: planNamesOf(defs, t.plans),
    using: t.using,
  };
}

/** 止めた後のテンプレ：配るのを止める（行と版は残る・使っているワークスペースは 0） */
export const stoppedTemplate = (t: CatalogTemplate): CatalogTemplate => ({ ...t, stopped: true, using: 0 });

/** 版を配った後のテンプレ：下書きが在ればその版を配る・無ければ、いまの中身のまま新しい版として配る。止めていた物は、もう一度配る */
export function releasedTemplate(before: CatalogTemplate, today: string): CatalogTemplate {
  const t: CatalogTemplate = Object.fromEntries(
    Object.entries(before).filter(([k]) => k !== "stopped"),
  ) as CatalogTemplate;
  const draft = draftOf(t);
  if (draft) {
    return {
      ...t,
      versions: t.versions.map((v) =>
        v === draft ? { v: v.v, at: today, note: v.note, file: v.file, body: v.body } : v,
      ),
    };
  }
  const now = currentOf(t);
  if (!now) return t;
  return {
    ...t,
    versions: [
      { v: nextV(t), at: today, note: "中身は前の版のまま、新しい版として配った", file: now.file, body: now.body },
      ...t.versions,
    ],
  };
}

/** 開いた中身で、その場で直した所（直した欄だけを持つ） */
export type TemplatePatch = Partial<Pick<CatalogTemplate, "name" | "plans">>;

/** その場で直した後のテンプレ：直した欄が替わり、次の版の下書きが頭に入る（中身はいまの版のまま。下書きがもう在れば、その下書きのまま） */
export function touchedTemplate(t: CatalogTemplate, patch: TemplatePatch, today: string): CatalogTemplate {
  const now = currentOf(t);
  if (draftOf(t) || !now) return { ...t, ...patch };
  const draft: TemplateVersion = {
    v: nextV(t),
    at: today,
    note: "項目を直した",
    file: now.file,
    body: now.body,
    draft: true,
  };
  return { ...t, ...patch, versions: [draft, ...t.versions] };
}

// ---- 絞り込み ----

/** テンプレの一覧にいま掛かっている条件（入れ物が持つ） */
export interface TemplateFilter {
  q: string;
  /** 配るプランの鍵（選んでいなければ all） */
  plan: string;
  /** 形式（選んでいなければ all） */
  format: string;
}
export const TEMPLATE_FILTER_NONE: TemplateFilter = { q: "", plan: FILTER_ALL, format: FILTER_ALL };

export const templateFilterOn = (f: TemplateFilter): boolean =>
  f.q.trim() !== "" || f.plan !== FILTER_ALL || f.format !== FILTER_ALL;

/** 探す欄で当てる字。used＝使っているスキルの名前 */
export const templateText = (t: CatalogTemplate, used: readonly string[]): string =>
  `${t.name} ${TEMPLATE_FORMAT[t.format].label} ${used.join(" ")} ${templateVersionText(t)}`;

/** 条件（配るプラン・形式・文字）に合うテンプレだけを残す。重ねてかけられる。usedOf＝そのテンプレを使っているスキルの名前 */
export function filterTemplates(
  rows: readonly CatalogTemplate[],
  f: TemplateFilter,
  usedOf: (t: CatalogTemplate) => readonly string[],
): CatalogTemplate[] {
  const word = f.q.trim().toLowerCase();
  return rows.filter(
    (t) =>
      (f.plan === FILTER_ALL || t.plans.includes(f.plan)) &&
      (f.format === FILTER_ALL || t.format === f.format) &&
      (word === "" || templateText(t, usedOf(t)).toLowerCase().includes(word)),
  );
}

// ---- 作る・直す の小窓 ----

/** 「テンプレを作る」「直す」の小窓に入れてある値。
 *  入れ方は「ファイルを上げる」が主（上げた物が、その場で実物の形で見える）。メールの文だけは、できあがりの形の上で直せる（write） */
export interface TemplateForm {
  /** 直しているテンプレの id（作る時は null） */
  id: string | null;
  name: string;
  /** 形式（上げたファイルの拡張子から自動で入る。同じ拡張子を受ける形式が 2 つ在る時だけ、選び直せる） */
  format: TemplateFormat;
  /** 上げたファイル（まだ無ければ null）。メールの文をここで直している時は、直した文から作り直したファイル */
  file: TemplateFile | null;
  /** ファイルから読めた中身（できあがりの形で見せる） */
  body: TemplateBody | null;
  /** ファイルを読んでいる間 */
  reading?: boolean;
  /** メールの文を、できあがりの形の上で直している（ファイルなしで書き始めた・メールの文のテンプレを直している） */
  write?: boolean;
  /** 直す時：この版で変えた事 */
  note: string;
  plans: readonly PlanKey[];
}
export type TemplateFormErrors = Partial<Record<"name" | "file" | "note" | "plans", string>>;

/** 何も入れていない「テンプレを作る」の小窓（配るプランは全部に印。形式はファイルを上げると入る） */
export function blankTemplateForm(defs: readonly PlanName[]): TemplateForm {
  return { id: null, name: "", format: "pdf", file: null, body: null, note: "", plans: defs.map((d) => d.key) };
}

/** テンプレ → 「直す」の小窓に入れてある値（いちばん新しい版の実物から始める） */
export function formOfTemplate(t: CatalogTemplate): TemplateForm {
  const top = t.versions[0];
  return {
    id: t.id,
    name: t.name,
    format: t.format,
    file: top?.file ?? null,
    body: top?.body ?? null,
    ...(t.format === "mail" ? { write: true } : {}),
    note: "",
    plans: t.plans,
  };
}

/** 小窓の誤り。names＝ほかのテンプレの名前 */
export function templateFormErrors(f: TemplateForm, names: readonly string[]): TemplateFormErrors {
  const name = f.name.trim();
  const mail = f.body?.kind === "mail" ? f.body : undefined;
  return {
    ...(name === ""
      ? { name: "名前を入れてください" }
      : names.includes(name)
        ? { name: "同じ名前のテンプレがもう在ります。別の名前にしてください" }
        : {}),
    ...(!f.file || !f.body
      ? { file: "テンプレのファイルを上げてください" }
      : mail && mail.subject.trim() === ""
        ? { file: "件名を入れてください" }
        : mail && mail.paragraphs.length === 0
          ? { file: "文面を 1 行以上入れてください" }
          : {}),
    ...(f.id !== null && f.note.trim() === "" ? { note: "この版で変えた事を入れてください" } : {}),
    ...(f.plans.length === 0 ? { plans: "配るプランを 1 つ以上選んでください" } : {}),
  };
}

/** 作る小窓の値 → テンプレの下書きの行（版は v1 の下書き）。ファイルがまだ無ければ作らない（null） */
export function templateOfForm(f: TemplateForm, id: string, today: string): CatalogTemplate | null {
  if (!f.file || !f.body) return null;
  return {
    id,
    name: f.name.trim(),
    format: f.format,
    plans: f.plans,
    using: 0,
    versions: [
      {
        v: "v1",
        at: today,
        note: `まだ配っていない。${today} に ${f.file.name} を上げた`,
        file: f.file,
        body: f.body,
        draft: true,
      },
    ],
  };
}

/** 直す小窓の値 → 直した後のテンプレ：名前・配るプランが替わり、差し替えたファイルは下書きの版として頭に入る（下書きがもう在れば置き換える） */
export function editedTemplate(t: CatalogTemplate, f: TemplateForm, today: string): CatalogTemplate {
  if (!f.file || !f.body) return t;
  const draft: TemplateVersion = {
    v: nextV(t),
    at: today,
    note: f.note.trim(),
    file: f.file,
    body: f.body,
    draft: true,
  };
  return {
    ...t,
    name: f.name.trim(),
    plans: f.plans,
    versions: [draft, ...t.versions.filter((v) => !v.draft)],
  };
}
