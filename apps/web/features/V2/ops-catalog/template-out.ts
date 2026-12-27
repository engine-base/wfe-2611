// 運営：配るもの の、テンプレを取り出す時の形式（K-2011・決める人 2026-12-27「その時にいろんな形式に変えられるようにする」）。
//   形式は、テンプレに 1 つ固定する項目ではない。同じデザイン（template-design.ts）から、取り出す時に選ぶ「出せる形式」の一覧。
//   種類ごとに出せる形式が違う：紙の書類＝PDF・Word・HTML・画像・テキスト／メールの文＝メールの文（.txt）・メール（.eml）・HTML／会社モデルの定義＝JSON・Markdown。
//   下絵で本当に作る形式（real）は、ブラウザの中でデザインからファイルを作る（新しい依存は足さない）。
//   下絵では作らない形式（PDF・画像：日本語の字を埋めた PDF や画像を、その場では作れない）は、作ったふりをしない：選ぶと、作らない訳（why）を出す。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）
import { designHtml, designText, mailText, modelJson, modelMarkdown } from "./template-design";
import type { TemplateDesign, TemplateKind } from "./template-design";
import { textFile, type TemplateFile } from "./template-file";

export type TemplateOutKey = "pdf" | "word" | "html" | "image" | "text" | "mailtext" | "eml" | "json" | "markdown";

export interface TemplateOut {
  key: TemplateOutKey;
  /** 一覧・選ぶ所に出す名前 */
  label: string;
  /** 取り出すファイルの拡張子 */
  ext: string;
  /** 下絵で本当に作るか */
  real: boolean;
  /** 下絵では作らない訳（real＝false の時） */
  why?: string;
}

const NOT_MADE =
  "下絵では作りません（日本語の字を埋めたファイルを、その場では作れないため）。本物では、同じデザインからサーバーで作ります。いまは HTML で取り出して、ブラウザの印刷から PDF にできます。";

const OUT: Record<TemplateOutKey, TemplateOut> = {
  pdf: { key: "pdf", label: "PDF", ext: ".pdf", real: false, why: NOT_MADE },
  word: { key: "word", label: "Word", ext: ".doc", real: true },
  html: { key: "html", label: "HTML", ext: ".html", real: true },
  image: { key: "image", label: "画像", ext: ".png", real: false, why: NOT_MADE },
  text: { key: "text", label: "テキスト", ext: ".txt", real: true },
  mailtext: { key: "mailtext", label: "メールの文", ext: ".txt", real: true },
  eml: { key: "eml", label: "メール（.eml）", ext: ".eml", real: true },
  json: { key: "json", label: "JSON", ext: ".json", real: true },
  markdown: { key: "markdown", label: "Markdown", ext: ".md", real: true },
};

/** 種類ごとの、出せる形式（選ぶ所に出す順） */
export const TEMPLATE_OUTS: Record<TemplateKind, readonly TemplateOut[]> = {
  paper: [OUT.pdf, OUT.word, OUT.html, OUT.image, OUT.text],
  mail: [OUT.mailtext, OUT.eml, OUT.html],
  model: [OUT.json, OUT.markdown],
};

/** 種類ごとの、スキルのフォルダの assets/ に置く形式（自分のAI が読む形：組み方ごと読める物） */
const MAIN_OUT: Record<TemplateKind, TemplateOut> = { paper: OUT.html, mail: OUT.mailtext, model: OUT.json };

/** 出せる形式の名前の並び（「PDF・Word・HTML・画像・テキスト」） */
export const outsText = (kind: TemplateKind): string => TEMPLATE_OUTS[kind].map((o) => o.label).join("・");

/** 一覧の絞り込みの札に出す形式（いまの一覧のテンプレが出せる物だけ・同じ形式は 1 つ） */
export const outsIn = (kinds: readonly TemplateKind[]): TemplateOut[] => [
  ...new Set(kinds.flatMap((k) => TEMPLATE_OUTS[k])),
];

/** その種類が、その形式で出せるか */
export const canOut = (kind: TemplateKind, key: string): boolean => TEMPLATE_OUTS[kind].some((o) => o.key === key);

const b64Utf8 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 1) raw += String.fromCharCode(bytes[i] ?? 0);
  return btoa(raw);
};

/** メールの文 → メールのファイル（.eml：メールのソフトで下書きとして開ける。件名は UTF-8 を base64 で包む） */
const emlText = (subject: string, body: string): string =>
  [
    `Subject: =?UTF-8?B?${b64Utf8(subject)}?=`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "X-Unsent: 1",
    "",
    body,
    "",
  ].join("\r\n");

/** デザイン → その形式のファイル。下絵では作らない形式は null（作ったふりをしない）。base＝ファイルの名前の元・title＝テンプレの名前 */
export function fileOfOut(d: TemplateDesign, out: TemplateOut, base: string, title: string): TemplateFile | null {
  const name = `${base}${out.ext}`;
  switch (out.key) {
    // Word：Word で開ける HTML の書類（.doc）。組み方（題・表・枠）は HTML と同じ
    case "html":
    case "word":
      return textFile(name, designHtml(d, title));
    case "text":
      return textFile(name, designText(d));
    case "mailtext":
      return d.kind === "mail" ? textFile(name, mailText(d)) : null;
    case "eml":
      return d.kind === "mail" ? textFile(name, emlText(d.subject, d.paragraphs.join("\n\n"))) : null;
    case "json":
      return d.kind === "model" ? textFile(name, modelJson(d)) : null;
    case "markdown":
      return d.kind === "model" ? textFile(name, modelMarkdown(d, title)) : null;
    case "pdf":
    case "image":
      return null;
  }
}

/** スキルのフォルダの assets/ に置くファイル（紙の書類＝HTML・メールの文＝.txt・会社モデルの定義＝.json）。どの種類も、下絵で本当に作れる形式 */
export function assetFile(d: TemplateDesign, base: string, title: string): TemplateFile {
  const out = MAIN_OUT[d.kind];
  return fileOfOut(d, out, base, title) ?? textFile(`${base}${out.ext}`, designText(d));
}
