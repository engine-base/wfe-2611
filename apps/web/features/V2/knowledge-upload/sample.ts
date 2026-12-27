// ナレッジ（作成でアップロード）の仮の値（K-2005）。会社は ENGINE BASE・見ている人は 高本 聖斗。ファイルと取引先の名前は作り物。
//   つじつま：木は本体のナレッジの見本（features/F9/knowledge/samples の treeFor("taka")）。「自分」の棚に、前にアップロードした下書きが 3 枚
//   （どれも 高本のAI が読んだ案が入っている）。小窓で選べる見本のファイルは 3 つ：読める音声・読めない画像・顧客リスト（形式が合わない）
import type {
  Block,
  BulletListNode,
  Doc,
  HeadingNode,
  ListItemNode,
  OrderedListNode,
  ParagraphNode,
} from "@kaname/contracts";
import { EXPENSE, EXPENSE_DOC, INVOICE, INVOICE_DOC, PLACE, QUOTE, QUOTE_DOC } from "@/features/F9/knowledge/samples";
import type { PageAct, PagePlace } from "@/features/F9/knowledge/types";
import type { KuPage, KuPick } from "./views";

export const KU_AI = "高本のAI";
/** 「入れる場所」の棚の直下の値（本体の小窓と同じ） */
export const KU_ROOT = "root";
/** 書き終えた後の足元の 1 行 */
export const KU_DONE_FOOT = "最後に直した：高本 聖斗 今日 ・ 版 1 ・ AI がこの 30 日に開いた：0 回";

const p = (text: string): ParagraphNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const h2 = (text: string): HeadingNode => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const li = (text: string): ListItemNode => ({ type: "listItem", content: [p(text)] });
const ul = (...items: string[]): BulletListNode => ({ type: "bulletList", content: items.map(li) });
const ol = (...items: string[]): OrderedListNode => ({ type: "orderedList", content: items.map(li) });
const doc = (...content: Block[]): Doc => ({ type: "doc", content });
/** まだ何も書いていない本文 */
export const KU_BLANK_DOC: Doc = doc({ type: "paragraph" });

/** 木の中の、本体の見本のページ（押すと読む形で開く。ほかのページは、この下絵が中身を持たない） */
export interface KuBasePage {
  place: PagePlace;
  title: string;
  desc: string;
  foot: string;
  doc: Doc;
  acts: readonly PageAct[];
  must: boolean;
}
export const KU_BASE: Readonly<Record<string, KuBasePage>> = {
  "p-invoice": { ...INVOICE, place: PLACE.invoice, doc: INVOICE_DOC, acts: ["must-on", "edit"], must: true },
  "p-expense": { ...EXPENSE, place: PLACE.expense, doc: EXPENSE_DOC, acts: ["must-off", "edit"], must: false },
  "p-quote": { ...QUOTE, place: PLACE.quote, doc: QUOTE_DOC, acts: ["must-off", "edit"], must: false },
};
/** 最初に開いているページ（いつものナレッジ） */
export const KU_FIRST = "p-invoice";

/** 高本のAI が読んだ案（ファイルごと） */
const READ = {
  invoice: {
    file: "請求書_11月分.pdf",
    title: "請求書の書き方（税込・内訳）",
    desc: "請求書に入れる項目と、内訳・税込の書き方、支払いの期日の決まり。",
    doc: doc(
      h2("入れる項目"),
      ul("宛先（会社名・部署・担当）", "件名と請求の月", "内訳（品名・数・単価・小計）", "消費税と税込の合計"),
      h2("決まり"),
      ul("金額は税込で書き、内訳に税抜と消費税を分けて出す", "支払いの期日は、請求の日から 30 日"),
    ),
  },
  screenshot: {
    file: "案件サイト_絞り込み.png",
    title: "案件サイトの絞り込みの手順",
    desc: "案件サイトで、見る案件を絞り込むときの 6 つの手順。",
    doc: doc(
      h2("手順"),
      ol(
        "案件の一覧を開く",
        "「絞り込み」を押す",
        "金額を「100 万円以上」にする",
        "種類を「Web・アプリ」にする",
        "「新着順」に並べる",
        "「この条件を保存」を押す",
      ),
    ),
  },
  proposal: {
    file: "提案書_受託開発.docx",
    title: "受託開発の提案書の組み立て",
    desc: "受託開発の提案書の章の並びと、見積もり・納期の書き方。",
    doc: doc(
      h2("章の並び"),
      ol("課題の整理", "作るもの", "進め方", "体制と納期", "費用"),
      h2("決まり"),
      ul("見積もりの明細は別紙にする", "納期は「体制と納期」の章に、月ごとの山で書く"),
    ),
  },
  meeting: {
    file: "打ち合わせ_録音_1215.m4a",
    title: "みなと食品との打ち合わせで決まったこと",
    desc: "12/15 の打ち合わせで決まった、画像編集サービスの範囲と次にやること。",
    doc: doc(
      h2("決まったこと"),
      ul("最初に作るのは、背景を消す・文字を入れる の 2 つ", "納期は 3 月の末", "やりとりの窓口は 商品部の港様"),
      h2("次にやること"),
      ul("見積もりを 12/22 までに送る", "見本の画像を 20 枚もらう"),
    ),
  },
} as const;

/** 拡張子を外したファイルの名前（読む前の下書きの題名） */
const stem = (file: string): string => file.replace(/\.[^.]+$/, "");
const ready = (id: keyof typeof READ): KuPage => ({
  id: `u-${id}`,
  shelf: "me",
  folder: KU_ROOT,
  draft: true,
  status: "ready",
  ...READ[id],
});
/** アップロードした直後の下書き（まだ読めていない：題名はファイルの名前・本文は空） */
const fresh = (id: string, file: string, status: KuPage["status"]): KuPage => ({
  id,
  file,
  shelf: "me",
  folder: KU_ROOT,
  draft: true,
  status,
  title: stem(file),
  desc: "",
  doc: KU_BLANK_DOC,
});

const DRAFTS: readonly KuPage[] = [ready("invoice"), ready("screenshot"), ready("proposal")];
const MEMO = "スキャン_手書きメモ.jpg";
const CUSTOMERS = "顧客リスト_2026.xlsx";

/** 小窓の「ファイルを選ぶ」で選べる見本のファイル（押すたびに上から 1 つ）と、高本のAI が読んだ後の形 */
const PICKS: readonly KuPick[] = [
  { id: "u-meeting", file: READ.meeting.file, result: { status: "ready", ...READ.meeting } },
  { id: "u-memo", file: MEMO, result: { status: "failed" } },
  { id: "u-customers", file: CUSTOMERS, result: { status: "mismatch" } },
];

/** 入れ物（flow.tsx）の最初の値 */
export interface KuInit {
  pages: readonly KuPage[];
  /** 小窓で選べる見本のファイル */
  picks: readonly KuPick[];
  /** 最初から開いているページの id（渡さなければ KU_FIRST） */
  open?: string;
  /** 最初から「ページかフォルダを足す」の小窓が開いている */
  add?: boolean;
  /** 最初からアップロードの小窓で選んである数（渡すと小窓が開いた形） */
  upload?: number;
  /** AI が止まっている（アップロードはできるが、読むのは動き出してから） */
  stopped?: boolean;
}

export const KU: KuInit = { pages: DRAFTS, picks: PICKS };
export const KU_ADD: KuInit = { ...KU, add: true };
export const KU_DIALOG: KuInit = { ...KU, upload: 1 };
/** アップロードした 1 件を 高本のAI が読んでいる */
export const KU_READING: KuInit = {
  pages: [fresh("u-meeting", READ.meeting.file, "reading"), ...DRAFTS],
  picks: PICKS.slice(1),
  open: "u-meeting",
};
/** 読んだ案の入った下書きを開いて確かめている */
export const KU_CHECK: KuInit = { ...KU, open: "u-invoice" };
/** 書き終えた後（木の下書きの印が取れ、読む形になる） */
export const KU_PUT: KuInit = {
  ...KU,
  pages: DRAFTS.map((d) => (d.id === "u-invoice" ? { ...d, draft: false } : d)),
  open: "u-invoice",
};
/** 読めなかった（下書きは残る・上に 1 行） */
export const KU_FAILED: KuInit = {
  pages: [fresh("u-memo", MEMO, "failed"), ...DRAFTS],
  picks: [],
  open: "u-memo",
};
/** 形式が合わない（顧客リストは台帳へ・上に 1 行） */
export const KU_MISMATCH: KuInit = {
  pages: [fresh("u-customers", CUSTOMERS, "mismatch"), ...DRAFTS],
  picks: [],
  open: "u-customers",
};
/** AI が止まっている（アップロードした 1 件は、読むのを待っている） */
export const KU_STOPPED: KuInit = {
  pages: [fresh("u-meeting", READ.meeting.file, "queued"), ...DRAFTS],
  picks: PICKS.slice(1),
  open: "u-meeting",
  stopped: true,
};
