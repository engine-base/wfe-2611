// 運営：配るもの の「テンプレ」の形と決まり（K-2011・決める人 2026-12-27「テンプレはいろんな形式で作れる物なのに、この画面で中身が見られない」）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）。
//   テンプレ＝スキルが作る物の書式。形式（書類・メールの文・表・スライド・PDF・会社モデルの定義）を持ち、版ごとに中身を持つ（新しい順）。
//   どのスキルが使うかは、テンプレの側では決めない（決める人 2026-12-27「スキルから選ぶようにする」）：スキルの「使えるテンプレ」で選び、
//   ここは選ばれた結果（使っているスキルの名前）を出すだけ（出どころは 1 つ：スキルの側の値から作る usedBy）。同じテンプレを、いくつのスキルでも使える。
//   止める：スキルが 1 つでも使っている間は止められない（先に、スキルの「使えるテンプレ」から外す）。
//   作る・直すと下書きの版が頭に入り、「版を出す」で配る（いまの版は配ったまま）。形式「会社モデルの定義」は決定ログ「テンプレ＝会社モデルのスナップショット」から足した
import type { PlanKey, PlanName } from "./abilities";
import { FILTER_ALL } from "./hook-filter";
import { planNamesOf, versionNo } from "./shape";
import type { ReleaseDraft } from "./views";

/** テンプレの形式 */
export type TemplateFormat = "doc" | "mail" | "sheet" | "slide" | "pdf" | "model";

/** 形式ごとの字：名前・その場で書く時の欄の説明・受けるファイルの拡張子 */
export const TEMPLATE_FORMAT: Record<TemplateFormat, { label: string; hint: string; ext: readonly string[] }> = {
  doc: { label: "書類", hint: "1 行ずつ、書類の文を書きます", ext: [".docx", ".md"] },
  mail: { label: "メールの文", hint: "段落の間は 1 行あけます", ext: [".txt", ".md"] },
  sheet: { label: "表", hint: "1 行目が見出し。列は「,」で区切ります", ext: [".xlsx", ".csv"] },
  slide: { label: "スライド", hint: "1 枚ごとに題を 1 行、その下に「・」で始まる行で中身を書きます", ext: [".pptx"] },
  pdf: { label: "PDF", hint: "1 行ずつ、紙に出す文を書きます", ext: [".pdf"] },
  model: {
    label: "会社モデルの定義",
    hint: "区切りの名前を「■」で始まる行に、その下に「項目：値」を 1 行ずつ書きます",
    ext: [".json"],
  },
};
export const TEMPLATE_FORMAT_ORDER: readonly TemplateFormat[] = ["doc", "mail", "sheet", "slide", "pdf", "model"];

export interface TemplateKV {
  k: string;
  v: string;
}
export interface InvoiceLine {
  name: string;
  qty: number;
  price: number;
}
/** テンプレの中身（形式に合った見せ方をする）。〔 〕の中は、スキルが実行の時に入れる所 */
export type TemplateBody =
  | { kind: "invoice"; title: string; facts: readonly TemplateKV[]; lines: readonly InvoiceLine[]; note: string }
  | { kind: "mail"; subject: string; paragraphs: readonly string[] }
  | { kind: "model"; sections: readonly { title: string; items: readonly TemplateKV[] }[] }
  | { kind: "sheet"; head: readonly string[]; rows: readonly (readonly string[])[] }
  | { kind: "slides"; slides: readonly { title: string; points: readonly string[] }[] }
  | { kind: "text"; lines: readonly string[] }
  | { kind: "file"; file: string };

/** テンプレの版 1 つ。v＝「v3」・at＝配った日（下書きは作った日）・note＝この版で変えた事 */
export interface TemplateVersion {
  v: string;
  at: string;
  note: string;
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
      versions: t.versions.map((v) => (v === draft ? { v: v.v, at: today, note: v.note, body: v.body } : v)),
    };
  }
  const now = currentOf(t);
  if (!now) return t;
  return {
    ...t,
    versions: [
      { v: nextV(t), at: today, note: "中身は前の版のまま、新しい版として配った", body: now.body },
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
  const draft: TemplateVersion = { v: nextV(t), at: today, note: "項目を直した", body: now.body, draft: true };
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

/** 入れ方：file＝ファイルを上げる／write＝その場で書く */
export type TemplateHow = "file" | "write";

/** 「テンプレを作る」「直す」の小窓に入れてある値 */
export interface TemplateForm {
  /** 直しているテンプレの id（作る時は null） */
  id: string | null;
  name: string;
  format: TemplateFormat;
  how: TemplateHow;
  /** 上げたファイルの名前（選んでいなければ空） */
  file: string;
  /** 中身の頭の 1 行（メールの文＝件名／請求書＝備考。ほかは使わない） */
  head: string;
  /** 中身の文（形式ごとの書き方は TEMPLATE_FORMAT の hint） */
  text: string;
  /** 直す時：この版で変えた事 */
  note: string;
  plans: readonly PlanKey[];
  /** 直す時：元の中身の種類（請求書の形のまま直す時に使う） */
  base?: TemplateBody;
}
export type TemplateFormErrors = Partial<Record<"name" | "file" | "head" | "text" | "note" | "plans", string>>;

const linesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
const cells = (line: string): string[] => line.split(",").map((c) => c.trim());

/** 中身 → 小窓の欄の字（頭の 1 行と文） */
export function draftOfBody(b: TemplateBody): { head: string; text: string } {
  switch (b.kind) {
    case "invoice":
      return { head: b.note, text: b.lines.map((l) => `${l.name}, ${l.qty}, ${l.price}`).join("\n") };
    case "mail":
      return { head: b.subject, text: b.paragraphs.join("\n\n") };
    case "model":
      return {
        head: "",
        text: b.sections.map((s) => [`■${s.title}`, ...s.items.map((i) => `${i.k}：${i.v}`)].join("\n")).join("\n"),
      };
    case "sheet":
      return { head: "", text: [b.head, ...b.rows].map((r) => r.join(", ")).join("\n") };
    case "slides":
      return { head: "", text: b.slides.map((s) => [s.title, ...s.points.map((x) => `・${x}`)].join("\n")).join("\n") };
    case "text":
      return { head: "", text: b.lines.join("\n") };
    case "file":
      return { head: "", text: "" };
  }
}

/** その場で書く時の、中身の種類（直す時は元の種類のまま・作る時は形式から決める） */
function writeKind(f: TemplateForm): Exclude<TemplateBody["kind"], "file"> {
  if (f.base && f.base.kind !== "file") return f.base.kind;
  const byFormat: Record<TemplateFormat, Exclude<TemplateBody["kind"], "file" | "invoice">> = {
    doc: "text",
    mail: "mail",
    sheet: "sheet",
    slide: "slides",
    pdf: "text",
    model: "model",
  };
  return byFormat[f.format];
}

/** 頭の 1 行の欄の名前（その欄を使わない中身なら無い） */
export function headLabel(f: TemplateForm): string | undefined {
  if (f.how === "file") return undefined;
  const kind = writeKind(f);
  return kind === "mail" ? "件名" : kind === "invoice" ? "備考" : undefined;
}
/** 中身の欄の名前と書き方 */
export function textLabel(f: TemplateForm): { label: string; hint: string } {
  return writeKind(f) === "invoice"
    ? { label: "内訳", hint: "1 行に 1 つ：品名, 数量, 単価" }
    : { label: "中身", hint: TEMPLATE_FORMAT[f.format].hint };
}

/** 小窓の値 → 中身 */
export function bodyOfForm(f: TemplateForm): TemplateBody {
  if (f.how === "file") return { kind: "file", file: f.file };
  const rows = linesOf(f.text);
  const kind = writeKind(f);
  if (kind === "invoice") {
    const base = f.base?.kind === "invoice" ? f.base : undefined;
    return {
      kind,
      title: base?.title ?? "請求書",
      facts: base?.facts ?? [],
      lines: rows.map((r) => {
        const [name = "", qty = "", price = ""] = cells(r);
        return { name, qty: Number(qty) || 0, price: Number(price) || 0 };
      }),
      note: f.head.trim(),
    };
  }
  if (kind === "mail") {
    const paragraphs = f.text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p !== "");
    return { kind, subject: f.head.trim(), paragraphs };
  }
  if (kind === "sheet") return { kind, head: cells(rows[0] ?? ""), rows: rows.slice(1).map(cells) };
  if (kind === "slides") {
    const slides = rows.reduce<{ title: string; points: string[] }[]>((acc, r) => {
      const last = acc[acc.length - 1];
      if (r.startsWith("・") && last) return [...acc.slice(0, -1), { ...last, points: [...last.points, r.slice(1)] }];
      return [...acc, { title: r, points: [] }];
    }, []);
    return { kind, slides };
  }
  if (kind === "model") {
    const sections = rows.reduce<{ title: string; items: TemplateKV[] }[]>((acc, r) => {
      const last = acc[acc.length - 1];
      if (r.startsWith("■") || !last) return [...acc, { title: r.replace(/^■/, ""), items: [] }];
      const at = r.indexOf("：");
      const item = at < 0 ? { k: r, v: "" } : { k: r.slice(0, at), v: r.slice(at + 1) };
      return [...acc.slice(0, -1), { ...last, items: [...last.items, item] }];
    }, []);
    return { kind, sections };
  }
  return { kind, lines: rows };
}

/** 何も入れていない「テンプレを作る」の小窓（配るプランは全部に印） */
export function blankTemplateForm(defs: readonly PlanName[]): TemplateForm {
  return {
    id: null,
    name: "",
    format: "doc",
    how: "write",
    file: "",
    head: "",
    text: "",
    note: "",
    plans: defs.map((d) => d.key),
  };
}

/** テンプレ → 「直す」の小窓に入れてある値（いちばん新しい版の中身から始める） */
export function formOfTemplate(t: CatalogTemplate): TemplateForm {
  const top = t.versions[0];
  const body: TemplateBody = top?.body ?? { kind: "text", lines: [] };
  return {
    id: t.id,
    name: t.name,
    format: t.format,
    how: body.kind === "file" ? "file" : "write",
    file: body.kind === "file" ? body.file : "",
    ...draftOfBody(body),
    note: "",
    plans: t.plans,
    base: body,
  };
}

/** 選んだファイルが、その形式で受ける拡張子か */
export const fileFits = (format: TemplateFormat, file: string): boolean =>
  TEMPLATE_FORMAT[format].ext.some((e) => file.toLowerCase().endsWith(e));

/** 小窓の誤り。names＝ほかのテンプレの名前 */
export function templateFormErrors(f: TemplateForm, names: readonly string[]): TemplateFormErrors {
  const name = f.name.trim();
  const head = headLabel(f);
  const exts = TEMPLATE_FORMAT[f.format].ext.join("・");
  return {
    ...(name === ""
      ? { name: "名前を入れてください" }
      : names.includes(name)
        ? { name: "同じ名前のテンプレがもう在ります。別の名前にしてください" }
        : {}),
    ...(f.how === "file" && f.file === "" ? { file: "ファイルを選んでください" } : {}),
    ...(f.how === "file" && f.file !== "" && !fileFits(f.format, f.file)
      ? { file: `${f.file} は、この形式で受けるファイル（${exts}）ではありません` }
      : {}),
    ...(head === "件名" && f.head.trim() === "" ? { head: "件名を入れてください" } : {}),
    ...(f.how === "write" && linesOf(f.text).length === 0 ? { text: "中身を入れてください" } : {}),
    ...(f.id !== null && f.note.trim() === "" ? { note: "この版で変えた事を入れてください" } : {}),
    ...(f.plans.length === 0 ? { plans: "配るプランを 1 つ以上選んでください" } : {}),
  };
}

/** 作る小窓の値 → テンプレの下書きの行（版は v1 の下書き） */
export function templateOfForm(f: TemplateForm, id: string, today: string): CatalogTemplate {
  return {
    id,
    name: f.name.trim(),
    format: f.format,
    plans: f.plans,
    using: 0,
    versions: [
      { v: "v1", at: today, note: `まだ配っていない。${today} に作り始めた`, body: bodyOfForm(f), draft: true },
    ],
  };
}

/** 直す小窓の値 → 直した後のテンプレ：名前・配るプランが替わり、中身は下書きの版として頭に入る（下書きがもう在れば置き換える） */
export function editedTemplate(t: CatalogTemplate, f: TemplateForm, today: string): CatalogTemplate {
  const draft: TemplateVersion = { v: nextV(t), at: today, note: f.note.trim(), body: bodyOfForm(f), draft: true };
  return {
    ...t,
    name: f.name.trim(),
    plans: f.plans,
    versions: [draft, ...t.versions.filter((v) => !v.draft)],
  };
}
