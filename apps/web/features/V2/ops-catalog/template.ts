// 運営：配るもの の「テンプレ」の形と決まり（K-2011・決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにするのがいいのでは」）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）。
//   テンプレ＝スキルが作る物の書式。正本は「デザイン」＝組み方と差し込む欄（template-design.ts）。画像にした PDF は持たない。版ごとにデザインを持つ（新しい順）。
//   形式（PDF・Word・HTML・メールの文 など）は、テンプレに 1 つ固定する項目ではない：同じデザインから、取り出す時に選ぶ「出せる形式」（template-out.ts）。
//   種類（紙の書類・メールの文・会社モデルの定義）は、デザインの組み方の違い。種類ごとに、出せる形式が違う。
//   手元のファイル（PDF・Word など）を上げた時は、それを元にデザインへ起こす（template-file.ts）。元にしたファイルは、版ごとに持ち続ける（source）。
//   どのスキルが使うかは、テンプレの側では決めない（決める人 2026-12-27「スキルから選ぶようにする」）：スキルの「使えるテンプレ」で選び、
//   ここは選ばれた結果（使っているスキルの名前）を出すだけ（出どころは 1 つ：スキルの側の値から作る usedBy）。同じテンプレを、いくつのスキルでも使える。
//   止める：スキルが 1 つでも使っている間は止められない（先に、スキルの「使えるテンプレ」から外す）。
//   作る・直すと下書きの版が頭に入り、「版を出す」で配る（いまの版は配ったまま）。種類「会社モデルの定義」は決定ログ「テンプレ＝会社モデルのスナップショット」から足した
import type { PlanKey, PlanName } from "./abilities";
import { FILTER_ALL } from "./hook-filter";
import { planNamesOf, versionNo } from "./shape";
import { TEMPLATE_KIND, designEmpty } from "./template-design";
import type { TemplateDesign, TemplateKind } from "./template-design";
import type { TemplateSource } from "./template-file";
import { canOut, outsText } from "./template-out";
import type { ReleaseDraft } from "./views";

/** テンプレの版 1 つ。v＝「v3」・at＝配った日（下書きは作った日）・note＝この版で変えた事 */
export interface TemplateVersion {
  v: string;
  at: string;
  note: string;
  /** 取り出すファイルの名前の元（「invoice-v3」。形式の拡張子を後ろに付ける） */
  base: string;
  /** デザイン（正本）。画面はこれを字と線で出し、取り出す時は、これから選んだ形式のファイルを作る */
  design: TemplateDesign;
  /** 元にしたファイルと起こし方（手元のファイルを上げて起こした版だけが持つ） */
  source?: TemplateSource;
  /** まだ配っていない下書きの版（頭の 1 つだけが持てる） */
  draft?: boolean;
}

export interface CatalogTemplate {
  id: string;
  name: string;
  /** 種類（デザインの組み方。版のデザインは、どれもこの種類） */
  kind: TemplateKind;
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

/** どのスキルも使っていない時に出す字。種類「会社モデルの定義」はスキルの書式ではないので、訳も添える */
export const NO_SKILL = "—";
export const NO_SKILL_WHY: Partial<Record<TemplateKind, string>> = {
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
        v === draft
          ? {
              v: v.v,
              at: today,
              note: v.note,
              base: v.base,
              design: v.design,
              ...(v.source ? { source: v.source } : {}),
            }
          : v,
      ),
    };
  }
  const now = currentOf(t);
  if (!now) return t;
  return {
    ...t,
    versions: [{ ...now, v: nextV(t), at: today, note: "中身は前の版のまま、新しい版として配った" }, ...t.versions],
  };
}

/** 開いた中身で、その場で直した所（直した欄だけを持つ） */
export type TemplatePatch = Partial<Pick<CatalogTemplate, "name" | "plans">>;

/** その場で直した後のテンプレ：直した欄が替わり、次の版の下書きが頭に入る（中身はいまの版のまま。下書きがもう在れば、その下書きのまま） */
export function touchedTemplate(t: CatalogTemplate, patch: TemplatePatch, today: string): CatalogTemplate {
  const now = currentOf(t);
  if (draftOf(t) || !now) return { ...t, ...patch };
  const draft: TemplateVersion = { ...now, v: nextV(t), at: today, note: "項目を直した", draft: true };
  return { ...t, ...patch, versions: [draft, ...t.versions] };
}

// ---- 絞り込み ----

/** テンプレの一覧にいま掛かっている条件（入れ物が持つ） */
export interface TemplateFilter {
  q: string;
  /** 配るプランの鍵（選んでいなければ all） */
  plan: string;
  /** 出せる形式の鍵（選んでいなければ all）。その形式で出せるテンプレだけを残す */
  out: string;
}
export const TEMPLATE_FILTER_NONE: TemplateFilter = { q: "", plan: FILTER_ALL, out: FILTER_ALL };

export const templateFilterOn = (f: TemplateFilter): boolean =>
  f.q.trim() !== "" || f.plan !== FILTER_ALL || f.out !== FILTER_ALL;

/** 探す欄で当てる字。used＝使っているスキルの名前 */
export const templateText = (t: CatalogTemplate, used: readonly string[]): string =>
  `${t.name} ${TEMPLATE_KIND[t.kind]} ${outsText(t.kind)} ${used.join(" ")} ${templateVersionText(t)}`;

/** 条件（配るプラン・出せる形式・文字）に合うテンプレだけを残す。重ねてかけられる。usedOf＝そのテンプレを使っているスキルの名前 */
export function filterTemplates(
  rows: readonly CatalogTemplate[],
  f: TemplateFilter,
  usedOf: (t: CatalogTemplate) => readonly string[],
): CatalogTemplate[] {
  const word = f.q.trim().toLowerCase();
  return rows.filter(
    (t) =>
      (f.plan === FILTER_ALL || t.plans.includes(f.plan)) &&
      (f.out === FILTER_ALL || canOut(t.kind, f.out)) &&
      (word === "" || templateText(t, usedOf(t)).toLowerCase().includes(word)),
  );
}

// ---- 作る・直す の小窓 ----

/** 「テンプレを作る」「直す」の小窓に入れてある値。
 *  入れ方は 2 つ：手元のファイルを上げてデザインに起こす／ファイルなしで、メールの文をここで書く。起こしたデザインは、紙の上で字を押して直せる */
export interface TemplateForm {
  /** 直しているテンプレの id（作る時は null） */
  id: string | null;
  name: string;
  /** 種類（上げたファイルから決まる。直す時は変えない） */
  kind: TemplateKind;
  /** 取り出すファイルの名前の元（上げたファイルの名前から。無ければテンプレの名前） */
  base: string;
  /** デザイン（まだ無ければ null） */
  design: TemplateDesign | null;
  /** 元にしたファイルと起こし方（上げて起こした時だけ） */
  source: TemplateSource | null;
  /** ファイルを読んでいる間 */
  reading?: boolean;
  /** 直す時：この版で変えた事 */
  note: string;
  plans: readonly PlanKey[];
}
export type TemplateFormErrors = Partial<Record<"name" | "file" | "note" | "plans", string>>;

/** 何も入れていない「テンプレを作る」の小窓（配るプランは全部に印。種類はファイルを上げると入る） */
export function blankTemplateForm(defs: readonly PlanName[]): TemplateForm {
  return {
    id: null,
    name: "",
    kind: "paper",
    base: "",
    design: null,
    source: null,
    note: "",
    plans: defs.map((d) => d.key),
  };
}

/** テンプレ → 「直す」の小窓に入れてある値（いちばん新しい版のデザインから始める） */
export function formOfTemplate(t: CatalogTemplate): TemplateForm {
  const top = t.versions[0];
  return {
    id: t.id,
    name: t.name,
    kind: t.kind,
    base: top?.base ?? "",
    design: top?.design ?? null,
    source: top?.source ?? null,
    note: "",
    plans: t.plans,
  };
}

/** 小窓の誤り。names＝ほかのテンプレの名前 */
export function templateFormErrors(f: TemplateForm, names: readonly string[]): TemplateFormErrors {
  const name = f.name.trim();
  const d = f.design;
  return {
    ...(name === ""
      ? { name: "名前を入れてください" }
      : names.includes(name)
        ? { name: "同じ名前のテンプレがもう在ります。別の名前にしてください" }
        : {}),
    ...(!d
      ? { file: "手元のファイルを上げるか、メールの文をここで書いてください" }
      : d.kind === "mail" && d.subject.trim() === ""
        ? { file: "件名を入れてください" }
        : d.kind === "mail" && d.paragraphs.length === 0
          ? { file: "文面を 1 行以上入れてください" }
          : designEmpty(d)
            ? { file: "デザインの中身が空です。字の入ったファイルを上げてください" }
            : {}),
    ...(f.id !== null && f.note.trim() === "" ? { note: "この版で変えた事を入れてください" } : {}),
    ...(f.plans.length === 0 ? { plans: "配るプランを 1 つ以上選んでください" } : {}),
  };
}

/** 小窓の値 → 下書きの版（デザインがまだ無ければ作らない） */
function draftOfForm(f: TemplateForm, v: string, today: string, note: string): TemplateVersion | null {
  if (!f.design) return null;
  return {
    v,
    at: today,
    note,
    base: f.base.trim() || f.name.trim(),
    design: f.design,
    ...(f.source ? { source: f.source } : {}),
    draft: true,
  };
}

/** 作る小窓の値 → テンプレの下書きの行（版は v1 の下書き）。デザインがまだ無ければ作らない（null） */
export function templateOfForm(f: TemplateForm, id: string, today: string): CatalogTemplate | null {
  const how = f.source ? `${f.source.file.name} から起こした` : "ここで書いた";
  const draft = draftOfForm(f, "v1", today, `まだ配っていない。${today} に ${how}`);
  if (!draft) return null;
  return { id, name: f.name.trim(), kind: f.kind, plans: f.plans, using: 0, versions: [draft] };
}

/** 直す小窓の値 → 直した後のテンプレ：名前・配るプランが替わり、直したデザインは下書きの版として頭に入る（下書きがもう在れば置き換える） */
export function editedTemplate(t: CatalogTemplate, f: TemplateForm, today: string): CatalogTemplate {
  const draft = draftOfForm(f, nextV(t), today, f.note.trim());
  if (!draft) return t;
  return {
    ...t,
    name: f.name.trim(),
    plans: f.plans,
    versions: [draft, ...t.versions.filter((v) => !v.draft)],
  };
}
