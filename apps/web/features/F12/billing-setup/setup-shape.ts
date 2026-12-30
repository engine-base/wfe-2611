// 支払い方法を登録する（K-2043）：口の答え（listWorkspacePlans・getBilling）→ 部品 BillingSetupView の値。純粋な関数だけ（単体の試験 apps/web/test/k2043-payment-shape.test.ts）。
//   プランの数・名前・値段・日は口の答えのまま（ここに書かない）
import { yen, type ContactIn } from "../billing/billing-shape";
import { limitText, type PlanIn } from "../billing/plan-shape";
import { brandText } from "../billing/payment-shape";
import type { EmbedChange, EmbedField, EnteredCard } from "./card-embed";

export const LEAD =
  "プランと支払い方法を選びます。毎月自動で請求します。請求書と支払い方法の変更は「プランと支払い」でできます。";

export interface PlanChoiceRow {
  id: string;
  name: string;
  price: string;
  note: string;
  recommended: boolean;
}
const priceText = (p: PlanIn): string => (p.price_monthly > 0 ? `${yen(p.price_monthly)} ／月` : yen(0));

/** 選べるプラン：いまのプランと、変えられるプラン（口の並びのまま） */
export function planChoices(plans: readonly PlanIn[]): PlanChoiceRow[] {
  return plans
    .filter((p) => p.current || p.can_choose)
    .map((p) => ({
      id: p.plan_key,
      name: p.name,
      price: priceText(p),
      note: `${p.current ? "いまのプラン。" : ""}${limitText(p.member_limit)}${p.price_monthly > 0 ? "。税別" : ""}${p.summary ? `。${p.summary}` : ""}`,
      recommended: p.recommended,
    }));
}

/** 最初に選んでおくプラン：払っているプランが在ればそれ、無料なら運営のおすすめ */
export function firstPlan(plans: readonly PlanIn[]): string {
  const can = plans.filter((p) => p.current || p.can_choose);
  const now = can.find((p) => p.current);
  if (now && now.price_monthly > 0) return now.plan_key;
  return (can.find((p) => p.recommended) ?? now ?? can[0])?.plan_key ?? "";
}

const slash = (d: string): string => {
  const [y, m, day] = d.split("-");
  return `${y}/${Number(m)}/${Number(day)}`;
};
/** 日本時間の来月 1 日（YYYY/M/1） */
export function nextFirst(now: number): string {
  const jst = new Date(now + 9 * 3_600_000);
  const next = new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth() + 1, 1));
  return `${next.getUTCFullYear()}/${next.getUTCMonth() + 1}/1`;
}

/** 次の請求日の字。無料なら請求は無い・上げるなら今月の残りの分も一緒に・下げるなら変わる日 */
export function nextBill(p: PlanIn, now: number): string {
  if (!p.current && p.upgrade)
    return `${slash(p.upgrade.invoice_on)}（今月の残り ${p.upgrade.days} 日分 ${yen(p.upgrade.amount)} も一緒に）`;
  if (!p.current) return `${slash(p.effective_from)} からこのプランに変わります`;
  return p.price_monthly > 0 ? nextFirst(now) : "無料のプランの間は、請求はありません";
}

export interface FactsInput {
  plan: PlanIn | undefined;
  method: "card" | "invoice";
  card: EnteredCard | null;
  contact: ContactIn;
  now: number;
  /** 引き落とせていなかった請求書を、新しいカードでやり直した数（確定の後） */
  retried?: { charged: number; failed: number };
}
export function factsOf(i: FactsInput): { k: string; v: string }[] {
  const { plan, card, contact, retried } = i;
  const pay =
    i.method === "card"
      ? [
          {
            k: "支払い方法",
            v: card ? `カード ${brandText(card.brand)} ···· ${card.last4}（有効期限 ${card.expiry}）` : "カード",
          },
        ]
      : [
          { k: "支払い方法", v: "請求書払い（振込）" },
          { k: "請求書の宛先", v: `${contact.company} ${contact.attn} ・ ${contact.email}` },
        ];
  return [
    { k: "プラン", v: plan?.name ?? "" },
    { k: "金額", v: plan ? `${priceText(plan)}${plan.price_monthly > 0 ? "（税別）" : ""}` : "" },
    ...pay,
    { k: "次の請求日", v: plan ? nextBill(plan, i.now) : "" },
    ...(retried && retried.charged > 0
      ? [{ k: "前の請求", v: `${retried.charged} 件を、このカードでもう一度引き落としています` }]
      : []),
    ...(retried && retried.failed > 0
      ? [
          {
            k: "引き落とせなかった請求",
            v: `${retried.failed} 件は、このカードでも引き落とせませんでした。別のカードにするか、請求書払いに変えてください`,
          },
        ]
      : []),
  ];
}

const EMPTY: Record<EmbedField, string> = {
  number: "カード番号を入れてください",
  expiry: "有効期限を入れてください",
  cvc: "セキュリティコードを入れてください",
};
const WRONG: Record<EmbedField, string> = {
  number: "カード番号が違います",
  expiry: "有効期限が違います",
  cvc: "セキュリティコードが違います",
};
const SHORT: Record<EmbedField, string> = {
  number: "カード番号の桁が足りません",
  expiry: "有効期限は 月/年 の形で入れてください（例 12/28）",
  cvc: "セキュリティコードは 3 桁か 4 桁の数字です",
};
/** 欄の誤りの字（決済の会社の部品の答えの符丁から。生の文は出さない） */
export function fieldError(f: EmbedField, c: EmbedChange): string | undefined {
  if (c.error) {
    if (c.error.code?.includes("past")) return "有効期限が切れています";
    return c.error.code?.startsWith("incomplete") ? SHORT[f] : WRONG[f];
  }
  if (c.empty) return EMPTY[f];
  return c.complete ? undefined : SHORT[f];
}
