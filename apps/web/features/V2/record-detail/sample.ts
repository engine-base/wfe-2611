// 台帳の 1 件 /records/:id の仮の値（K-2004）。台帳の画面（records/sample.ts）の「みなと食品 画像編集サービス」と同じ 1 件。
//   つじつま：金額 3,300,000 円・着手金はその 30% の 990,000 円・提案日 9/3 から 7 日動いていない（今日は 9/10）。
//   営業の台帳「案件」（段階：リード・商談・提案・受注・失注）の 1 件。項目の並びは台帳の形（ledger-def/sample.ts の LEDGER_DEF）と同じ。
import { DEAL_STAGES, GROUP_SALES } from "@/features/V2/records/sample";
import { mockHref } from "@/features/V2/soon";
import type { RecordDetailViewProps, RecordFieldsEdit, RecordMove } from "./views";

export const TODAY = "2026-09-10";

/** 左の一覧：台帳「案件」の 6 件（台帳の画面 records/sample.ts と同じ並び） */
const SIBLINGS: RecordDetailViewProps["siblings"] = [
  { id: "deal-minato", title: "みなと食品 画像編集サービス", stage: "提案" },
  { id: "deal-aoba", title: "あおば商店 オンライン抽選", stage: "受注" },
  { id: "deal-kitayama", title: "北山大学 画像解析", stage: "受注" },
  { id: "deal-hikari", title: "ひかり亭 テーブル注文", stage: "リード" },
  { id: "deal-sakura", title: "さくら工務店 コーポレートサイト", stage: "受注" },
  { id: "deal-towa", title: "東和商事 業務システム", stage: "提案" },
];

export const DETAIL: RecordDetailViewProps = {
  id: "deal-minato",
  number: "案件-012",
  title: "みなと食品 画像編集サービス",
  group: GROUP_SALES,
  ask: "提案のまま 7 日動いていません。追いメールを承認して返事を取りに行くか、受注が決まっていれば「次の段階へ」を押します。",
  log: [
    { at: "9/1", who: "高本 聖斗", what: "リードを登録" },
    { at: "9/3", who: "高本 聖斗", what: "提案書を出して「提案」へ" },
    { at: "9/10 06:40", who: "営業のAI社員", what: "追いメールを下書き" },
    { at: "9/10 06:41", who: "高本のAI", what: "下書きを確認" },
    { at: "9/10", who: "高本 聖斗", what: "追いメールの承認待ち", mark: "now" },
    { at: "この後", who: "みなと食品", what: "一次返信", mark: "wait" },
  ],
  siblings: SIBLINGS,
  ledgerName: "案件",
  stages: DEAL_STAGES,
  stage: "提案",
  stageNote: "7 日動いていません",
  now: "高本 聖斗",
  stuck: true,
  fields: [
    { label: "顧客", value: "みなと食品 山田様" },
    { label: "金額", value: "3,300,000 円（税込）" },
    { label: "着手金", value: "990,000 円（30%）" },
    { label: "確度", value: "70%" },
    { label: "出どころ", value: "紹介（既存のお客様）" },
    { label: "担当", value: "高本 聖斗", person: { id: "taka", name: "高本 聖斗" } },
    { label: "提案日", value: "2026-09-03" },
    { label: "添付", value: "提案書_みなと食品_v2.pdf（9/3）" },
  ],
  body: "みなと食品の商品画像（月 300 枚ほど）の切り抜きと色合わせを、社内の担当者がブラウザだけでできるようにしたい、という相談。\n9/3 に提案書 v2 を提出（初期 3,300,000 円・着手金 30%）。先方は 9 月の役員会で決める予定で、山田様からの一次返信を待っている。",
  childTickets: [
    { number: "EG-131", title: "一次返信を取りに行く", stage: "作業中", color: "indigo", href: mockHref("today") },
    { number: "EG-132", title: "追いメール（下書き）を送る", stage: "承認待ち", color: "orange", href: "/approvals" },
  ],
  links: [
    {
      id: "link-eg-118",
      kind: "related",
      number: "EG-118",
      title: "みなと食品に提案書を出す",
      stage: "完了",
      color: "green",
      href: "/tickets",
    },
  ],
  audit: { label: "記録 11 件を見る", href: "/audit" },
  nextStage: "受注",
  canEdit: true,
  ai: "高本のAI",
  today: TODAY,
};

export const MOVE: RecordMove = {
  to: "受注",
  dateLabel: "受注日",
  date: TODAY,
  amountLabel: "契約金額（税込）",
  amount: "3,300,000",
  ai: "高本のAI",
  dispatch: [
    { id: "invoice", title: "経理のAI社員 → 着手金 990,000 円の請求書", note: "確認の後、承認待ちへ" },
    { id: "kickoff", title: "営業のAI社員 → キックオフの日程の候補メール", note: "確認の後、承認待ちへ" },
    { id: "goal", title: "目標「今期の成約」に 1 件を足す", note: "実績として積みます。承認は要りません" },
  ],
};

/** 「追加項目を足す・並べ替える」の小窓：営業の台帳「案件」の項目（台帳の形と同じ並び）＋この件で足した 2 つ */
export const FIELDS_EDIT: RecordFieldsEdit = {
  defs: [
    { id: "customer", name: "顧客", type: "文字", required: true },
    { id: "amount", name: "金額", type: "金額（円）", required: true },
    { id: "deposit", name: "着手金", type: "金額（円）", required: false },
    { id: "chance", name: "確度", type: "割合（%）", required: false },
    { id: "source", name: "出どころ", type: "選択", required: false },
    { id: "owner", name: "担当", type: "メンバー", required: true },
    { id: "proposed", name: "提案日", type: "日付", required: false },
    { id: "file", name: "添付", type: "ファイル", required: false },
  ],
  types: ["文字", "金額（円）", "割合（%）", "日付", "選択", "メンバー", "ファイル"],
  optionTypes: ["選択"],
  limits: { name: 40, options: 30, optionChars: 40 },
  ledgerDefHref: mockHref("ledger-def"),
};

/** 閲覧のみの人：段階と次の予定だけ（金額・担当・添付は出ない） */
export const GUEST: RecordDetailViewProps = {
  id: DETAIL.id,
  number: DETAIL.number,
  group: GROUP_SALES,
  siblings: [
    { id: "deal-minato", title: "みなと食品 画像編集サービス", stage: "提案" },
    { id: "deal-aoba", title: "あおば商店 オンライン抽選", stage: "受注" },
  ],
  title: DETAIL.title,
  ledgerName: DETAIL.ledgerName,
  stages: DETAIL.stages,
  stage: "提案",
  fields: [
    { label: "いつから", value: "9/3 から" },
    { label: "次の予定", value: "一次返信の確認・今週" },
  ],
  canEdit: false,
  readOnly: { note: "閲覧のみです。金額・担当・添付は表示されません。" },
  today: TODAY,
};
