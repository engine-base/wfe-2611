// 台帳 /records の仮の値（K-2004）。会社は ENGINE BASE・見ている人は 高本 聖斗（R2）。取引先の名前は作り物。
//   つじつま：案件 6 件・金額の合計 9,476,000 円（金額が未定の 1 件を除く）・止まっている 2 件・高本の担当 4 件・佐藤の担当 2 件。
//   台帳はグループ（部署）ごとに持つ：営業＝案件（リード〜失注）・受託開発＝制作の進み（要件〜納品）・経理＝請求（請求前〜入金）・会社の全部＝問い合わせ。
//     前の 1 本（引合・提案・受注・制作中・納品・請求・入金）を、グループごとの 3 つの台帳に割り直した。受注した 3 件が受託開発の台帳に並ぶ。
import type { LedgerGroup, LedgerSet } from "./ledgers";
import type { ListImportDraft } from "./list-import";
import type { RecordsRow, RecordsStage, RecordsViewProps } from "./views";

const TAKAMOTO = { id: "taka", name: "高本 聖斗" };
const SATO = { id: "sato", name: "佐藤 花子" };

/** グループ（左のメニューの グループ と同じ名前・同じ色の鍵） */
export const GROUP_SALES: LedgerGroup = { id: "eg", name: "営業", color: "teal" };
export const GROUP_DEV: LedgerGroup = { id: "jd", name: "受託開発", color: "plum" };
export const GROUP_ACCT: LedgerGroup = { id: "kr", name: "経理", color: "amber" };

/** 営業の台帳「案件」の段階（台帳の形で決めた並びと色。台帳の形の画面 ledger-def/sample.ts も同じ物を読む） */
export const DEAL_STAGES: readonly RecordsStage[] = [
  { name: "リード", color: "gray" },
  { name: "商談", color: "indigo" },
  { name: "提案", color: "violet" },
  { name: "受注", color: "green", done: true },
  { name: "失注", color: "red", done: true },
];
/** 受託開発の台帳「制作の進み」の段階 */
export const BUILD_STAGES: readonly RecordsStage[] = [
  { name: "要件", color: "gray" },
  { name: "設計", color: "blue" },
  { name: "制作中", color: "violet" },
  { name: "検収", color: "orange" },
  { name: "納品", color: "green", done: true },
];
/** 経理の台帳「請求」の段階 */
export const INVOICE_STAGES: readonly RecordsStage[] = [
  { name: "請求前", color: "gray" },
  { name: "請求済み", color: "orange" },
  { name: "入金", color: "green", done: true },
];
/** 会社の全部で使う台帳「問い合わせ」の段階 */
export const INQUIRY_STAGES: readonly RecordsStage[] = [
  { name: "受付", color: "gray" },
  { name: "対応中", color: "blue" },
  { name: "完了", color: "green", done: true },
];

/** この会社の台帳（グループごとの組）。台帳の画面の選ぶ箱と、台帳の形の画面が同じ物を読む */
export const LEDGER_SETS: readonly LedgerSet[] = [
  { group: GROUP_SALES, ledgers: [{ id: "deals", name: "案件", count: 6, stages: DEAL_STAGES }] },
  { group: GROUP_DEV, ledgers: [{ id: "builds", name: "制作の進み", count: 3, stages: BUILD_STAGES }] },
  { group: GROUP_ACCT, ledgers: [{ id: "invoices", name: "請求", count: 3, stages: INVOICE_STAGES }] },
  { ledgers: [{ id: "inquiries", name: "問い合わせ", count: 4, stages: INQUIRY_STAGES }] },
];

const DEALS: readonly RecordsRow[] = [
  {
    id: "deal-minato",
    title: "みなと食品 画像編集サービス",
    sub: "株式会社みなと食品",
    stage: "提案",
    owner: TAKAMOTO,
    amount: "3,300,000",
    stuckDays: 7,
    mine: true,
    cells: { amount: "3,300,000" },
  },
  {
    id: "deal-aoba",
    title: "あおば商店 オンライン抽選",
    sub: "あおば商店",
    stage: "受注",
    owner: TAKAMOTO,
    amount: "1,826,000",
    mine: true,
    cells: { amount: "1,826,000" },
  },
  {
    id: "deal-kitayama",
    title: "北山大学 画像解析",
    sub: "北山大学",
    stage: "受注",
    owner: TAKAMOTO,
    amount: "2,670,000",
    mine: true,
    cells: { amount: "2,670,000" },
  },
  {
    id: "deal-hikari",
    title: "ひかり亭 テーブル注文",
    sub: "ひかり亭",
    stage: "リード",
    owner: TAKAMOTO,
    mine: true,
    cells: {},
  },
  {
    id: "deal-sakura",
    title: "さくら工務店 コーポレートサイト",
    sub: "さくら工務店",
    stage: "受注",
    owner: SATO,
    amount: "480,000",
    cells: { amount: "480,000" },
  },
  {
    id: "deal-towa",
    title: "東和商事 業務システム",
    sub: "東和商事",
    stage: "提案",
    owner: SATO,
    amount: "1,200,000",
    stuckDays: 12,
    cells: { amount: "1,200,000" },
  },
];

/** R1・R2：営業の台帳「案件」（カンバンが最初） */
export const RECORDS: RecordsViewProps = {
  ledgerName: "案件",
  ledgerId: "deals",
  group: GROUP_SALES,
  ledgerSets: LEDGER_SETS,
  summary: "6 件・見込みの合計 9,476,000 円",
  stages: DEAL_STAGES,
  columns: [
    { key: "amount", label: "金額", num: true },
    { key: "owner", label: "担当" },
  ],
  rows: DEALS,
  layouts: ["board", "list"],
  filters: ["all", "stuck", "mine"],
  showStuck: true,
  canEdit: true,
  canSwitch: true,
  stuckAdvice: {
    ai: "高本のAI",
    text: "東和商事は佐藤さんの提案が 12 日止まっています。先方の担当者が変わったと問い合わせに出ていました。佐藤さんに、新しい担当者あての再提案を配りますか？",
  },
};

/** 別の台帳：経理の「請求」（形が違うだけで同じ画面） */
export const INVOICES: RecordsViewProps = {
  ledgerName: "請求",
  ledgerId: "invoices",
  group: GROUP_ACCT,
  ledgerSets: LEDGER_SETS,
  summary: "3 件・入金待ち 3,161,000 円",
  stages: INVOICE_STAGES,
  columns: [
    { key: "deal", label: "案件" },
    { key: "amount", label: "金額", num: true },
    { key: "due", label: "期日", num: true },
  ],
  rows: [
    {
      id: "inv-0027",
      title: "INV-0027",
      stage: "請求済み",
      cells: { deal: "あおば商店 オンライン抽選", amount: "1,826,000", due: "10/31" },
    },
    {
      id: "inv-0026",
      title: "INV-0026",
      stage: "請求済み",
      cells: { deal: "北山大学 画像解析（中間）", amount: "1,335,000", due: "9/30" },
    },
    {
      id: "inv-0025",
      title: "INV-0025",
      stage: "入金",
      cells: { deal: "さくら工務店 コーポレートサイト", amount: "480,000", due: "9/5" },
    },
  ],
  layouts: ["list"],
  filters: [],
  showStuck: false,
  canEdit: true,
  canSwitch: true,
  footNote: "台帳ごとに画面は作りません。グループの台帳ごとに形（項目・段階）が違うだけで、同じ画面です。",
};

/** 別のグループの台帳：受託開発の「制作の進み」（段階の名前が営業の案件と違う。受注した 3 件が並ぶ） */
export const BUILDS: RecordsViewProps = {
  ledgerName: "制作の進み",
  ledgerId: "builds",
  group: GROUP_DEV,
  ledgerSets: LEDGER_SETS,
  summary: "3 件・今月の納期 1 件",
  stages: BUILD_STAGES,
  columns: [
    { key: "due", label: "納期", num: true },
    { key: "owner", label: "担当" },
  ],
  rows: [
    {
      id: "build-aoba",
      title: "あおば商店 オンライン抽選",
      sub: "あおば商店",
      stage: "設計",
      owner: TAKAMOTO,
      line: "納期 11/28",
      mine: true,
      cells: { due: "11/28" },
    },
    {
      id: "build-kitayama",
      title: "北山大学 画像解析",
      sub: "北山大学",
      stage: "制作中",
      owner: TAKAMOTO,
      line: "納期 10/31",
      mine: true,
      cells: { due: "10/31" },
    },
    {
      id: "build-sakura",
      title: "さくら工務店 コーポレートサイト",
      sub: "さくら工務店",
      stage: "検収",
      owner: SATO,
      line: "納期 9/19",
      stuckDays: 8,
      cells: { due: "9/19" },
    },
  ],
  layouts: ["board", "list"],
  filters: ["all", "stuck", "mine"],
  showStuck: true,
  canEdit: true,
  canSwitch: true,
};

/** R3：自分の担当だけ（佐藤 花子が見た形） */
export const MEMBER: RecordsViewProps = {
  ...RECORDS,
  summary: "あなたの担当 2 件",
  columns: [{ key: "amount", label: "金額", num: true }],
  rows: DEALS.filter((r) => r.owner?.id === SATO.id),
  layouts: ["list"],
  filters: [],
  canEdit: false,
  canSwitch: false,
};

/** R4：渡された範囲だけ・閲覧のみ・金額は出ない */
export const GUEST: RecordsViewProps = {
  ledgerName: "案件",
  group: GROUP_SALES,
  summary: "共有された 2 件",
  stages: DEAL_STAGES,
  columns: [
    { key: "next", label: "次の予定" },
    { key: "updated", label: "更新", num: true },
  ],
  rows: [
    {
      id: "deal-minato",
      title: "みなと食品 画像編集サービス",
      stage: "提案",
      cells: { next: "9/18 提案書を出す", updated: "9/15" },
    },
    {
      id: "deal-aoba",
      title: "あおば商店 オンライン抽選",
      stage: "受注",
      cells: { next: "9/30 試しの版を公開", updated: "9/14" },
    },
  ],
  layouts: ["list"],
  filters: [],
  showStuck: false,
  canEdit: false,
  canSwitch: false,
  readOnly: { note: "渡された範囲だけが見えます。見える範囲は会社の権限者が決めています。質問は担当者へ。" },
};

/** 0 件（まだ 1 件も入っていない会社） */
export const EMPTY: RecordsViewProps = {
  ...RECORDS,
  summary: "0 件",
  rows: [],
  empty: {
    title: "まだ案件がありません",
    text: "グループごとの台帳を工程のカンバンか一覧で見て、止まっているものを見つける画面です。最初の 1 件が入るとここに並びます。",
  },
};

/** 「リストを取り込む」の見本：顧客リスト 8 行を、自分のAI が 6 件の下書きにした（同じ会社の 2 組はまとめる）。取引先の名前は作り物 */
export const LIST_IMPORT: ListImportDraft = {
  ai: "高本のAI",
  file: "顧客リスト_2026.xlsx（8 行）",
  found: "会社名・担当・電話・最後に連絡した日",
  rows: [
    { id: "imp-aoba", title: "あおば製作所", note: "担当 青木様 · 最後に連絡した日 12/10" },
    { id: "imp-kita", title: "北浜ロジスティクス", note: "担当 北村様 · 最後に連絡した日 12/03（2 行をまとめた）" },
    { id: "imp-sakura", title: "さくら設計事務所", note: "担当 桜井様 · 最後に連絡した日 11/28" },
    { id: "imp-daichi", title: "大地フーズ", note: "担当 大野様 · 最後に連絡した日 11/20（2 行をまとめた）" },
    { id: "imp-hikari", title: "ひかり印刷", note: "担当 光岡様 · 最後に連絡した日 11/12" },
    { id: "imp-yamato", title: "やまと不動産", note: "担当 大和様 · 最後に連絡した日 10/30" },
  ],
  merged: [
    {
      id: "m-kita",
      into: "北浜ロジスティクス",
      lines: "3 行目「北浜ロジスティクス」と 6 行目「（株）北浜ロジスティクス」",
    },
    { id: "m-daichi", into: "大地フーズ", lines: "4 行目「大地フーズ」と 8 行目「大地フーズ株式会社」" },
  ],
  aiNote:
    "顧客リストの 8 行のうち 2 組（4 行）は、同じ会社でした。まとめて 6 件の下書きにする案です。電話番号の全角・半角はそろえます。",
};
