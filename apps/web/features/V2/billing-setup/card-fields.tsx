"use client";
// カードを入れる欄（K-2010・決める人 2026-12-27「カードの入力とかは、こっち側でデザインは作るよ」）。
//   外の決済の画面へは飛ばさず、Kaname の画面の中に Kaname の欄（components/k の TextField・入口の大きさ lg）で置く。
//
//   ★ 差し替え口はこのファイル 1 つ。画面と入れ物（views.tsx・flow.tsx）は、カードの欄の中身（番号の字）を読まない。使うのは次の 4 つだけ：
//     CardFields（欄を描く）／cardErrors（入力の誤り）／cardSummary（登録したカードの見せ方：ブランド・下 4 桁・期限・名義）／cardAnswer（登録の答え）。
//   本番では、番号・有効期限・セキュリティコードの欄の「入力そのもの」（下の SecretInput の中の入力）を決済の会社の埋め込みの部品に替える
//   （番号は Kaname のサーバーも画面の値も通らない）。項目名・説明・誤りの字・並び・欄の枠は Kaname の物のまま残すので、差し替えても見た目は変わらない。
//   その時は cardErrors・cardSummary・cardAnswer も、埋め込みの部品の答え（そろった・誤り・ブランド・下 4 桁・通った／断られた）に替える。
//   名義はカードの番号ではないので、差し替えずこのまま Kaname の欄。
import type { ReactNode } from "react";
import { SlotField, TextField, type TextFieldProps } from "@/components/k";
import "./billing-setup.css";

export interface CardValues {
  /** カード番号（4 桁ごとに空白） */
  number: string;
  /** 有効期限「MM/YY」 */
  expiry: string;
  /** セキュリティコード */
  cvc: string;
  /** 名義 */
  name: string;
}
export type CardField = keyof CardValues;
export type CardErrors = Partial<Record<CardField, string>>;
/** 登録したカードの見せ方（番号そのものは持たない） */
export interface CardSummary {
  brand: string;
  last4: string;
  expiry: string;
  name: string;
}
/** 今日の年と月（期限切れを見る。下絵は仮の日付を渡す） */
export interface CardToday {
  year: number;
  month: number;
}

export const EMPTY_CARD: CardValues = { number: "", expiry: "", cvc: "", name: "" };

const NUMBER_MAX = 16;
const NUMBER_MIN = 14;
const digits = (s: string): string => s.replace(/\D/g, "");

/** 打った字を欄の形に整える（番号は 4 桁ごとに空白・期限は MM/YY・コードは数字 4 桁まで） */
function shape(field: CardField, raw: string): string {
  if (field === "number")
    return digits(raw)
      .slice(0, NUMBER_MAX)
      .replace(/(\d{4})(?=\d)/g, "$1 ");
  if (field === "expiry") {
    const d = digits(raw).slice(0, 4);
    return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  }
  if (field === "cvc") return digits(raw).slice(0, 4);
  return raw;
}

function expiryError(expiry: string, today: CardToday): string | undefined {
  if (expiry === "") return "有効期限を入れてください";
  const m = /^(\d{2})\/(\d{2})$/.exec(expiry);
  const month = Number(m?.[1]);
  const year = 2000 + Number(m?.[2]);
  if (!m || month < 1 || month > 12) return "有効期限は 月/年 の形で入れてください（例 12/28）";
  if (year < today.year || (year === today.year && month < today.month)) return "有効期限が切れています";
  return undefined;
}

/** 入力の誤り（誤りが無ければ空）。本番では番号・期限・コードの誤りは埋め込みの部品の答えから作る */
export function cardErrors(v: CardValues, today: CardToday): CardErrors {
  const number = digits(v.number);
  const errors: CardErrors = {};
  if (number === "") errors.number = "カード番号を入れてください";
  else if (number.length < NUMBER_MIN) errors.number = "カード番号の桁が足りません";
  const expiry = expiryError(v.expiry, today);
  if (expiry) errors.expiry = expiry;
  if (v.cvc === "") errors.cvc = "セキュリティコードを入れてください";
  else if (v.cvc.length < 3) errors.cvc = "セキュリティコードは 3 桁か 4 桁の数字です";
  if (v.name.trim() === "") errors.name = "名義を入れてください";
  return errors;
}

function brandOf(number: string): string {
  if (number.startsWith("4")) return "Visa";
  if (/^5[1-5]/.test(number) || /^2[2-7]/.test(number)) return "Mastercard";
  if (/^3[47]/.test(number)) return "American Express";
  if (number.startsWith("35")) return "JCB";
  return "カード";
}

/** 登録したカードの見せ方。本番では埋め込みの部品の答え（ブランド・下 4 桁）から作る */
export function cardSummary(v: CardValues): CardSummary {
  const number = digits(v.number);
  return { brand: brandOf(number), last4: number.slice(-4), expiry: v.expiry, name: v.name.trim() };
}

/** 「Visa ···· 4242」（支払い方法の行・登録したカードの行） */
export const cardName = (s: Pick<CardSummary, "brand" | "last4">): string => `${s.brand} ···· ${s.last4}`;
/** 「Visa ···· 4242（有効期限 12/28）」 */
export function cardLine(s: CardSummary): string {
  return `${cardName(s)}（有効期限 ${s.expiry}）`;
}

/** 下絵だけの決まり：下 4 桁が 0002 の番号は、カード会社に断られたことにする（断られた見え方を押して確かめるため） */
const DECLINED_TAIL = "0002";
/** 登録の答え。本番では決済の会社の答え（通った・断られた）をそのまま返す */
export function cardAnswer(v: CardValues): "ok" | "declined" {
  return digits(v.number).endsWith(DECLINED_TAIL) ? "declined" : "ok";
}

/** 埋め込みの部品が入れる 3 つの欄（番号・有効期限・セキュリティコード） */
export type SecretField = Exclude<CardField, "name">;
export type SecretSlots = Record<SecretField, ReactNode>;

/** 番号・有効期限・セキュリティコードの欄。本体（slot を渡す）では中の入力だけを決済の会社の埋め込みの部品に替える（枠・項目名・誤りの字は同じ） */
function SecretInput({ slot, ...props }: TextFieldProps & { slot?: ReactNode }) {
  if (slot === undefined) return <TextField {...props} size="lg" inputMode="numeric" />;
  const { label, hint, error, required, name, disabled } = props;
  return (
    <SlotField
      size="lg"
      label={label}
      hint={hint}
      error={error}
      name={name}
      {...(required ? { required } : {})}
      {...(disabled ? { disabled } : {})}
    >
      {slot}
    </SlotField>
  );
}

export interface CardFieldsProps {
  values: CardValues;
  errors: CardErrors;
  /** 登録している間（欄を書けない） */
  disabled?: boolean;
  /** 本体だけ：番号・期限・コードの入力の代わりに置く、決済の会社の埋め込みの部品の箱（values の 3 つは空のまま） */
  slots?: SecretSlots | undefined;
  onChange: (values: CardValues) => void;
}

export function CardFields({ values, errors, disabled = false, slots, onChange }: CardFieldsProps) {
  const bind = (field: CardField) => ({
    name: `card-${field}`,
    value: values[field],
    error: errors[field],
    required: true,
    disabled,
    onChange: (e: { target: { value: string } }) => onChange({ ...values, [field]: shape(field, e.target.value) }),
  });
  const slot = (field: SecretField) => (slots ? { slot: slots[field] } : {});
  return (
    <div className="k-v2bs-form">
      <SecretInput
        label="カード番号"
        autoComplete="cc-number"
        placeholder="1234 5678 9012 3456"
        {...slot("number")}
        {...bind("number")}
      />
      <div className="k-v2bs-pair">
        <SecretInput
          label="有効期限"
          hint="月/年"
          autoComplete="cc-exp"
          placeholder="12/28"
          {...slot("expiry")}
          {...bind("expiry")}
        />
        <SecretInput
          label="セキュリティコード"
          hint="裏面の 3 桁か 4 桁"
          autoComplete="cc-csc"
          placeholder="123"
          {...slot("cvc")}
          {...bind("cvc")}
        />
      </div>
      <TextField
        label="名義"
        hint="カードに書いてあるとおり"
        size="lg"
        autoComplete="cc-name"
        placeholder="TARO YAMADA"
        {...bind("name")}
      />
    </div>
  );
}
