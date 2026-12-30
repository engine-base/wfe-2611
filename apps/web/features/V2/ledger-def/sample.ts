// 台帳の形 /settings/ledgers の仮の値（K-2004）。会社は ENGINE BASE。
//   つじつま：台帳はグループごと（営業＝案件 6 件・受託開発＝制作の進み 3 件・経理＝請求 3 件・会社の全部＝問い合わせ 4 件。台帳の画面 records/sample.ts と同じ物）。
//     営業の案件は段階 5 つ・項目 7 つ。受託開発の制作の進みは段階 5 つ・項目 5 つ（段階の名前が違う）。
import { LEDGER_SETS } from "@/features/V2/records/sample";
import type { LedgerTypeA } from "./to-view";
import type { LedgerDefViewProps } from "./views";

/** 足せる項目の種類（口の meta.field_types と同じ 7 つ）と、名前の字の上限 */
export const FIELD_TYPES: readonly LedgerTypeA[] = [
  { key: "text", label: "文字", has_options: false },
  { key: "money", label: "金額（円）", has_options: false },
  { key: "percent", label: "割合（%）", has_options: false },
  { key: "select", label: "選択", has_options: true },
  { key: "member", label: "メンバー", has_options: false },
  { key: "date", label: "日付", has_options: false },
  { key: "link", label: "リンク", has_options: false },
];
export const LIMITS = { name: 40, options: 30, optionChars: 40 } as const;

/** 営業の台帳「案件」の形 */
export const LEDGER_DEF: LedgerDefViewProps = {
  sets: LEDGER_SETS,
  group: "eg",
  current: "deals",
  fields: [
    { id: "name", name: "案件名", type: "文字", required: true },
    { id: "customer", name: "顧客", type: "文字", required: true },
    { id: "amount", name: "金額", type: "金額（円）", required: true },
    { id: "deposit", name: "着手金", type: "金額（円）", required: false },
    { id: "chance", name: "確度", type: "割合（%）", required: false },
    { id: "source", name: "出どころ", type: "選択（紹介／問い合わせ／既存のお客様）", required: false },
    { id: "owner", name: "担当", type: "メンバー", required: true },
  ],
  advice: {
    ai: "高本のAI",
    text: "「確度」を足すなら、過去の 6 件は私が提案書の内容から埋めておきます。合っているかは台帳で直せます。",
  },
};

/** 別のグループ：受託開発の台帳「制作の進み」の形（段階の名前が営業の案件と違う） */
export const LEDGER_DEF_DEV: LedgerDefViewProps = {
  sets: LEDGER_SETS,
  group: "jd",
  current: "builds",
  fields: [
    { id: "name", name: "案件名", type: "文字", required: true },
    { id: "customer", name: "顧客", type: "文字", required: true },
    { id: "due", name: "納期", type: "日付", required: true },
    { id: "owner", name: "担当", type: "メンバー", required: true },
    { id: "repo", name: "置き場", type: "リンク", required: false },
  ],
};

/** 会社の全部で使う台帳「問い合わせ」の形（グループにひも付けない） */
export const LEDGER_DEF_ALL: LedgerDefViewProps = {
  sets: LEDGER_SETS,
  group: "all",
  current: "inquiries",
  fields: [
    { id: "title", name: "件名", type: "文字", required: true },
    { id: "from", name: "相手", type: "文字", required: true },
    { id: "received", name: "受けた日", type: "日付", required: true },
    { id: "owner", name: "担当", type: "メンバー", required: false },
  ],
};

/** 台帳が 1 つも無い会社 */
export const EMPTY: LedgerDefViewProps = { sets: [], fields: [] };
