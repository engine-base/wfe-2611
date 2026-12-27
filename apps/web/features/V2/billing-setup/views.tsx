"use client";
// 支払い方法を登録する（K-2010・billing-setup・/billing-setup）。見た目だけの部品（値と口は props だけ・自分では何も持たない・口を呼ばない）。
//   段は 3 つ：1 プランを選ぶ → 2 カードを登録（請求書払いなら 請求書の宛先）→ 3 確認 →「確定する」で登録できた。
//   いまの段・選んだプラン・支払い方法・欄の値は入れ物 flow.tsx が持つ（決める人 2026-12-27：押したら次の段へ実際に進む）。
//   カードの欄は外の決済の画面へ飛ばさず、この画面の中に Kaname の欄で置く（card-fields.tsx＝差し替え口 1 か所。番号は Kaname を通らない）。
//   利用者に見せる字に決済の会社の名前を書かない（決める人 2026-12-27）。
//   外枠なしの画面（ログインの外と同じ細い箱）。地の色は画面いっぱいに同じ色。進みは棒（Meter）と手順の字
import { ArrowRight, Check, CreditCard, FileText } from "lucide-react";
import { Badge, Button, Radio, RadioGroup } from "@/components/k";
import { Center, KV, Meter, Note, Stack, Steps } from "@/features/V2/parts";
import { type CardErrors, type CardValues } from "./card-fields";
import { Back, CardStep, InvoiceStep, StepBody } from "./pay-views";
import { type BillingContact, type CardLook, type ContactErrors } from "./pay-views";
import "./billing-setup.css";

export type { BillingContact, CardLook, ContactErrors } from "./pay-views";
export type BillingMethod = "card" | "invoice";
/** いまの段：choose＝1 プランを選ぶ・pay＝2 カードを登録／請求書の宛先・confirm＝3 確認・done＝登録できた */
export type BillingStep = "choose" | "pay" | "confirm" | "done";
export interface BillingPlan {
  id: string;
  name: string;
  price: string;
  note: string;
  /** 運営がおすすめにしたプラン（札「おすすめ」を付け、最初から選んでおく。真は 1 つだけ） */
  recommended: boolean;
}
export interface BillingLink {
  /** 行き先。画面がまだ無ければ null（押せない形で名前だけ出す） */
  href: string | null;
  label: string;
}
/** 流れの中で変わる値（入れ物 flow.tsx が持つ。状態の入口は、この最初の値を変えた物） */
export interface BillingSetupValues {
  step: BillingStep;
  /** 選んでいる plan の id */
  plan: string;
  method: BillingMethod;
  card: CardValues;
  cardErrors: CardErrors;
  cardLook: CardLook;
  contact: BillingContact;
  contactErrors: ContactErrors;
}
/** 流れの中で変わらない値（製品名と会社名・1 段目の 1 行・選べるプラン・登録できた後の行き先） */
export interface BillingSetupFixed {
  /** 箱の上の小さい字（製品名と会社名） */
  brand: string;
  /** 1 段目の見出しの下の 1 行 */
  lead: string;
  plans: readonly BillingPlan[];
  /** 登録できた後の主の行き先（PC をつなぐ） */
  next: BillingLink;
  /** 登録できた後に本体の「プランと支払い」へ戻る入口 */
  settings: BillingLink;
}
export interface BillingSetupViewProps extends BillingSetupValues, BillingSetupFixed {
  /** 確認と登録できた後に出す名前と値（プラン・金額・支払い方法・次の請求日） */
  facts: readonly { k: string; v: string }[];
  onPlan: (id: string) => void;
  onMethod: (method: BillingMethod) => void;
  /** 1 段目の主ボタン */
  onNext: () => void;
  /** 前の段へ戻る */
  onBack: () => void;
  onCard: (values: CardValues) => void;
  onCardSubmit: () => void;
  /** 登録できたカードをやめて、別のカードを入れ直す */
  onCardReset: () => void;
  /** カードが通らなかった後に、請求書払いへ切り替える */
  onToInvoice: () => void;
  onContact: (field: keyof BillingContact, value: string) => void;
  /** 2 段目から確認へ（請求書払いは宛先を確かめてから） */
  onToConfirm: () => void;
  /** 3 段目の「確定する」 */
  onDone: () => void;
}

const TITLE_ID = "billing-setup-title";
const CARD_STEPS = ["プランを選ぶ", "カードを登録", "確認"] as const;
const INVOICE_STEPS = ["プランを選ぶ", "請求書の宛先", "確認"] as const;
const STEP_AT: Record<BillingStep, number> = { choose: 0, pay: 1, confirm: 2, done: 3 };

function Choose({ p }: { p: BillingSetupViewProps }) {
  const card = p.method === "card";
  return (
    <StepBody titleId={TITLE_ID} title="支払い方法を登録する" sub={p.lead}>
      <RadioGroup legend="プラン" name="plan" value={p.plan} onValueChange={p.onPlan} className="k-v2-choices">
        {p.plans.map((pl) => (
          <Radio key={pl.id} value={pl.id} description={pl.note}>
            {pl.name} ・ {pl.price}
            {pl.recommended ? (
              <>
                {" "}
                <Badge tone="success">おすすめ</Badge>
              </>
            ) : null}
          </Radio>
        ))}
      </RadioGroup>
      <RadioGroup
        legend="支払い方法"
        name="method"
        value={p.method}
        className="k-v2-choices"
        onValueChange={(v) => p.onMethod(v === "invoice" ? "invoice" : "card")}
      >
        <Radio value="card" description="次の段で、この画面の中でカードを入れます。カード番号は Kaname を通りません">
          カード
        </Radio>
        <Radio value="invoice" description="毎月の請求書を受け取り、振込で払います。運営が入金を記録します">
          請求書払い
        </Radio>
      </RadioGroup>
      <div className="k-v2bs-acts">
        <Button size="lg" icon={card ? <CreditCard size={16} /> : <FileText size={16} />} onClick={p.onNext}>
          {card ? "カードの登録へ進む" : "請求書の宛先へ進む"}
        </Button>
      </div>
      <Note>
        {card
          ? "次の段でカードを入れ、最後に内容を確かめてから登録します。まだ請求は始まりません。"
          : "カードの登録は要りません。次の段で請求書の宛先を確かめ、最後に内容を確かめてから登録します。"}
      </Note>
    </StepBody>
  );
}

function ConfirmStep({ p }: { p: BillingSetupViewProps }) {
  return (
    <StepBody titleId={TITLE_ID} title="内容を確かめる" sub="「確定する」を押すと、この内容で登録します。">
      <KV items={p.facts} />
      <div className="k-v2bs-acts">
        <Button size="lg" icon={<Check size={16} />} onClick={p.onDone}>
          確定する
        </Button>
        <Back onBack={p.onBack} />
      </div>
      <Note>プランと支払い方法は、登録した後も「プランと支払い」で変えられます。</Note>
    </StepBody>
  );
}

/** 登録できた後の行き先。画面がまだ無い行き先は、押せない形で名前だけ出す */
function LinkAct({ to, primary = false }: { to: BillingLink; primary?: boolean }) {
  if (!to.href) return <Note>{`${to.label}（準備中）`}</Note>;
  return (
    <a className="k-btn" data-variant={primary ? "primary" : "outlined"} data-size="lg" href={to.href}>
      {primary ? (
        <span aria-hidden="true">
          <ArrowRight size={16} />
        </span>
      ) : null}
      {to.label}
    </a>
  );
}

function Done({ p }: { p: BillingSetupViewProps }) {
  const card = p.method === "card";
  return (
    <StepBody
      titleId={TITLE_ID}
      title={card ? "決済が完了しました" : "請求書払いにしました"}
      sub={
        card
          ? "毎月 1 日に、登録したカードから引き落とします。"
          : "毎月 1 日に請求書が届きます。振込で払うと、運営が入金を記録します。"
      }
    >
      <KV items={p.facts} />
      <div className="k-v2bs-acts">
        <LinkAct to={p.next} primary />
        <LinkAct to={p.settings} />
      </div>
    </StepBody>
  );
}

function Pay({ p }: { p: BillingSetupViewProps }) {
  if (p.method === "invoice")
    return (
      <InvoiceStep
        titleId={TITLE_ID}
        contact={p.contact}
        errors={p.contactErrors}
        onChange={p.onContact}
        onNext={p.onToConfirm}
        onBack={p.onBack}
      />
    );
  return (
    <CardStep
      titleId={TITLE_ID}
      look={p.cardLook}
      values={p.card}
      errors={p.cardErrors}
      onChange={p.onCard}
      onSubmit={p.onCardSubmit}
      onReset={p.onCardReset}
      onToInvoice={p.onToInvoice}
      onNext={p.onToConfirm}
      onBack={p.onBack}
    />
  );
}

export function BillingSetupView(p: BillingSetupViewProps) {
  const steps = p.method === "card" ? CARD_STEPS : INVOICE_STEPS;
  const now = STEP_AT[p.step];
  // 進みの棒：いまの手順までを塗る（全部済んだら端まで）
  const at = Math.min(now + 1, steps.length);
  return (
    <div className="k-root k-v2bs-page">
      <Center>
        <Stack gap="sm">
          <Note>{p.brand}</Note>
          <Meter label="登録の進み" value={at} max={steps.length} text={`${at} / ${steps.length}`} />
          <Steps items={steps} now={now} />
        </Stack>
        <div className="k-v2bs-box">
          {p.step === "choose" ? (
            <Choose p={p} />
          ) : p.step === "pay" ? (
            <Pay p={p} />
          ) : p.step === "confirm" ? (
            <ConfirmStep p={p} />
          ) : (
            <Done p={p} />
          )}
        </div>
      </Center>
    </div>
  );
}
