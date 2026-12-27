// ナレッジ（取り込む）の仮の値（K-2005）。会社は ENGINE BASE・見ている人は 高本 聖斗。ファイルと取引先の名前は作り物。
//   つじつま：読んだ結果は 3 件（どれも確認待ち＝「自分」の棚の下書き 3 枚）・取り込み済みは 2 件（「自分」の棚のページ 2 枚）。
//   小窓で選べる見本のファイルは 3 つ：読める音声・読めない画像・顧客リスト（形式が合わない＝台帳の「リストを取り込む」へ）
import type {
  Block,
  BulletListNode,
  Doc,
  HeadingNode,
  ListItemNode,
  OrderedListNode,
  ParagraphNode,
} from "@kaname/contracts";
import type { KiDone, KiPage, KiRow } from "./views";

export const KI_AI = "高本のAI";
const MINE = "自分";

const p = (text: string): ParagraphNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const h2 = (text: string): HeadingNode => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const li = (text: string): ListItemNode => ({ type: "listItem", content: [p(text)] });
const ul = (...items: string[]): BulletListNode => ({ type: "bulletList", content: items.map(li) });
const ol = (...items: string[]): OrderedListNode => ({ type: "orderedList", content: items.map(li) });
const doc = (...content: Block[]): Doc => ({ type: "doc", content });
const draftFoot = (at: string): string => `下書き ・ ${KI_AI}が ${at} に作った案`;
const doneFoot = (at: string): string => `最後に直した：高本 聖斗 ${at} ・ 版 1 ・ AI がこの 30 日に開いた：0 回`;

/** ページの案・取り込んだページの中身（行の id が鍵） */
export const KI_PAGES: Readonly<Record<string, KiPage>> = {
  invoice: {
    id: "invoice",
    file: "請求書_11月分.pdf",
    title: "請求書の書き方（税込・内訳）",
    desc: "請求書に入れる項目と、内訳・税込の書き方、支払いの期日の決まり。",
    foot: draftFoot("12/27 10:12"),
    doc: doc(
      h2("入れる項目"),
      ul("宛先（会社名・部署・担当）", "件名と請求の月", "内訳（品名・数・単価・小計）", "消費税と税込の合計"),
      h2("決まり"),
      ul("金額は税込で書き、内訳に税抜と消費税を分けて出す", "支払いの期日は、請求の日から 30 日"),
    ),
  },
  screenshot: {
    id: "screenshot",
    file: "案件サイト_絞り込み.png",
    title: "案件サイトの絞り込みの手順",
    desc: "案件サイトで、見る案件を絞り込むときの 6 つの手順。",
    foot: draftFoot("12/27 10:12"),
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
    id: "proposal",
    file: "提案書_受託開発.docx",
    title: "受託開発の提案書の組み立て",
    desc: "受託開発の提案書の章の並びと、見積もり・納期の書き方。",
    foot: draftFoot("12/27 10:13"),
    doc: doc(
      h2("章の並び"),
      ol("課題の整理", "作るもの", "進め方", "体制と納期", "費用"),
      h2("決まり"),
      ul("見積もりの明細は別紙にする", "納期は「体制と納期」の章に、月ごとの山で書く"),
    ),
  },
  meeting: {
    id: "meeting",
    file: "打ち合わせ_録音_1215.m4a",
    title: "みなと食品との打ち合わせで決まったこと",
    desc: "12/15 の打ち合わせで決まった、画像編集サービスの範囲と次にやること。",
    foot: draftFoot("今日"),
    doc: doc(
      h2("決まったこと"),
      ul("最初に作るのは、背景を消す・文字を入れる の 2 つ", "納期は 3 月の末", "やりとりの窓口は 商品部の港様"),
      h2("次にやること"),
      ul("見積もりを 12/22 までに送る", "見本の画像を 20 枚もらう"),
    ),
  },
  approach: {
    id: "approach",
    file: "過去のアプローチ文 12 通",
    title: "アプローチ文は 3 段落で書く",
    desc: "初めての相手に送るアプローチ文の、3 段落の組み立て。",
    foot: doneFoot("12/18"),
    doc: doc(
      h2("3 段落"),
      ol("相手の募集のどこを読んだか", "近い仕事の実績を 1 つ", "次の一歩（30 分の打ち合わせの候補日）"),
    ),
  },
  mail: {
    id: "mail",
    file: "過去のメール 38 通",
    title: "メールは短く書く",
    desc: "取引先へのメールの長さと、書き出し・結びの型。",
    foot: doneFoot("12/18"),
    doc: doc(h2("型"), ul("用件は最初の 1 行に書く", "本文は 5 行まで", "結びは「よろしくお願いいたします。」だけ")),
  },
};

const row = (id: string, excerpt: string): KiRow => {
  const page = KI_PAGES[id];
  return { id, file: page?.file ?? "", status: "waiting", title: page?.title ?? "", place: MINE, excerpt };
};

const ROWS: readonly KiRow[] = [
  row("invoice", "税込・内訳あり・支払いの期日は 30 日"),
  row("screenshot", "画面の操作 6 手順"),
  row("proposal", "5 章立て・見積もりの明細は別紙"),
];

const DONE: readonly KiDone[] = [
  {
    id: "approach",
    when: "12/18",
    what: "過去のアプローチ文 12 通",
    title: "アプローチ文は 3 段落で書く",
    place: MINE,
  },
  { id: "mail", when: "12/18", what: "過去のメール 38 通", title: "メールは短く書く", place: MINE },
];

/** 小窓の「ファイルを選ぶ」で選べる見本のファイル（押すたびに上から 1 つ）と、読んだ後の行 */
const PICKS: readonly KiRow[] = [
  row("meeting", "決まったこと 3 つ・次にやること 2 つ"),
  {
    id: "memo",
    file: "スキャン_手書きメモ.jpg",
    status: "failed",
    excerpt: "字が読み取れませんでした。はっきり写った画像か、文字のファイルで入れ直してください。",
  },
  {
    id: "customers",
    file: "顧客リスト_2026.xlsx",
    status: "mismatch",
    excerpt: "顧客リストはナレッジのページにしません。台帳の「リストを取り込む」から、台帳の下書きにします。",
  },
];

/** 入れ物（flow.tsx）の最初の値 */
export interface KiInit {
  rows: readonly KiRow[];
  done: readonly KiDone[];
  /** 小窓で選べる見本のファイル（読んだ後の行） */
  picks: readonly KiRow[];
  /** 最初から小窓で選んである数（渡すと小窓が開いた形） */
  dialog?: number;
  /** 最初から開いているページの id */
  open?: string;
  /** AI が止まっている時の知らせ */
  stopped?: string;
}

export const KI: KiInit = { rows: ROWS, done: DONE, picks: PICKS };
export const KI_EMPTY: KiInit = { rows: [], done: [], picks: PICKS };
export const KI_DIALOG: KiInit = { ...KI, dialog: 1 };
/** 入れた 1 件を自分のAI が読んでいる */
export const KI_READING: KiInit = {
  ...KI,
  picks: PICKS.slice(1),
  rows: [
    { id: "meeting", file: "打ち合わせ_録音_1215.m4a", status: "reading", excerpt: `${KI_AI}が読んでいます` },
    ...ROWS,
  ],
};
/** 案を開いて確かめている */
export const KI_CHECK: KiInit = { ...KI, open: "invoice" };
/** 入れた後（下書きの印が取れ、取り込み済みに並ぶ） */
export const KI_PUT: KiInit = {
  ...KI,
  rows: ROWS.slice(1),
  done: [
    { id: "invoice", when: "今日", what: "請求書_11月分.pdf", title: "請求書の書き方（税込・内訳）", place: MINE },
    ...DONE,
  ],
  open: "invoice",
};
/** 読めなかった・形式が合わない */
export const KI_FAILED: KiInit = { ...KI, picks: [], rows: [...PICKS.slice(1), ...ROWS] };
export const KI_STOPPED: KiInit = {
  ...KI,
  picks: PICKS.slice(1),
  rows: [
    {
      id: "meeting",
      file: "打ち合わせ_録音_1215.m4a",
      status: "queued",
      excerpt: "AI が動き出したら読んで案を出します",
    },
    ...ROWS,
  ],
  stopped:
    "ファイルを入れること・読み終わった案を確かめてナレッジに入れることは、いつもどおりできます。新しく入れたものを読むのは、AI が動き出してからです。",
};
