// 支払い方法を登録する（K-2010）の仮の値。顧客は ENGINE BASE・登録している人は 高本 聖斗（R2）。
//   プランは運営の「プランの定義」と同じ 1 つの見本（features/V2/plans-sample.ts）から読む：運営がプランを足すと、ここにも 1 行増える。
//   画面にプランの名前・値段を直接書かない。値段は仮。今日は 2026/12/26・次の請求は 2027/1/1
import type { BillingPlan, BillingSetupViewProps } from "./views";
import { PLAN_DEFS, PLAN_RECOMMENDED, planName } from "@/features/V2/plans-sample";

/** 選べるプラン：運営の「プランの定義」の並びのとおり（数を決め打ちにしない） */
const PLANS: readonly BillingPlan[] = PLAN_DEFS.map((d) => ({
  id: d.key,
  name: d.name,
  price: `${d.price} ／月`,
  note: `${d.people}。税別。上限は「プランと支払い」で見られます`,
  recommended: d.recommended,
}));
/** 最初から選んであるプランの鍵：運営がおすすめにしたプラン（見本の PLAN_RECOMMENDED＝チーム） */
const CHOSEN = PLAN_RECOMMENDED;
const CHOSEN_PRICE = PLAN_DEFS.find((d) => d.key === CHOSEN)?.price ?? "";
/** 「チーム ¥15,000 ／月（税別）」 */
const CHOSEN_LINE = `${planName(CHOSEN)} ${CHOSEN_PRICE} ／月（税別）`;

const BASE = {
  brand: "Kaname ・ ENGINE BASE",
  lead: "毎月自動で請求・引き落とし。領収書とカードの変更は、支払いの画面でできます。カード番号は Kaname を通りません。",
} as const;
const CARD_STEPS = ["プランを選ぶ", "カードを登録", "確認"] as const;
const INVOICE_STEPS = ["プランを選ぶ", "請求書払い", "確認"] as const;
const NEXT = { href: "/setup/bridge", label: "PC をつなぐへ進む" } as const;

export const BILLING_SETUP: BillingSetupViewProps = {
  ...BASE,
  steps: CARD_STEPS,
  now: 0,
  phase: {
    kind: "choose",
    plans: PLANS,
    plan: CHOSEN,
    method: "card",
  },
};

export const BILLING_SETUP_INVOICE_CHOSEN: BillingSetupViewProps =
  BILLING_SETUP.phase.kind === "choose"
    ? { ...BILLING_SETUP, steps: INVOICE_STEPS, phase: { ...BILLING_SETUP.phase, method: "invoice" } }
    : BILLING_SETUP;

export const BILLING_SETUP_DONE: BillingSetupViewProps = {
  ...BASE,
  steps: CARD_STEPS,
  now: 3,
  phase: {
    kind: "done",
    title: "登録できました",
    sub: `${planName(CHOSEN)} ・ カード（Visa ・ 4242）・ 次の請求 2027/1/1。`,
    facts: [
      { k: "プラン", v: CHOSEN_LINE },
      { k: "支払い方法", v: "カード Visa ···· 4242（有効期限 12/28）" },
      { k: "次の請求", v: "2027/1/1（12/26 からの日割りの分も一緒に）" },
      { k: "変更・領収書", v: "支払いの画面（設定 › プランと支払い）" },
    ],
    next: NEXT,
  },
};

export const BILLING_SETUP_DECLINED: BillingSetupViewProps = {
  ...BASE,
  steps: CARD_STEPS,
  now: 1,
  phase: {
    kind: "declined",
    title: "カードが拒否されました",
    sub: "カード会社が承認しませんでした。Kaname にはカード番号は残っていません。",
    body: "別のカードを使うか、カード会社に確認してください。請求書払いに切り替えることもできます。",
  },
};

export const BILLING_SETUP_INVOICE: BillingSetupViewProps = {
  ...BASE,
  steps: INVOICE_STEPS,
  now: 3,
  phase: {
    kind: "done",
    title: "請求書払いにしました",
    sub: "毎月 1 日に請求書が届きます。振込で払うと、運営が入金を記録します。",
    facts: [
      { k: "プラン", v: CHOSEN_LINE },
      { k: "支払い方法", v: "請求書払い（振込）" },
      { k: "請求書の送り先", v: "keiri@engine-base.example（会社の設定で変えられます）" },
    ],
    next: NEXT,
  },
};
