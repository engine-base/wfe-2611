// 運営：配るもの の「テンプレ」の仮の値（K-2011）。見本の 3 つは、正本をデザインの値で持つ（決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにする」）：
//   請求書＝紙の書類（A4 縦）／アプローチ文＝メールの文（件名と文面）／会社モデルのたたき台＝会社モデルの定義（区切りごとの升）。
//   デザインは template-designs.ts。画面は、その値をそのまま字と線で出す（画像・PDF のファイルは持たない）。形式は、取り出す時に選ぶ（template-out.ts）。
//   見本は、どれもこの画面で作ったデザイン（元にしたファイルは無い）。
//   どのスキルが使うかは、ここには書かない（スキルの見本 given.ts の templates が決める：請求書＝「請求書を作る」・アプローチ文＝「メールを送る」）。
//   「受託開発（一人社長）の会社モデル」は、どのスキルにも付かない（会社モデルを作る時に自分のAIが読むたたき台）
import type { PlanKey } from "./abilities";
import type { CatalogTemplate, TemplateVersion } from "./template";
import type { TemplateDesign } from "./template-design";
import { APPROACH_V1, APPROACH_V2, INVOICE_V1, INVOICE_V2, INVOICE_V3 } from "./template-designs";
import { MODEL_DEV_V3, MODEL_DEV_V4 } from "./template-designs";

const EVERY: readonly PlanKey[] = ["free", "team", "business"];
const PAID: readonly PlanKey[] = ["team", "business"];

/** 版 1 つ：取り出すファイルの名前の元と、デザイン */
const version = (v: string, at: string, note: string, base: string, design: TemplateDesign): TemplateVersion => ({
  v,
  at,
  note,
  base,
  design,
});

export const TEMPLATES: readonly CatalogTemplate[] = [
  {
    id: "t1",
    name: "請求書（税込・内訳あり）",
    kind: "paper",
    plans: EVERY,
    using: 38,
    versions: [
      version("v3", "12/10", "振込先の枠を足し、内訳を 3 行に分けた", "invoice-v3", INVOICE_V3),
      version("v2", "11/22", "金額を税込で出す形に直した", "invoice-v2", INVOICE_V2),
      version("v1", "11/01", "最初の版", "invoice-v1", INVOICE_V1),
    ],
  },
  {
    id: "t2",
    name: "アプローチ文（3 段落・実績 1 つ）",
    kind: "mail",
    plans: PAID,
    using: 22,
    versions: [
      version("v2", "12/02", "2 段落目に実績を 1 つ入れ、3 段落目を日時の候補にした", "approach-v2", APPROACH_V2),
      version("v1", "11/05", "最初の版", "approach-v1", APPROACH_V1),
    ],
  },
  {
    id: "t3",
    name: "受託開発（一人社長）の会社モデル",
    kind: "model",
    plans: EVERY,
    using: 31,
    versions: [
      version("v4", "12/08", "スキルを 8 つに・問い合わせの台帳を足した", "company-model-dev-v4", MODEL_DEV_V4),
      version("v3", "11/25", "台帳の段階を見直した", "company-model-dev-v3", MODEL_DEV_V3),
      version("v2", "11/12", "目標の階層を足した", "company-model-dev-v2", MODEL_DEV_V3),
      version("v1", "11/01", "最初の版", "company-model-dev-v1", MODEL_DEV_V3),
    ],
  },
];
