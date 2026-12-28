"use client";
// 支払い方法を登録する の 2 段目（K-2010）。見た目だけ（値と口は props だけ）。
//   カード：この画面の中に Kaname の欄でカードを入れる（card-fields.tsx）。見え方は 5 つ
//     edit＝入れている（何も入れていない・入力の誤りは欄の下の字）／busy＝登録中／declined＝カード会社に断られた（やり直せる）／ok＝登録できた。
//   請求書払い：カードは要らない。請求書の宛先（会社名・宛名・メール）を確かめる。欄と確かめ方は本体の「請求先を変える」（features/F12/billing・K-960）と同じ
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, CreditCard, FileText } from "lucide-react";
import { Button, Callout, PageBody, PageHeader, TextField } from "@/components/k";
import { KV, Note, Stack } from "@/features/V2/parts";
import { CardFields, cardName, cardSummary } from "./card-fields";
import { type CardErrors, type CardSummary, type CardValues, type SecretSlots } from "./card-fields";

export type CardLook = "edit" | "busy" | "declined" | "ok";
/** 請求書の宛先（本体の請求先 ContactIn と同じ 3 欄） */
export interface BillingContact {
  company: string;
  attn: string;
  email: string;
}
export type ContactErrors = Partial<Record<keyof BillingContact, string>>;

/** 段の箱：題の帯（h1）と中身。どの段も同じ形（views.tsx の 1・3 段目と登録できた後も使う） */
export function StepBody({
  titleId,
  title,
  sub,
  children,
}: {
  titleId: string;
  title: string;
  sub: string;
  children: ReactNode;
}) {
  return (
    <PageBody labelledBy={titleId}>
      <PageHeader id={titleId} title={title} sub={sub} />
      <Stack>{children}</Stack>
    </PageBody>
  );
}

export function Back({ onBack, disabled = false }: { onBack: () => void; disabled?: boolean }) {
  return (
    <Button size="lg" variant="outlined" icon={<ArrowLeft size={16} />} disabled={disabled} onClick={onBack}>
      戻る
    </Button>
  );
}

/** カードを登録できなかった理由（題と本文） */
export interface CardProblem {
  title: string;
  body: string;
}
const DECLINED: CardProblem = {
  title: "カード会社に断られました",
  body: "カード会社が承認しませんでした。Kaname にはカード番号は残っていません。番号を確かめるか、別のカードを入れて、もう一度登録してください。請求書払いに切り替えることもできます。",
};

export interface CardStepProps {
  titleId: string;
  look: CardLook;
  values: CardValues;
  errors: CardErrors;
  /** 本体だけ：番号・期限・コードの欄に入れる埋め込みの部品の箱 */
  slots?: SecretSlots | undefined;
  /** 本体だけ：登録できたカードの見せ方（決済の会社の答え）。無ければ欄の値から作る（下絵） */
  summary?: CardSummary | undefined;
  /** 本体だけ：断られた・つながらなかった理由の字（無ければ、カード会社に断られた時の字） */
  problem?: CardProblem | undefined;
  /** 欄の用意ができるまで押せない */
  waiting?: boolean;
  onChange: (values: CardValues) => void;
  onSubmit: () => void;
  onReset: () => void;
  onToInvoice: () => void;
  onNext: () => void;
  onBack: () => void;
}

/** 登録できたカード：番号は出さず、ブランドと下 4 桁だけ */
function CardOk({ p }: { p: CardStepProps }) {
  const s = p.summary ?? cardSummary(p.values);
  return (
    <StepBody titleId={p.titleId} title="カードを登録する" sub="カードを登録できました。次の段で内容を確かめます。">
      <Callout title="カードを登録できました">まだ請求は始まりません。次の段で「確定する」を押すと登録します。</Callout>
      <KV
        items={[
          { k: "カード", v: cardName(s) },
          { k: "有効期限", v: s.expiry },
          { k: "名義", v: s.name },
        ]}
      />
      <div className="k-v2bs-acts">
        <Button size="lg" icon={<ArrowRight size={16} />} onClick={p.onNext}>
          確認へ進む
        </Button>
        <Button size="lg" variant="outlined" icon={<CreditCard size={16} />} onClick={p.onReset}>
          別のカードにする
        </Button>
        <Back onBack={p.onBack} />
      </div>
    </StepBody>
  );
}

export function CardStep(p: CardStepProps) {
  if (p.look === "ok") return <CardOk p={p} />;
  const busy = p.look === "busy";
  const declined = p.look === "declined";
  return (
    <StepBody
      titleId={p.titleId}
      title="カードを登録する"
      sub="カードはこの画面の中で入れます。カード番号は Kaname を通りません。"
    >
      {declined ? (
        <Callout tone="warn" title={(p.problem ?? DECLINED).title}>
          {(p.problem ?? DECLINED).body}
        </Callout>
      ) : null}
      <CardFields values={p.values} errors={p.errors} disabled={busy} slots={p.slots} onChange={p.onChange} />
      <div className="k-v2bs-acts">
        <Button
          size="lg"
          icon={<CreditCard size={16} />}
          loading={busy}
          disabled={p.waiting ?? false}
          onClick={p.onSubmit}
        >
          {busy ? "登録しています" : declined ? "もう一度登録する" : "カードを登録する"}
        </Button>
        {declined ? (
          <Button size="lg" variant="outlined" icon={<FileText size={16} />} onClick={p.onToInvoice}>
            請求書払いにする
          </Button>
        ) : null}
        <Back onBack={p.onBack} disabled={busy} />
      </div>
      <Note>
        {busy
          ? "カード会社に確かめています。このままお待ちください。"
          : "登録すると、次の段で内容を確かめられます。まだ請求は始まりません。"}
      </Note>
    </StepBody>
  );
}

export interface InvoiceStepProps {
  titleId: string;
  contact: BillingContact;
  errors: ContactErrors;
  onChange: (field: keyof BillingContact, value: string) => void;
  onNext: () => void;
  onBack: () => void;
}

export function InvoiceStep(p: InvoiceStepProps) {
  const bind = (field: keyof BillingContact) => ({
    name: `invoice-${field}`,
    size: "lg" as const,
    required: true,
    value: p.contact[field],
    error: p.errors[field],
    onChange: (e: { target: { value: string } }) => p.onChange(field, e.target.value),
  });
  return (
    <StepBody
      titleId={p.titleId}
      title="請求書の宛先を確かめる"
      sub="カードの登録は要りません。毎月、この宛先へ請求書をメールで送ります。"
    >
      <div className="k-v2bs-form">
        <TextField label="会社名" autoComplete="organization" {...bind("company")} />
        <TextField label="宛名" hint="請求書に書く部署か担当の人" {...bind("attn")} />
        <TextField label="メール" hint="請求書の届け先" type="email" autoComplete="email" {...bind("email")} />
      </div>
      <div className="k-v2bs-acts">
        <Button size="lg" icon={<ArrowRight size={16} />} onClick={p.onNext}>
          確認へ進む
        </Button>
        <Back onBack={p.onBack} />
      </div>
      <Note>振込で払うと、運営が入金を記録します。宛先は、登録した後も「請求書」の画面で変えられます。</Note>
    </StepBody>
  );
}
