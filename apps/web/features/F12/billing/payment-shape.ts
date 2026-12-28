// 支払い方法の今（K-2043）：口の答え（getBilling・getOpsWorkspaceBilling の payment）→ 画面の字。画面の外の純粋な関数（@/ を読まない）。
//   単体の試験 apps/web/test/k2043-payment-shape.test.ts。決済の会社の名前を字にしない
import { mmdd, monthText, yen, type BillingIn } from "./billing-shape";

export interface CardIn {
  /** 決済の会社の符丁（visa など） */
  brand: string;
  last4: string;
  /** 期限の月の最後の日（YYYY-MM-DD） */
  expires_on: string | null;
}
export interface PaymentIn {
  method: "card" | "invoice";
  card: CardIn | null;
  /** 引き落とせていない請求書（無ければ null） */
  problem: { count: number; amount_total: number; month: string; deadline: string | null } | null;
  /** 振込で払う、まだ払われていない請求書が残っている */
  transfer_due: boolean;
  /** 引き落としの日（決めていなければ null＝請求書を出した日） */
  charge_day: number | null;
  /** カードで払える用意がある環境か */
  card_ready: boolean;
  publishable_key: string | null;
}

const BRANDS: Readonly<Record<string, string>> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  jcb: "JCB",
  diners: "Diners Club",
  discover: "Discover",
  unionpay: "UnionPay",
};
/** ブランドの名前（知らない符丁は「カード」） */
export const brandText = (brand: string): string => BRANDS[brand] ?? "カード";

/** 答えの形を確かめる（違えば false＝読めなかったとして扱う） */
export function isPayment(v: unknown): v is PaymentIn {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Record<string, unknown>;
  return (p["method"] === "invoice" || (p["method"] === "card" && !!p["card"])) && typeof p["card_ready"] === "boolean";
}

/** 「Visa ···· 4242（有効期限 12/28）」 */
export function cardText(c: CardIn): string {
  const exp = c.expires_on ? `（有効期限 ${c.expires_on.slice(5, 7)}/${c.expires_on.slice(2, 4)}）` : "";
  return `${brandText(c.brand)} ···· ${c.last4}${exp}`;
}

/** 支払い方法の行 */
export const methodLine = (p: PaymentIn): string =>
  p.method === "card" && p.card ? `カード ${cardText(p.card)}` : "請求書払い（振込）";

/** いつ引き落とすか・いつ請求書が届くか */
export function whenText(chargeDay: number | null): { card: string; invoice: string } {
  return {
    card: chargeDay
      ? `毎月の請求書を出した後、${chargeDay} 日に、登録したカードから引き落とします。`
      : "毎月の請求書を出した日に、登録したカードから引き落とします。",
    invoice: "毎月、請求書が届きます。振込で払うと、運営が入金を記録します。",
  };
}

export interface NoticeText {
  title: string;
  body: string;
}
/** 上の注意：引き落とせていない請求が在ればそれを先に。無ければ、期限を過ぎた請求（カードで払う会社には振込を頼まない） */
export function paymentNotice(b: BillingIn, overdue: string | undefined): NoticeText | undefined {
  const p = b.payment;
  if (p.problem) {
    const what = p.problem.count === 1 ? monthText(p.problem.month) : `${p.problem.count} 件の請求`;
    const by = p.problem.deadline ? `${mmdd(p.problem.deadline)} までに、` : "";
    return {
      title: "カードから引き落とせませんでした",
      body: `${what}（${yen(p.problem.amount_total)}）を引き落とせていません。${by}別のカードを登録するか、請求書払いに変えてください。`,
    };
  }
  if (!overdue) return undefined;
  if (p.method === "card" && !p.transfer_due)
    return { title: "期限を過ぎた請求があります", body: "カードからの引き落としの結果を待っています。" };
  return { title: "期限を過ぎた請求があります", body: overdue };
}

/** 振込先を出すか：請求書払いの会社と、カードに変える前の振込の請求が残っている会社 */
export const showsBank = (p: PaymentIn): boolean => p.method === "invoice" || p.transfer_due;
