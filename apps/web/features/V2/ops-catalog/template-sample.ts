// 運営：配るもの の「テンプレ」の仮の値（K-2011）。見て分かる中身の見本つき：請求書の形・メールの文面・会社モデルの定義。
//   〔 〕の中は、スキルが実行の時にチケットや台帳の値を入れる所。会社モデルの中身は、下絵 company-model の見本（受託開発（一人社長）：目標 2 階層・台帳 3・スキル 8）と同じ数
//   どのスキルが使うかは、ここには書かない（スキルの見本 given.ts の templates が決める：請求書＝「請求書を作る」・アプローチ文＝「メールを送る」）。
//   「受託開発（一人社長）の会社モデル」は、どのスキルにも付かない（会社モデルを作る時に自分のAIが読むたたき台）
import type { PlanKey } from "./abilities";
import type { CatalogTemplate, TemplateBody, TemplateKV } from "./template";

const EVERY: readonly PlanKey[] = ["free", "team", "business"];
const PAID: readonly PlanKey[] = ["team", "business"];

const INVOICE_FACTS: readonly TemplateKV[] = [
  { k: "宛先", v: "〔顧客の会社名〕 御中" },
  { k: "請求日", v: "〔発行する日〕" },
  { k: "支払期限", v: "〔請求日の翌月の末日〕" },
  { k: "発行する会社", v: "〔自分の会社の名前・住所・登録番号〕" },
  { k: "振込先", v: "〔会社の設定の振込先〕" },
];
const INVOICE_NOW: TemplateBody = {
  kind: "invoice",
  title: "請求書",
  facts: INVOICE_FACTS,
  lines: [
    { name: "〔チケットの題名〕 設計・実装", qty: 1, price: 800000 },
    { name: "〔チケットの題名〕 試験・納品", qty: 1, price: 200000 },
    { name: "保守（〔対象の月〕分）", qty: 1, price: 30000 },
  ],
  note: "内訳の行は、チケットと台帳の値だけから作ります。金額は税込で出し、消費税（10%）の額を合計の上に分けて書きます。",
};
const INVOICE_OLD: TemplateBody = {
  kind: "invoice",
  title: "請求書",
  facts: INVOICE_FACTS.filter((f) => f.k !== "振込先"),
  lines: [{ name: "〔チケットの題名〕 一式", qty: 1, price: 1000000 }],
  note: "金額は税込で出します。",
};

const MAIL_NOW: TemplateBody = {
  kind: "mail",
  subject: "〔相手の会社名〕様 〔案件の題名〕のご提案",
  paragraphs: [
    "〔相手の担当者名〕様\nはじめてご連絡します。〔自分の会社の名前〕の〔自分の名前〕です。〔案件を知ったきっかけ〕を拝見し、ご連絡しました。",
    "〔案件の中身に合わせた提案を 2〜3 行〕。近い実績として、〔台帳の実績から 1 つ：何を・どのくらいの期間で・どうなったか〕があります。",
    "よろしければ、30 分ほどお話しする時間をいただけますか。〔候補の日時を 3 つ〕のいずれかでいかがでしょうか。",
  ],
};
const MAIL_OLD: TemplateBody = {
  kind: "mail",
  subject: "〔案件の題名〕のご提案",
  paragraphs: [
    "〔相手の担当者名〕様\n〔自分の会社の名前〕の〔自分の名前〕です。",
    "〔案件の中身に合わせた提案を 2〜3 行〕。",
    "ご検討のほど、よろしくお願いします。",
  ],
};

const MODEL_NOW: TemplateBody = {
  kind: "model",
  sections: [
    {
      title: "目標（2 階層）",
      items: [
        { k: "会社の目標", v: "今期の売上・受注の件数" },
        { k: "自分の目標", v: "引合 → 提案 → 受注 の件数と単価" },
      ],
    },
    {
      title: "台帳の形（3 台帳）",
      items: [
        { k: "案件", v: "7 段階（引合・提案・受注・制作・納品・請求・入金）" },
        { k: "請求", v: "4 段階" },
        { k: "問い合わせ", v: "4 段階" },
      ],
    },
    {
      title: "スキル（8 つ）",
      items: [
        { k: "外に出ない", v: "チケットを作る・チケットを直す・台帳に入れる・見積を作る" },
        { k: "外に出る（承認が要る）", v: "メールを送る・請求書を作る・問い合わせに一次返信する・X に投稿する" },
      ],
    },
    {
      title: "組織",
      items: [{ k: "層", v: "会社 → あなた → 自分のAI の 3 段（層は足せる）" }],
    },
  ],
};
const MODEL_OLD: TemplateBody = {
  kind: "model",
  sections: [
    { title: "目標（1 階層）", items: [{ k: "会社の目標", v: "今期の売上" }] },
    {
      title: "台帳の形（2 台帳）",
      items: [
        { k: "案件", v: "5 段階（引合・提案・受注・納品・入金）" },
        { k: "請求", v: "4 段階" },
      ],
    },
    { title: "スキル（6 つ）", items: [{ k: "外に出ない", v: "チケットを作る・チケットを直す・台帳に入れる" }] },
  ],
};

export const TEMPLATES: readonly CatalogTemplate[] = [
  {
    id: "t1",
    name: "請求書（税込・内訳あり）",
    format: "pdf",
    plans: EVERY,
    using: 38,
    versions: [
      { v: "v3", at: "12/10", note: "振込先の升を足し、内訳を 3 行に分けた", body: INVOICE_NOW },
      { v: "v2", at: "11/22", note: "金額を税込で出す形に直した", body: INVOICE_OLD },
      { v: "v1", at: "11/01", note: "最初の版", body: INVOICE_OLD },
    ],
  },
  {
    id: "t2",
    name: "アプローチ文（3 段落・実績 1 つ）",
    format: "mail",
    plans: PAID,
    using: 22,
    versions: [
      { v: "v2", at: "12/02", note: "2 段落目に実績を 1 つ入れ、3 段落目を日時の候補にした", body: MAIL_NOW },
      { v: "v1", at: "11/05", note: "最初の版", body: MAIL_OLD },
    ],
  },
  {
    id: "t3",
    name: "受託開発（一人社長）の会社モデル",
    format: "model",
    plans: EVERY,
    using: 31,
    versions: [
      { v: "v4", at: "12/08", note: "スキルを 8 つに・問い合わせの台帳を足した", body: MODEL_NOW },
      { v: "v3", at: "11/25", note: "台帳の段階を見直した", body: MODEL_OLD },
      { v: "v2", at: "11/12", note: "目標の階層を足した", body: MODEL_OLD },
      { v: "v1", at: "11/01", note: "最初の版", body: MODEL_OLD },
    ],
  },
];
