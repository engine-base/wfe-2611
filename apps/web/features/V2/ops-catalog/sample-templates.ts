// 運営：配るもの の仮の値のうち、テンプレの状態の入口（K-2011）。sample.ts が 800 行を超えるので、テンプレの分だけをここに分けた（値の出どころは sample.ts の OPS_CATALOG のまま）。
//   テンプレの正本はデザイン（template-designs.ts）。形式は取り出す時に選ぶ（決める人 2026-12-27）
import { PLAN_DEFS } from "@/features/V2/plans-sample";
import { OPS_CATALOG } from "./sample";
import { TEMPLATE_FILTER_NONE, blankTemplateForm, formOfTemplate } from "./template";
import type { TemplateDesign } from "./template-design";
import { INVOICE_V3 } from "./template-designs";
import { TEMPLATE_EXT, textFile, type TemplateFile } from "./template-file";
import { TEMPLATES } from "./template-sample";
import type { OpsCatalogViewProps } from "./views";

const TEMPLATE_TAB: OpsCatalogViewProps = { ...OPS_CATALOG, tab: "templates" };
/** メールの文をここで書いている途中の見本（件名と 1 段落） */
const NEW_MAIL = {
  kind: "mail" as const,
  subject: "〔相手の会社名〕様 本日のお礼",
  paragraphs: ["〔相手の担当者名〕様\n本日はお時間をいただき、ありがとうございました。"],
};
/** 上げた見積書の Markdown（字として読める物）の見本。下の ESTIMATE_DESIGN は、これを起こす道（template-file.ts の designOfFile）が返す形と同じ値を、手で書いた物 */
const ESTIMATE_MD_TEXT = [
  "# 御見積書",
  "",
  "〔顧客の会社名〕 御中",
  "下記のとおり、お見積り申し上げます。",
  "",
  "## 内訳",
  "",
  "| 内訳 | 数量 | 単価 | 金額 |",
  "| --- | --- | --- | --- |",
  "| 〔内訳 1〕 | 〔数量〕 | 〔単価〕 | 〔金額〕 |",
  "",
  "## 有効期限",
  "",
  "発行日から 〔有効期限の日数〕 日",
  "",
].join("\n");
const ESTIMATE_MD: TemplateFile = textFile("estimate.md", ESTIMATE_MD_TEXT);
const ESTIMATE_DESIGN: TemplateDesign = {
  kind: "paper",
  blocks: [
    { kind: "title", text: "御見積書" },
    { kind: "text", lines: ["〔顧客の会社名〕 御中", "下記のとおり、お見積り申し上げます。"] },
    { kind: "heading", text: "内訳" },
    {
      kind: "table",
      head: ["内訳", "数量", "単価", "金額"],
      rows: [["〔内訳 1〕", "〔数量〕", "〔単価〕", "〔金額〕"]],
    },
    { kind: "heading", text: "有効期限" },
    { kind: "text", lines: ["発行日から 〔有効期限の日数〕 日"] },
  ],
};
/** テンプレの 1 行を開いた：請求書（紙の書類）のデザイン */
export const OPS_CATALOG_TEMPLATE_OPEN: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t1" };
/** 前の版に切り替えた：請求書の v2 */
export const OPS_CATALOG_TEMPLATE_OLD: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  templateShown: "v2",
};
/** メールの文のテンプレを開いた：アプローチ文 */
export const OPS_CATALOG_TEMPLATE_MAIL: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t2" };
/** 会社モデルの定義のテンプレを開いた：受託開発（一人社長） */
export const OPS_CATALOG_TEMPLATE_MODEL: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t3" };
/** 請求書のテンプレを、頁で開いた（左に項目の行と請求書のデザイン、右のパネルに 版の履歴＝前の版と今の版の切り替え） */
export const OPS_CATALOG_TEMPLATE_PAGE: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t1", place: "page" };
/** 頁で開いた請求書の「取り出す」を押した：出せる形式の一覧が開いている */
export const OPS_CATALOG_TEMPLATE_TAKE: OpsCatalogViewProps = { ...OPS_CATALOG_TEMPLATE_PAGE, templateTake: true };
/** 出せる形式の札で絞った：PDF で出せるテンプレだけ（請求書） */
export const OPS_CATALOG_TEMPLATE_OUT: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateFilter: { ...TEMPLATE_FILTER_NONE, out: "pdf" },
};
/** 「テンプレを作る」の小窓（何も入れていない：名前・手元のファイルを上げる所・配るプラン。形式を選ぶ欄は無い） */
export const OPS_CATALOG_TEMPLATE_NEW: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: blankTemplateForm(PLAN_DEFS),
};
/** 字として読めるファイル（見積書の .md）を上げた後：本当に読んで起こしたデザインが、紙の形で見える（名前は、ファイルの名前から入る） */
export const OPS_CATALOG_TEMPLATE_NEW_FILE: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: {
    ...blankTemplateForm(PLAN_DEFS),
    name: "estimate",
    kind: "paper",
    base: "estimate",
    design: ESTIMATE_DESIGN,
    source: { file: ESTIMATE_MD, raised: "read", how: "ファイルの字を読んで、デザインに起こしました。" },
  },
};
/** PDF を上げた後：下絵では中を読めないので、起こした後の見本の形（請求書）と、そうである事の帯が出る */
export const OPS_CATALOG_TEMPLATE_NEW_PDF: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: {
    ...blankTemplateForm(PLAN_DEFS),
    name: "請求書（自社の書式）",
    kind: "paper",
    base: "請求書（自社の書式）",
    design: INVOICE_V3,
    source: {
      file: { name: "請求書（自社の書式）.pdf", size: 68858, mime: "application/pdf" },
      raised: "sample",
      how: "下絵では、PDF の中は読めません。本物では、自分のAI が PDF を読んでデザインに起こします。下は、起こした後の見本の形（請求書）で、上げた PDF の中身ではありません。",
    },
  },
};
/** 「ファイルなしで、メールの文をここで書く」：紙の上で、件名と文面を押して書く */
export const OPS_CATALOG_TEMPLATE_NEW_MAIL: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: { ...blankTemplateForm(PLAN_DEFS), name: "お礼のメール", kind: "mail", design: NEW_MAIL },
};
/** デザインに起こせない形式のファイルを選んだ（欄の下に訳。受けない） */
export const OPS_CATALOG_TEMPLATE_NEW_BAD: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: blankTemplateForm(PLAN_DEFS),
  templateErrors: {
    file: `見積の控え.png は、デザインに起こせるファイル（${TEMPLATE_EXT.join("・")}）ではありません`,
  },
};
/** 開いた所から「中身を直す」を押した：アプローチ文（メールの文）は、紙の上で件名と文面を直す */
export const OPS_CATALOG_TEMPLATE_EDIT: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t2",
  templateForm: TEMPLATES.slice(1, 2).map(formOfTemplate)[0] ?? null,
};
/** 開いた所から「中身を直す」を押した：請求書（紙の書類）は、紙の上で字を直す・別のファイルから起こし直す */
export const OPS_CATALOG_TEMPLATE_EDIT_FILE: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  templateForm: TEMPLATES.slice(0, 1).map(formOfTemplate)[0] ?? null,
};
/** 開いた所から「止める」を押した：請求書はスキル「請求書を作る」が使っているので、止められない訳が出る */
export const OPS_CATALOG_TEMPLATE_STOP_USED: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  templateStopAsk: "t1",
};
/** 開いた所から「止める」を押した：会社モデルのたたき台は、どのスキルも使っていないので、止める確かめが出る */
export const OPS_CATALOG_TEMPLATE_STOP: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t3",
  templateStopAsk: "t3",
};
/** 開いた所から「版を出す」を押した：請求書の v3 → v4 を配る確かめ */
export const OPS_CATALOG_TEMPLATE_RELEASE: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  releaseTemplate: "t1",
};
