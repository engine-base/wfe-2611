// 台帳の 1 件を足す・直接編集の小窓の仮の値（K-2064）。項目は台帳の形の見本（ledger-def/sample.ts）と同じ。口は呼ばない。
import type { PersonA } from "./answer";
import type { FormPeople } from "./record-form";
import type { FormField, FormSpec, FormValues } from "./record-form-shape";
import { BUILD_STAGES, DEAL_STAGES, INVOICE_STAGES } from "./sample";
import type { RecordsRow, RecordsStage } from "./views";

export const PEOPLE: readonly PersonA[] = [
  { id: "taka", name: "高本 聖斗" },
  { id: "sato", name: "佐藤 花子" },
];
export const FORM_PEOPLE: FormPeople = { list: PEOPLE, state: "ok" };
const field = (id: string, name: string, type: string, o: Partial<FormField> = {}): FormField => ({
  id,
  name,
  type,
  required: false,
  options: null,
  column: null,
  ...o,
});
const stagesOf = (list: readonly RecordsStage[]): FormSpec["stages"] =>
  list.map((s) => ({ id: s.name, name: s.name, color: s.color }));
const OWNER = field("owner", "担当", "member", { column: "owner" });

/** 営業の台帳「案件」（1 件の画面の直接編集も同じ物） */
export const DEAL_FORM: FormSpec = {
  titleLabel: "案件名",
  stages: stagesOf(DEAL_STAGES),
  fields: [
    field("customer", "顧客", "text", { required: true }),
    field("amount", "金額", "money", { required: true, column: "amount" }),
    field("deposit", "着手金", "money"),
    field("chance", "確度", "percent"),
    field("source", "出どころ", "select", { options: ["紹介", "問い合わせ", "既存のお客様"] }),
    { ...OWNER, required: true },
    field("proposed", "提案日", "date"),
  ],
};
/** 台帳の id → 足す小窓の欄（見本の在る 3 つの台帳） */
export const ADD_FORMS: Readonly<Record<string, FormSpec>> = {
  deals: DEAL_FORM,
  builds: {
    titleLabel: "案件名",
    stages: stagesOf(BUILD_STAGES),
    fields: [
      field("customer", "顧客", "text", { required: true }),
      field("due", "納期", "date", { required: true }),
      { ...OWNER, required: true },
      field("repo", "置き場", "link"),
    ],
  },
  invoices: {
    titleLabel: "番号",
    stages: stagesOf(INVOICE_STAGES),
    fields: [
      field("deal", "案件", "text"),
      field("amount", "金額", "money", { required: true, column: "amount" }),
      field("due", "期日", "date"),
    ],
  },
};
/** 「みなと食品 画像編集サービス」の今の値（record-detail/sample.ts の DETAIL と同じ） */
export const DEAL_NOW: FormValues = {
  title: "みなと食品 画像編集サービス",
  stage: "提案",
  body: "",
  fields: {
    customer: "みなと食品 山田様",
    amount: "3300000",
    deposit: "990000",
    chance: "70",
    source: "紹介",
    owner: "taka",
    proposed: "2026-09-03",
  },
};

/** 入れた値の字（下見の表と「この件について」に出す） */
export function shownText(f: FormField, v: string): string {
  if (v === "") return "";
  const n = Number(v.replace(/,/g, ""));
  if (f.column === "amount" || f.type === "money") return n.toLocaleString("ja-JP");
  if (f.type === "percent") return `${v}%`;
  return f.column === "owner" ? (PEOPLE.find((p) => p.id === v)?.name ?? "") : v;
}
/** 小窓で入れた値 → 下見の台帳の 1 行 */
export function rowOfForm(spec: FormSpec, v: FormValues, id: string): RecordsRow {
  const texts = spec.fields.map((f) => [f.id, shownText(f, v.fields[f.id] ?? "")] as const).filter(([, t]) => t !== "");
  const cells = Object.fromEntries(texts);
  const owner = PEOPLE.find((p) => p.id === v.fields["owner"]);
  return {
    id,
    title: v.title.trim(),
    stage: v.stage,
    cells,
    ...(cells["customer"] ? { sub: cells["customer"] } : {}),
    ...(cells["amount"] ? { amount: cells["amount"] } : {}),
    ...(owner ? { owner, mine: owner.id === "taka" } : {}),
  };
}
