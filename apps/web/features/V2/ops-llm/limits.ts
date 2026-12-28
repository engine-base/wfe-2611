// 運営：AI の動かし方と使用量 の上限の計算（K-2012）。状態を持たない（入れ物 flow.tsx が呼び、views.tsx は出来た行を描くだけ）。
//   会社ごとの上限＝この画面で個別に変えた値が在ればそれ、無ければ会社のプランの上限（運営の プラン の画面で決めた値）。
//   上限が変わると、棒の右の字・超過・従量の請求・「従量に切り替わった会社」の知らせがその場で替わる
import { limitChangeText, limitReasonText, type LimitChange } from "./limit-change";
import type { CostRow, LimitHistoryItem, MeteredNotice, PermitRow, PermitStatus, PlanLimit, UsageMeter } from "./views";

/** 会社の 1 行の元の値（上限は持たない。プランの鍵と今月使った量だけ） */
export interface LlmCompany {
  id: string;
  company: string;
  /** プランの鍵（features/V2/plans-sample.ts の key） */
  planKey: string;
  /** プランの名前（本物の口の値。無ければプランの並びから鍵で引く） */
  planName?: string;
  route: string;
  routeClosed: string;
  status: PermitStatus;
  /** 許可した日（allowed のとき） */
  since?: string;
  /** 今月、運営のキーで使った量（万）。運営のキーを使っていなければ null */
  used: number | null;
  /** 上限に届いた時に、会社側で先に伝えた自分のAIの名前（居なければ null） */
  toldBy: string | null;
  /** その会社のプランの、超過 1 万あたりの従量の値段（円）。在れば costRows の値段より先に使う。null＝値段がまだ無い */
  meteredYenPerMan?: number | null;
  /** 今月の使用が上限に届いたか（本物の口はトークンの数で決める）。無ければ 万の数で比べる */
  reached?: boolean;
  /** プランの知らせる %（棒を黄にする境）。null・無しは黄にしない */
  warnPercent?: number | null;
}

/** 本人確認の小窓の「何の前の確かめか」（下絵の入れ物と本物の入れ物が同じ字を読む） */
export const CONFIRM_REASON = {
  save: "上限を変える前に、本人か確かめます",
  reset: "上限をプランの値に戻す前に、本人か確かめます",
} as const;

/** 会社ごとに個別に変えた上限（会社の id → 万）。無い会社はプランの値 */
export type LimitOverrides = Readonly<Record<string, number>>;

/** 小窓に入れられる上限のいちばん大きい値（万） */
export const LIMIT_MAX = 99999;
export const LIMIT_ERROR = `1 〜 ${LIMIT_MAX.toLocaleString("ja-JP")} の整数で入れてください`;

/** プランの上限（万）。プランに上限が無ければ null */
export function planLimitOf(plans: readonly PlanLimit[], planKey: string): number | null {
  return plans.find((p) => p.key === planKey)?.limit ?? null;
}

/** 会社のいまの上限（個別の値が先・無ければプランの値） */
export function limitOf(plans: readonly PlanLimit[], overrides: LimitOverrides, c: LlmCompany): number | null {
  return overrides[c.id] ?? planLimitOf(plans, c.planKey);
}

/** 入れた字を上限の数に（全角の数字は半角に直す）。1 以上の整数でなければ null */
export function parseLimit(value: string): number | null {
  const v = value.normalize("NFKC").replaceAll(",", "").trim();
  if (!/^[1-9][0-9]*$/.test(v)) return null;
  const n = Number(v);
  return n <= LIMIT_MAX ? n : null;
}

/** 個別の上限を 1 社ぶん替えた新しい並び。limit が null ならその会社の個別の値を外す（プランの値に戻す） */
export function withLimit(overrides: LimitOverrides, id: string, limit: number | null): LimitOverrides {
  const rest = Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== id));
  return limit === null ? rest : { ...rest, [id]: limit };
}

function meterOf(c: LlmCompany, used: number, limit: number, custom: boolean, text: string): UsageMeter {
  return { used, limit, text, custom, warnPercent: c.warnPercent ?? null };
}

/** 許可の表の行（今月の使用量の棒に、いまの上限と「個別」の印を入れる） */
export function permitRows(
  companies: readonly LlmCompany[],
  plans: readonly PlanLimit[],
  overrides: LimitOverrides,
): PermitRow[] {
  return companies.map((c) => {
    const limit = limitOf(plans, overrides, c);
    const row = {
      id: c.id,
      company: c.company,
      plan: c.planName ?? plans.find((p) => p.key === c.planKey)?.name ?? c.planKey,
      route: c.route,
      routeClosed: c.routeClosed,
      status: c.status,
      usage:
        c.used === null || limit === null
          ? null
          : meterOf(c, c.used, limit, c.id in overrides, `${c.used} / ${limit} 万`),
    };
    return c.since ? { ...row, since: c.since } : row;
  });
}

/** 超過の従量の請求の字。値段がまだ無ければ金額を書かない */
function meteredText(over: number, yen: number | null, billOn: string): string {
  return yen === null
    ? `従量・${billOn} の請求書へ`
    : `従量 ${(over * yen).toLocaleString("ja-JP")} 円・${billOn} の請求書へ`;
}

/** 費用の表の行（運営のキーを使っている会社だけ）。yenPerMan＝超過 1 万あたりの従量の値段（円。会社の行が値段を持てばそれが先）・
 *  billOn＝超過を載せる請求書の日（例「1/1」） */
export function costRows(
  companies: readonly LlmCompany[],
  plans: readonly PlanLimit[],
  overrides: LimitOverrides,
  yenPerMan: number | null,
  billOn = "1/1",
): CostRow[] {
  return companies.flatMap((c) => {
    const limit = limitOf(plans, overrides, c);
    if (c.used === null || limit === null) return [];
    const over = Math.max(0, c.used - limit);
    const yen = c.meteredYenPerMan === undefined ? yenPerMan : c.meteredYenPerMan;
    return [
      {
        id: c.id,
        company: c.company,
        usage: meterOf(c, c.used, limit, c.id in overrides, `${c.used} 万 / ${limit} 万`),
        over: over > 0 ? `${over} 万` : "0",
        metered: over > 0 ? meteredText(over, yen, billOn) : null,
      },
    ];
  });
}

/** 今月、上限に届いて従量に切り替わった会社（いまの上限で見る） */
export function meteredNotices(
  companies: readonly LlmCompany[],
  plans: readonly PlanLimit[],
  overrides: LimitOverrides,
): MeteredNotice[] {
  return companies.flatMap((c) => {
    const limit = limitOf(plans, overrides, c);
    if (c.used === null || limit === null || !(c.reached ?? c.used > limit)) return [];
    return [{ companyId: c.id, company: c.company, toldBy: c.toldBy }];
  });
}

/** 1 社の上限の変更の履歴（新しい順・本体の運営の記録の並び Feed に渡す形）。
 *  行の下の小さい字に、書いた理由（本体の 1 社の「記録」と同じ「理由：…」）。
 *  同じ分に同じ人が続けて変えた物は 1 行にまとめ、前の物を理由と一緒にその後ろに並べる（並びの鍵が「いつ＋誰」のため） */
export function historyItems(changes: readonly LimitChange[], companyId: string): LimitHistoryItem[] {
  const mine = changes.filter((c) => c.companyId === companyId);
  const heads = mine.filter((c, i) => mine.findIndex((x) => x.at === c.at && x.who === c.who) === i);
  return heads.map((head) => {
    const older = mine.filter((c) => c !== head && c.at === head.at && c.who === head.who);
    const reason = `理由：${limitReasonText(head)}`;
    const before = older.map((c) => `${limitChangeText(c)}（理由：${limitReasonText(c)}）`).join("／");
    return {
      at: head.at,
      who: head.who,
      text: `が ${limitChangeText(head)}`,
      detail: older.length > 0 ? `${reason}／その前：${before}` : reason,
    };
  });
}
