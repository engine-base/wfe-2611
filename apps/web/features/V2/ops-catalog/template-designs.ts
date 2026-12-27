// 運営：配るもの の見本のテンプレの正本（K-2011・決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにする」）。
//   見本の 3 つ＝請求書（紙の書類）・アプローチ文（メールの文）・会社モデルのたたき台（会社モデルの定義）を、デザインの値で持つ（画像・PDF のファイルは持たない）。
//   〔 〕の中は差し込む欄：スキルが実行の時に、チケットや台帳の値を入れる所。
//   会社モデルの中身は、下絵 company-model の見本（受託開発（一人社長）：目標 2 階層・台帳 3・スキル 8）と同じ数。
//   PDF を上げた時に下絵が出す「自分のAI が起こした見本の形」も、ここの請求書（template-file.ts の designOfFile）
import { MODEL_BASICS } from "./template-design";
import type { DesignBlock, MailDesign, ModelDesign, PaperDesign } from "./template-design";

const ITEM_ROW = (n: number): readonly string[] => [`〔内訳 ${n}〕`, "〔数量〕", "〔単価〕", "〔金額〕"];

/** 請求書の頭：題・番号と日付・宛先・発行した側 */
const INVOICE_HEAD: readonly DesignBlock[] = [
  { kind: "title", text: "請求書" },
  {
    kind: "pairs",
    side: "right",
    items: [
      { k: "請求番号", v: "〔請求番号〕" },
      { k: "発行日", v: "〔発行日〕" },
      { k: "お支払期限", v: "〔支払期限〕" },
    ],
  },
  { kind: "text", lines: ["〔顧客の会社名〕 御中", "〔顧客の担当者名〕 様"] },
  {
    kind: "text",
    side: "right",
    lines: ["〔自分の会社の名前〕", "〔自分の会社の住所〕", "登録番号：〔インボイスの登録番号〕"],
  },
  { kind: "text", lines: ["下記のとおり、ご請求申し上げます。"] },
];

const TABLE_HEAD: readonly string[] = ["内訳", "数量", "単価", "金額"];
const NOTE_BOX: DesignBlock = { kind: "box", title: "備考", lines: ["〔備考〕"] };

/** 請求書 v3：内訳 3 行・税込の合計・振込先の枠 */
export const INVOICE_V3: PaperDesign = {
  kind: "paper",
  blocks: [
    ...INVOICE_HEAD,
    {
      kind: "pairs",
      items: [
        { k: "件名", v: "〔案件の題名〕" },
        { k: "ご請求金額（税込）", v: "〔合計（税込）〕 円" },
      ],
    },
    { kind: "table", head: TABLE_HEAD, rows: [ITEM_ROW(1), ITEM_ROW(2), ITEM_ROW(3)], nums: [1, 2, 3] },
    {
      kind: "pairs",
      side: "right",
      items: [
        { k: "小計", v: "〔小計〕 円" },
        { k: "消費税（10%）", v: "〔消費税〕 円" },
        { k: "合計（税込）", v: "〔合計（税込）〕 円" },
      ],
    },
    {
      kind: "box",
      title: "お振込先",
      lines: [
        "〔銀行名〕 〔支店名〕",
        "〔口座の種類〕 〔口座番号〕",
        "〔口座の名義〕",
        "振込手数料は、ご負担をお願いします。",
      ],
    },
    NOTE_BOX,
  ],
};

/** 請求書 v2：内訳 1 行・税込の合計（振込先の枠は無い） */
export const INVOICE_V2: PaperDesign = {
  kind: "paper",
  blocks: [
    ...INVOICE_HEAD,
    {
      kind: "pairs",
      items: [
        { k: "件名", v: "〔案件の題名〕" },
        { k: "ご請求金額（税込）", v: "〔合計（税込）〕 円" },
      ],
    },
    { kind: "table", head: TABLE_HEAD, rows: [ITEM_ROW(1)], nums: [1, 2, 3] },
    {
      kind: "pairs",
      side: "right",
      items: [
        { k: "小計", v: "〔小計〕 円" },
        { k: "消費税（10%）", v: "〔消費税〕 円" },
        { k: "合計（税込）", v: "〔合計（税込）〕 円" },
      ],
    },
    NOTE_BOX,
  ],
};

/** 請求書 v1：最初の版（金額は税抜きの合計だけ） */
export const INVOICE_V1: PaperDesign = {
  kind: "paper",
  blocks: [
    ...INVOICE_HEAD,
    {
      kind: "pairs",
      items: [
        { k: "件名", v: "〔案件の題名〕" },
        { k: "ご請求金額", v: "〔合計〕 円" },
      ],
    },
    { kind: "table", head: TABLE_HEAD, rows: [ITEM_ROW(1)], nums: [1, 2, 3] },
    { kind: "pairs", side: "right", items: [{ k: "合計", v: "〔合計〕 円" }] },
    NOTE_BOX,
  ],
};

/** アプローチ文 v2：3 段落・実績 1 つ */
export const APPROACH_V2: MailDesign = {
  kind: "mail",
  subject: "〔相手の会社名〕様 〔案件の題名〕のご提案",
  paragraphs: [
    "〔相手の担当者名〕様\nはじめてご連絡します。〔自分の会社の名前〕の〔自分の名前〕です。〔案件を知ったきっかけ〕を拝見し、ご連絡しました。",
    "〔案件の中身に合わせた提案を 2〜3 行〕。近い実績として、〔台帳の実績から 1 つ：何を・どのくらいの期間で・どうなったか〕があります。",
    "よろしければ、30 分ほどお話しする時間をいただけますか。〔候補の日時を 3 つ〕のいずれかでいかがでしょうか。",
  ],
};

/** アプローチ文 v1：最初の版 */
export const APPROACH_V1: MailDesign = {
  kind: "mail",
  subject: "〔案件の題名〕のご提案",
  paragraphs: [
    "〔相手の担当者名〕様\n〔自分の会社の名前〕の〔自分の名前〕です。",
    "〔案件の中身に合わせた提案を 2〜3 行〕。",
    "ご検討のほど、よろしくお願いします。",
  ],
};

const MODEL_HEAD = {
  title: MODEL_BASICS,
  items: [
    { k: "名前", v: "受託開発（一人社長）" },
    { k: "何に使うか", v: "会社モデルを作る時に、自分のAIが読むたたき台" },
  ],
};

/** 会社モデルのたたき台 v4：目標 2 階層・台帳 3・スキル 8・組織 */
export const MODEL_DEV_V4: ModelDesign = {
  kind: "model",
  sections: [
    MODEL_HEAD,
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
        { k: "案件", v: "引合・提案・受注・制作・納品・請求・入金" },
        { k: "請求", v: "下書き・送った・入金待ち・入金済み" },
        { k: "問い合わせ", v: "届いた・一次返信・対応中・済み" },
      ],
    },
    {
      title: "スキル（8 つ）",
      items: [
        { k: "外に出ない", v: "チケットを作る・チケットを直す・台帳に入れる・見積の下書きを作る" },
        { k: "外に出る（承認が要る）", v: "メールを送る・請求書を作る・問い合わせに一次返信する・X に投稿する" },
      ],
    },
    { title: "組織", items: [{ k: "層", v: "会社 → あなた → 自分のAI の 3 段（層は足せる）" }] },
  ],
};

/** 会社モデルのたたき台 v3：目標 1 階層・台帳 2・スキル 6 */
export const MODEL_DEV_V3: ModelDesign = {
  kind: "model",
  sections: [
    MODEL_HEAD,
    { title: "目標（1 階層）", items: [{ k: "会社の目標", v: "今期の売上" }] },
    {
      title: "台帳の形（2 台帳）",
      items: [
        { k: "案件", v: "引合・提案・受注・納品・入金" },
        { k: "請求", v: "下書き・送った・入金待ち・入金済み" },
      ],
    },
    {
      title: "スキル（6 つ）",
      items: [
        { k: "外に出ない", v: "チケットを作る・チケットを直す・台帳に入れる" },
        { k: "外に出る（承認が要る）", v: "メールを送る・請求書を作る・X に投稿する" },
      ],
    },
  ],
};
