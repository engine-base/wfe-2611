"use client";
// 支払い方法を登録する の下絵の入れ物（K-2010・決める人 2026-12-27「なんでさ、決済画面、一つ目しか見せんのけ」）。
//   いまの段・選んだプラン・支払い方法・カードの欄・請求書の宛先を持ち、押したら次の段へ進む。views は値を受けて描くだけ。口は呼ばない。
//   カードの道　：1 プランを選ぶ →「カードの登録へ進む」→ 2 カードを入れる →「カードを登録する」→ 登録中 → 登録できた（断られたらやり直す）→「確認へ進む」→ 3 確認 →「確定する」→ 登録できた
//   請求書払いの道：1 で請求書払いを選ぶ →「請求書の宛先へ進む」→ 2 宛先を確かめる →「確認へ進む」→ 3 確認 →「確定する」→ 請求書払いにした
//   どの段も「戻る」で前の段へ（入れた値は残る）。状態の入口（?state=…）は、最初の値 init を変えた物
//   選べるプランは、運営の「プランの定義」の今の値（features/V2/plans-store.ts の usePlans。下見の間はこの端末の置き場・本番ではプランの口）。
//   運営の下絵でプランを足す・直す・おすすめを替えると、この画面の並び・名前・値段・札「おすすめ」・最初の選択がそのまま替わる（決める人 2026-12-27）
import { useEffect, useRef, useState } from "react";
import { contactErrors } from "@/features/F12/billing/billing-shape";
import { usePlans } from "@/features/V2/plans-store";
import { EMPTY_CARD, cardAnswer, cardErrors, cardLine, cardSummary } from "./card-fields";
import { type CardErrors, type CardToday, type CardValues } from "./card-fields";
import { billingPlans } from "./plan-rows";
import { BillingSetupView, type BillingContact, type BillingMethod, type BillingPlan } from "./views";
import { type BillingSetupFixed, type BillingSetupValues, type BillingStep } from "./views";
import { type CardLook, type ContactErrors } from "./views";

/** 入れ物の最初の値：流れの中で変わる値の最初の値と、変わらない値 */
export interface BillingSetupInit extends BillingSetupValues, BillingSetupFixed {
  /** 次の請求日の字（「2027/1/1（12/26 からの日割りの分も一緒に）」） */
  nextBill: string;
  /** 今日の年と月（カードの期限切れを見る・仮の日付） */
  today: CardToday;
}

/** カード会社の答えを待つ長さ（下絵だけ・登録中の見え方を見せる） */
const ANSWER_MS = 1200;

/** 確認と登録できた後に出す名前と値 */
function factsOf(
  plan: BillingPlan | undefined,
  method: BillingMethod,
  card: CardValues,
  contact: BillingContact,
  nextBill: string,
): { k: string; v: string }[] {
  const head = [
    { k: "プラン", v: plan?.name ?? "" },
    { k: "金額", v: plan ? `${plan.price}（税別）` : "" },
  ];
  const pay =
    method === "card"
      ? [{ k: "支払い方法", v: `カード ${cardLine(cardSummary(card))}` }]
      : [
          { k: "支払い方法", v: "請求書払い（振込）" },
          { k: "請求書の宛先", v: `${contact.company} ${contact.attn} ・ ${contact.email}` },
        ];
  return [...head, ...pay, { k: "次の請求日", v: nextBill }];
}

/** 打ち直した欄の誤りだけを消す（ほかの欄の誤りは残す） */
function dropChanged(errors: CardErrors, before: CardValues, after: CardValues): CardErrors {
  const kept: CardErrors = {};
  for (const k of ["number", "expiry", "cvc", "name"] as const) {
    const e = errors[k];
    if (e && before[k] === after[k]) kept[k] = e;
  }
  return kept;
}

export function BillingSetupFlow({ init }: { init: BillingSetupInit }) {
  const [step, setStep] = useState<BillingStep>(init.step);
  // 運営が決めた今のプラン（最初の描画は見本の値・マウントの後に置き場の値）
  const store = usePlans();
  const plans = store.stored ? billingPlans(store.plans) : init.plans;
  // 人が選ぶまでは最初の値。最初の値がおすすめのプランだった入口は、運営がおすすめを替えたら、新しいおすすめを最初から選ぶ
  const [picked, setPicked] = useState<string | null>(null);
  const initRecommended = init.plans.find((x) => x.recommended)?.id === init.plan;
  const first = initRecommended ? (plans.find((x) => x.recommended)?.id ?? init.plan) : init.plan;
  const wanted = picked ?? first;
  // 選んでいたプランが今の並びに無い時（置き場を見本に戻した など）は、頭のプランに寄せる
  const plan = plans.some((x) => x.id === wanted) ? wanted : (plans[0]?.id ?? wanted);
  const [method, setMethod] = useState<BillingMethod>(init.method);
  const [card, setCard] = useState<CardValues>(init.card);
  const [cardErrs, setCardErrs] = useState<CardErrors>(init.cardErrors);
  const [cardLook, setCardLook] = useState<CardLook>(init.cardLook);
  const [contact, setContact] = useState<BillingContact>(init.contact);
  const [contactErrs, setContactErrs] = useState<ContactErrors>(init.contactErrors);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const onCardSubmit = (): void => {
    if (cardLook === "busy") return;
    const errors = cardErrors(card, init.today);
    setCardErrs(errors);
    if (Object.keys(errors).length > 0) {
      setCardLook("edit");
      return;
    }
    setCardLook("busy");
    timer.current = setTimeout(() => setCardLook(cardAnswer(card)), ANSWER_MS);
  };
  const onToConfirm = (): void => {
    if (method === "card") {
      if (cardLook === "ok") setStep("confirm");
      return;
    }
    const checked = contactErrors(contact);
    setContactErrs(checked.errors);
    if (Object.keys(checked.errors).length > 0) return;
    setContact(checked.values);
    setStep("confirm");
  };

  return (
    <BillingSetupView
      brand={init.brand}
      lead={init.lead}
      plans={plans}
      next={init.next}
      settings={init.settings}
      cardReady={init.cardReady ?? true}
      step={step}
      plan={plan}
      method={method}
      card={card}
      cardErrors={cardErrs}
      cardLook={cardLook}
      contact={contact}
      contactErrors={contactErrs}
      facts={factsOf(
        plans.find((x) => x.id === plan),
        method,
        card,
        contact,
        init.nextBill,
      )}
      onPlan={setPicked}
      onMethod={setMethod}
      onNext={() => setStep("pay")}
      onBack={() => {
        if (cardLook === "busy") return;
        setStep(step === "confirm" ? "pay" : "choose");
      }}
      onCard={(values) => {
        setCardErrs(dropChanged(cardErrs, card, values));
        setCard(values);
      }}
      onCardSubmit={onCardSubmit}
      onCardReset={() => {
        setCard(EMPTY_CARD);
        setCardErrs({});
        setCardLook("edit");
      }}
      onToInvoice={() => {
        setMethod("invoice");
        setCardLook("edit");
      }}
      onContact={(field, value) => {
        setContact({ ...contact, [field]: value });
        // 打ち直した欄の誤りだけを消す
        setContactErrs(Object.fromEntries(Object.entries(contactErrs).filter(([k]) => k !== field)));
      }}
      onToConfirm={onToConfirm}
      onDone={() => setStep("done")}
    />
  );
}
