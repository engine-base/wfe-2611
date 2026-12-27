// 運営：配るもの の「テンプレ」の仮の値（K-2011）。見本の 3 つは、実物のファイルを本当に作って置いてある（決める人 2026-12-27「テンプレを作っておかないと、テストの状態でも」）：
//   請求書＝PDF（A4・1 枚）／アプローチ文＝メールの文のファイル（.txt：頭に「件名：」・その下が文面）／会社モデルのたたき台＝会社モデルの定義（.json）。
//   実物は同じフォルダの files/・画面が読む値は template-files.ts（実物の中身の写し）。画面に出す中身は、仮の字を並べず、そのファイルから読む（template-file.ts の bodyOfText）。
//   〔 〕の中は、スキルが実行の時にチケットや台帳の値を入れる所。会社モデルの中身は、下絵 company-model の見本（受託開発（一人社長）：目標 2 階層・台帳 3・スキル 8）と同じ数。
//   どのスキルが使うかは、ここには書かない（スキルの見本 given.ts の templates が決める：請求書＝「請求書を作る」・アプローチ文＝「メールを送る」）。
//   「受託開発（一人社長）の会社モデル」は、どのスキルにも付かない（会社モデルを作る時に自分のAIが読むたたき台）
import type { PlanKey } from "./abilities";
import type { CatalogTemplate, TemplateFormat, TemplateVersion } from "./template";
import { bodyOfText, type TemplateFile } from "./template-file";
import { APPROACH_V1_TXT, APPROACH_V2_TXT, INVOICE_V2_PDF, INVOICE_V3_PDF } from "./template-files";
import { MODEL_DEV_V3_JSON, MODEL_DEV_V4_JSON } from "./template-files";

const EVERY: readonly PlanKey[] = ["free", "team", "business"];
const PAID: readonly PlanKey[] = ["team", "business"];

/** 版 1 つ：実物のファイルと、そこから読んだ見え方（PDF は、ファイルそのものをブラウザの PDF の見え方で出す） */
function version(format: TemplateFormat, v: string, at: string, note: string, file: TemplateFile): TemplateVersion {
  return { v, at, note, file, body: file.text === undefined ? { kind: "pdf" } : bodyOfText(format, file.text) };
}

export const TEMPLATES: readonly CatalogTemplate[] = [
  {
    id: "t1",
    name: "請求書（税込・内訳あり）",
    format: "pdf",
    plans: EVERY,
    using: 38,
    versions: [
      version("pdf", "v3", "12/10", "振込先の升を足し、内訳を 3 行に分けた", INVOICE_V3_PDF),
      version("pdf", "v2", "11/22", "金額を税込で出す形に直した", INVOICE_V2_PDF),
      version("pdf", "v1", "11/01", "最初の版", INVOICE_V2_PDF),
    ],
  },
  {
    id: "t2",
    name: "アプローチ文（3 段落・実績 1 つ）",
    format: "mail",
    plans: PAID,
    using: 22,
    versions: [
      version("mail", "v2", "12/02", "2 段落目に実績を 1 つ入れ、3 段落目を日時の候補にした", APPROACH_V2_TXT),
      version("mail", "v1", "11/05", "最初の版", APPROACH_V1_TXT),
    ],
  },
  {
    id: "t3",
    name: "受託開発（一人社長）の会社モデル",
    format: "model",
    plans: EVERY,
    using: 31,
    versions: [
      version("model", "v4", "12/08", "スキルを 8 つに・問い合わせの台帳を足した", MODEL_DEV_V4_JSON),
      version("model", "v3", "11/25", "台帳の段階を見直した", MODEL_DEV_V3_JSON),
      version("model", "v2", "11/12", "目標の階層を足した", MODEL_DEV_V3_JSON),
      version("model", "v1", "11/01", "最初の版", MODEL_DEV_V3_JSON),
    ],
  },
];
