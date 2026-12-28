// 支払い方法を登録する（K-2010）の仮の値。顧客は ENGINE BASE・登録している人は 高本 聖斗（R2）。
//   プランは運営の「プランの定義」と同じ 1 つの見本（features/V2/plans-sample.ts）から読む：運営がプランを足すと、ここにも 1 行増える。
//   画面にプランの名前・値段を直接書かない。値段は仮。今日は 2026/12/26・次の請求は 2027/1/1
//   どれも入れ物 flow.tsx の「最初の値」：状態の入口（?state=…）は、段・支払い方法・欄の値だけを変えた物（そこから先は押して進む）
import { contactErrors } from "@/features/F12/billing/billing-shape";
import { PLAN_DEFS, PLAN_RECOMMENDED } from "@/features/V2/plans-sample";
import { mockHref } from "@/features/V2/soon";
import { isBuilt } from "@/lib/built-routes";
import { EMPTY_CARD, cardErrors, type CardToday, type CardValues } from "./card-fields";
import type { BillingSetupInit } from "./flow";
import { billingPlans } from "./plan-rows";
import type { BillingContact, BillingLink, BillingPlan } from "./views";

/** 選べるプラン：運営の「プランの定義」の並びのとおり（数を決め打ちにしない） */
const PLANS: readonly BillingPlan[] = billingPlans(PLAN_DEFS);

/** 本体にもう在る道だけ押せる形にする（無ければ href を持たない＝押せない形で名前だけ） */
const link = (href: string, label: string): BillingLink => ({ href: isBuilt(href) ? href : null, label });

const TODAY: CardToday = { year: 2026, month: 12 };
/** 通るカード（仮） */
const CARD: CardValues = { number: "4242 4242 4242 4242", expiry: "12/28", cvc: "123", name: "TARO YAMADA" };
/** カード会社に断られるカード（下絵の決まり：下 4 桁が 0002） */
const CARD_DECLINED: CardValues = { ...CARD, number: "4000 0000 0000 0002" };
/** 入力の誤り：番号の桁が足りない・期限切れ・コードが短い・名義が空 */
const CARD_WRONG: CardValues = { number: "4242 4242 42", expiry: "11/26", cvc: "12", name: "" };
/** 会社の今の請求先（本体の「請求書」の画面と同じ 3 欄） */
const CONTACT: BillingContact = { company: "ENGINE BASE", attn: "経理 ご担当者", email: "keiri@engine-base.example" };
/** 入力の誤り：宛名が空・メールの形が違う */
const CONTACT_WRONG: BillingContact = { ...CONTACT, attn: "", email: "keiri@engine-base" };

/** 1 プランを選ぶ：運営がおすすめにしたプラン（見本の PLAN_RECOMMENDED）を最初から選んである・支払い方法はカード */
export const BILLING_SETUP: BillingSetupInit = {
  brand: "Kaname ・ ENGINE BASE",
  lead: "プランと支払い方法を選びます。毎月自動で請求します。領収書と支払い方法の変更は「プランと支払い」でできます。",
  plans: PLANS,
  nextBill: "2027/1/1（12/26 からの日割りの分も一緒に）",
  today: TODAY,
  // 終わりの主の行き先はチケットの一覧（本体では /tickets＝ログインの後に最初に入る画面。下絵の中では下絵のチケットの画面へ。決める人 2026-12-27）
  next: { href: mockHref("ticket-repeat"), label: "チケットの画面へ進む" },
  settings: link("/billing", "プランと支払いへ戻る"),
  step: "choose",
  plan: PLAN_RECOMMENDED,
  method: "card",
  card: EMPTY_CARD,
  cardErrors: {},
  cardLook: "edit",
  contact: CONTACT,
  contactErrors: {},
};

/** 1 で請求書払いを選んだ */
export const BILLING_SETUP_INVOICE_CHOSEN: BillingSetupInit = { ...BILLING_SETUP, method: "invoice" };

/** 1 カードの用意がまだ無い環境：カードは「準備中」で選べず、請求書払いだけ（K-2043） */
export const BILLING_SETUP_NOT_READY: BillingSetupInit = { ...BILLING_SETUP_INVOICE_CHOSEN, cardReady: false };

/** 2 カードを登録：何も入れていない */
export const BILLING_SETUP_CARD: BillingSetupInit = { ...BILLING_SETUP, step: "pay" };
/** 2 入力の誤り（欄の下に字） */
export const BILLING_SETUP_CARD_WRONG: BillingSetupInit = {
  ...BILLING_SETUP_CARD,
  card: CARD_WRONG,
  cardErrors: cardErrors(CARD_WRONG, TODAY),
};
/** 2 登録中 */
export const BILLING_SETUP_CARD_BUSY: BillingSetupInit = { ...BILLING_SETUP_CARD, card: CARD, cardLook: "busy" };
/** 2 カード会社に断られた（やり直せる・請求書払いに切り替えられる） */
export const BILLING_SETUP_DECLINED: BillingSetupInit = {
  ...BILLING_SETUP_CARD,
  card: CARD_DECLINED,
  cardLook: "declined",
};
/** 2 カードを登録できた */
export const BILLING_SETUP_CARD_OK: BillingSetupInit = { ...BILLING_SETUP_CARD, card: CARD, cardLook: "ok" };

/** 2 請求書の宛先を確かめる */
export const BILLING_SETUP_CONTACT: BillingSetupInit = { ...BILLING_SETUP_INVOICE_CHOSEN, step: "pay" };
/** 2 請求書の宛先の入力の誤り */
export const BILLING_SETUP_CONTACT_WRONG: BillingSetupInit = {
  ...BILLING_SETUP_CONTACT,
  contact: CONTACT_WRONG,
  contactErrors: contactErrors(CONTACT_WRONG).errors,
};

/** 3 確認（カード） */
export const BILLING_SETUP_CONFIRM: BillingSetupInit = { ...BILLING_SETUP_CARD_OK, step: "confirm" };
/** 3 確認（請求書払い） */
export const BILLING_SETUP_CONFIRM_INVOICE: BillingSetupInit = { ...BILLING_SETUP_CONTACT, step: "confirm" };

/** 登録できた（カード） */
export const BILLING_SETUP_DONE: BillingSetupInit = { ...BILLING_SETUP_CARD_OK, step: "done" };
/** 請求書払いにした */
export const BILLING_SETUP_INVOICE: BillingSetupInit = { ...BILLING_SETUP_CONTACT, step: "done" };
