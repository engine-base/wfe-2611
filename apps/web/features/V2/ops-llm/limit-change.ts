// 運営：会社ごとの AI の使用量の上限を変えた記録の 1 行の形と言い方（K-2012・決める人 2026-12-27）。状態を持たない。
//   上限を変える頁（ops-llm）の履歴と、運営の記録の頁（ops-audit）の行が、同じ形・同じ言い方を使う。置き場は limit-log.ts

/** 上限を変えた記録の 1 行（誰が・いつ・どの会社の上限を・いくつからいくつに・理由） */
export interface LimitChange {
  id: string;
  /** いつ（例「12/27 15:05」） */
  at: string;
  /** 運営の誰が */
  who: string;
  companyId: string;
  company: string;
  /** 変える前の上限（万） */
  from: number;
  /** 変えた後の上限（万） */
  to: number;
  /** プランの値に戻した（個別の値を外した） */
  reset: boolean;
  /** 小窓に書いた理由（必須。理由の欄が無かった頃の記録は空） */
  reason: string;
}

/** 理由の欄が無かった頃の記録の、理由の所に出す字 */
export const NO_REASON = "—";

/** 記録の「理由」の字（運営の記録の理由の列に、書いたまま出す） */
export function limitReasonText(c: LimitChange): string {
  return c.reason === "" ? NO_REASON : c.reason;
}

/** 記録の「何をした」の字（運営の記録の行と、この画面の履歴で同じ言い方） */
export function limitChangeText(c: Pick<LimitChange, "from" | "to" | "reset">): string {
  return c.reset
    ? `AI の使用量の上限をプランの値に戻した（${c.from} 万 → ${c.to} 万）`
    : `AI の使用量の上限を変えた（${c.from} 万 → ${c.to} 万）`;
}

/** いまの時刻を記録の字に（例「12/27 15:05」） */
export function stampOf(d: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
