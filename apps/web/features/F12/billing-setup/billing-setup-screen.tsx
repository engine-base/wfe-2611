"use client";
// 支払い方法を登録する（K-2043・画面 billing-setup・道 /billing-setup・外枠なし・管理者だけ）。
//   見た目は下見 /dev/mock/v2/v2-billing-setup と同じ部品（features/V2/billing-setup の BillingSetupView）。ここは値と口をつなぐ入れ物。
//   読む：getBilling（支払い方法の今・宛先）と listWorkspacePlans を 1 回ずつ。403 は「見られない」、ほかの失敗は「読めなかった」。
//   カード：段に入ると埋め込みの欄を用意（card-slots）→「カードを登録する」で登録を始める口 → 決済の会社へ直に登録 → 確認 →「確定する」で確定の口。
//   カードの用意が無い環境（card_ready が false）は「準備中」で、請求書払いだけ選べる。
//   行き来は <a> で開き直す（カードの欄を読み込める見出しは、この道の応答にだけ付く）
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ErrorState, NoAccess, PAGE_ERROR, PageBody, PageLoading, errorText } from "@/components/k";
import { StepUp } from "@/features/F1/security/step-up";
import { EMPTY_CARD, type CardErrors, type CardValues } from "@/features/V2/billing-setup/card-fields";
import { BillingSetupView } from "@/features/V2/billing-setup/views";
import type { CardLook, CardProblem, ContactErrors } from "@/features/V2/billing-setup/views";
import type { BillingMethod, BillingStep } from "@/features/V2/billing-setup/views";
import { call } from "@/lib/api/call";
import { contactErrors, type BillingIn, type ContactIn } from "../billing/billing-shape";
import type { PlanIn } from "../billing/plan-shape";
import { brandText, whenText } from "../billing/payment-shape";
import { BILLING_KEY, BillingReadError, useBilling } from "../billing/use-billing";
import { PLANS_KEY, PlansReadError, usePlans } from "../billing/use-plans";
import { enterCard, type EnteredCard } from "./card-embed";
import { useCardSlots } from "./card-slots";
import { SCREEN } from "./screen-id";
import { LEAD, factsOf, firstPlan, planChoices } from "./setup-shape";
import { useCommit, type Retried } from "./use-commit";

const NEXT = { href: "/tickets", label: "チケットの画面へ進む" };
const SETTINGS = { href: "/billing", label: "請求書の画面へ戻る" };
const STEP_UP_REASON = "支払い方法を変える前に、本人か確かめます";
const FIELDS_DOWN: CardProblem = {
  title: "カードの欄を開けませんでした",
  body: "通信を確かめてください。「もう一度登録する」を押すと、この画面を開き直します。請求書払いに切り替えることもできます。",
};
const problemOf = (code: string): CardProblem => {
  const t = errorText(code);
  return { title: t.title, body: t.body || t.actions.join("・") };
};
const WHY = { unverified: "E-PAY-002", down: "E-PAY-006" } as const;

export function BillingSetupScreen() {
  const billing = useBilling();
  const plans = usePlans();
  // 確定の後の読み直しが落ちても、出ている画面は替えない
  const failed = [billing, plans].filter((q) => q.isError && !q.data);
  if (failed.length) {
    const forbidden = failed.some(
      (q) => (q.error instanceof BillingReadError || q.error instanceof PlansReadError) && q.error.forbidden,
    );
    return (
      <PageBody labelledBy={forbidden ? "noaccess" : "billing-setup-error"}>
        {forbidden ? (
          <NoAccess acts={[null, "/tickets"]} />
        ) : (
          <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => failed.forEach((q) => void q.refetch())]} />
        )}
      </PageBody>
    );
  }
  if (!billing.data || !plans.data) return <PageLoading />;
  return <SetupFlow first={billing.data} plans={plans.data.plans} />;
}

/** 開いた時の答えを最初の値にする（確定の後に読み直しても、流れの途中の値は替えない） */
function SetupFlow({ first, plans }: { first: BillingIn; plans: PlanIn[] }) {
  const qc = useQueryClient();
  const [start] = useState(() => ({ billing: first, plans, now: Date.now() }));
  const { payment } = start.billing;
  const [step, setStep] = useState<BillingStep>("choose");
  const [plan, setPlan] = useState(() => firstPlan(start.plans));
  const [method, setMethod] = useState<BillingMethod>(payment.card_ready ? "card" : "invoice");
  const [name, setName] = useState("");
  const [cardErrs, setCardErrs] = useState<CardErrors>({});
  const [look, setLook] = useState<CardLook>("edit");
  const [problem, setProblem] = useState<CardProblem | undefined>(undefined);
  const [card, setCard] = useState<EnteredCard | null>(null);
  const [contact, setContact] = useState<ContactIn>(start.billing.contact);
  const [contactErrs, setContactErrs] = useState<ContactErrors>({});
  const [alert, setAlert] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [stepUp, setStepUp] = useState(false);
  const [retried, setRetried] = useState<Retried | undefined>(undefined);
  const sending = useRef(false);
  const commit = useCommit();
  const slots = useCardSlots(
    step === "pay" && method === "card" && look !== "ok",
    payment.publishable_key,
    look === "busy",
  );

  const chosen = start.plans.find((p) => p.plan_key === plan);
  const current = start.plans.find((p) => p.current);
  const values: CardValues = { ...EMPTY_CARD, name };

  const stopCard = (p: CardProblem | undefined) => {
    setProblem(p);
    setLook("declined");
  };
  const onCardSubmit = async (): Promise<void> => {
    if (sending.current) return;
    if (slots.broken || !slots.embed) return window.location.reload();
    const errors: CardErrors = { ...slots.check(), ...(name.trim() ? {} : { name: "名義を入れてください" }) };
    setCardErrs(errors);
    if (Object.keys(errors).length > 0) return setLook("edit");
    sending.current = true;
    setLook("busy");
    try {
      const r = await call("startCardSetup", { screenId: SCREEN });
      if (!r.ok) return stopCard(problemOf(r.code === "E-PAY-007" ? r.code : WHY.down));
      const got = await enterCard(
        slots.embed,
        (r.data as unknown as { client_secret: string }).client_secret,
        name.trim(),
      );
      if (!got.ok) return stopCard(got.why === "declined" ? undefined : problemOf(WHY[got.why]));
      setCard(got.card);
      setLook("ok");
    } catch {
      stopCard(problemOf(WHY.down));
    } finally {
      sending.current = false;
    }
  };

  const onToConfirm = (): void => {
    setAlert(undefined);
    if (method === "invoice") {
      const checked = contactErrors(contact);
      setContactErrs(checked.errors);
      if (Object.keys(checked.errors).length > 0) return;
      setContact(checked.values);
    } else if (look !== "ok" || !card) return;
    setStep("confirm");
  };

  const onDone = async (): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setAlert(undefined);
    const r = await commit({
      method,
      setupId: card?.setupId ?? null,
      contact,
      onCard: payment.method === "card",
      planKey: plan,
      currentPlan: current?.plan_key ?? "",
    });
    sending.current = false;
    setBusy(false);
    if (r.kind === "step_up") return setStepUp(true);
    if (r.kind === "fields") {
      setContactErrs(r.fields);
      return setStep("pay");
    }
    if (r.kind === "failed") return setAlert(r.text);
    setRetried(r.retried);
    setStep("done");
    await Promise.all([BILLING_KEY, PLANS_KEY].map((queryKey) => qc.invalidateQueries({ queryKey })));
  };

  const broken = slots.broken && look !== "busy";
  return (
    <>
      <BillingSetupView
        brand={`Kaname ・ ${start.billing.contact.company}`}
        lead={LEAD}
        plans={planChoices(start.plans)}
        next={NEXT}
        settings={SETTINGS}
        cardReady={payment.card_ready}
        when={whenText(payment.charge_day)}
        step={step}
        plan={plan}
        method={method}
        card={values}
        cardErrors={openErrors(cardErrs, slots.seen, name)}
        cardLook={broken ? "declined" : look}
        contact={contact}
        contactErrors={contactErrs}
        cardSlots={slots.slots}
        cardWaiting={slots.waiting}
        {...(card
          ? { cardSummary: { brand: brandText(card.brand), last4: card.last4, expiry: card.expiry, name: name.trim() } }
          : {})}
        {...(broken ? { cardProblem: FIELDS_DOWN } : problem ? { cardProblem: problem } : {})}
        {...(alert ? { alert } : {})}
        busy={busy}
        facts={factsOf({ plan: chosen, method, card, contact, now: start.now, ...(retried ? { retried } : {}) })}
        onPlan={setPlan}
        onMethod={setMethod}
        onNext={() => setStep("pay")}
        onBack={() => {
          if (sending.current) return;
          setAlert(undefined);
          setStep(step === "confirm" ? "pay" : "choose");
        }}
        onCard={(v) => setName(v.name)}
        onCardSubmit={() => void onCardSubmit()}
        onCardReset={() => {
          setCard(null);
          setCardErrs({});
          setProblem(undefined);
          setLook("edit");
        }}
        onToInvoice={() => {
          setMethod("invoice");
          setProblem(undefined);
          setLook("edit");
        }}
        onContact={(field, value) => {
          setContact((c) => ({ ...c, [field]: value }));
          setContactErrs((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== field)));
        }}
        onToConfirm={onToConfirm}
        onDone={() => void onDone()}
      />
      <StepUp
        open={stepUp}
        reason={STEP_UP_REASON}
        screenId={SCREEN}
        onDone={() => {
          setStepUp(false);
          void onDone();
        }}
        onCancel={() => setStepUp(false)}
      />
    </>
  );
}

/** 出している誤りのうち、打ち直して正しくなった欄の分を消す */
function openErrors(
  errors: CardErrors,
  seen: Readonly<Record<"number" | "expiry" | "cvc", { complete: boolean }>>,
  name: string,
): CardErrors {
  return Object.fromEntries(
    Object.entries(errors).filter(([k]) => (k === "name" ? !name.trim() : !seen[k as keyof typeof seen]?.complete)),
  );
}
