// 運営：AI の動かし方と使用量の仮の値（K-2012）。つじつま：許可 2 社の使用量の和＝提供者 3 社のトークン相当の和（いつも 62+88=150 万・従量 62+131=193 万）。従量は 1 万あたり 300 円
//   会社の行は上限を持たない（プランの鍵と今月使った量だけ）。上限はプランの見本の並び（features/V2/plans-sample.ts の PLAN_DEFS の欄 llmLimit）から引き、
//   この画面で個別に変えた会社だけ、入れ物（flow.tsx）が持つ個別の値が勝つ
import { PLAN_DEFS } from "@/features/V2/plans-sample";
import type { LimitChange } from "./limit-change";
import type { LimitOverrides, LlmCompany } from "./limits";
import type { PlanLimit, ProviderUsageRow } from "./views";

/** プランごとの、運営のキーの月の上限（万）。プランの見本（plans-sample.ts の PlanDef の欄 llmLimit）をそのまま読む
 *  （プランが増えると 1 行増える。上限を決めていないプランは出さない） */
export const PLAN_LIMITS: readonly PlanLimit[] = PLAN_DEFS.flatMap((d) =>
  d.llmLimit === undefined ? [] : [{ key: d.key, name: d.name, limit: d.llmLimit }],
);

/** 超過 1 万あたりの従量の値段（円） */
export const METERED_YEN_PER_MAN = 300;

/** 下絵の 1 つの状態の元の値（会社の行と、提供者ごとの使用量） */
export interface OpsLlmBase {
  companies: readonly LlmCompany[];
  usage: readonly ProviderUsageRow[];
}

const ENGINE_BASE: LlmCompany = {
  id: "engine-base",
  company: "株式会社ENGINE BASE",
  planKey: "team",
  route: "本人の PC",
  routeClosed: "運営のキー",
  status: "allowed",
  since: "12/1",
  used: 62,
  toldBy: "高本AI",
  warnPercent: 80,
};
const SUMIRE: LlmCompany = {
  id: "sumire",
  company: "スミレ食品",
  planKey: "team",
  route: "本人の PC",
  routeClosed: "運営のキー",
  status: "allowed",
  since: "11/4",
  used: 88,
  toldBy: "佐藤AI",
  warnPercent: 80,
};
const MINATO: LlmCompany = {
  id: "minato",
  company: "合同会社ミナト企画",
  planKey: "business",
  route: "自分のキー（Anthropic）",
  routeClosed: "自分のキー（Anthropic）",
  status: "unneeded",
  used: null,
  toldBy: "港AI",
};
const YAMADA: LlmCompany = {
  id: "yamada",
  company: "山田設計",
  planKey: "free",
  route: "本人の PC",
  routeClosed: "待つ",
  status: "requested",
  used: null,
  toldBy: "山田AI",
};

export const OPS_LLM: OpsLlmBase = {
  companies: [ENGINE_BASE, SUMIRE, MINATO, YAMADA],
  usage: [
    { provider: "Anthropic", companies: 2, tokens: "112", cost: "33,600 円" },
    { provider: "OpenAI", companies: 1, tokens: "28", cost: "7,000 円" },
    { provider: "Google", companies: 1, tokens: "10", cost: "2,000 円" },
  ],
};

/** スミレ食品が上限に届き、従量で続けている */
export const OPS_LLM_METERED: OpsLlmBase = {
  companies: [ENGINE_BASE, { ...SUMIRE, used: 131 }, MINATO, YAMADA],
  usage: [
    { provider: "Anthropic", companies: 2, tokens: "148", cost: "44,400 円" },
    { provider: "OpenAI", companies: 1, tokens: "33", cost: "8,300 円" },
    { provider: "Google", companies: 1, tokens: "12", cost: "2,400 円" },
  ],
};

export const OPS_LLM_EMPTY: OpsLlmBase = { companies: [], usage: [] };

/** 個別に変えた行が在る状態：株式会社ENGINE BASE だけ、プランの 100 万を 150 万に上げてある */
export const OPS_LLM_CUSTOM: LimitOverrides = { [ENGINE_BASE.id]: 150 };

/** 上限を変える運営の人（下絵では、いま入っている運営の人。運営の記録の見本 ops-audit/sample.ts の「自分」と同じ名前） */
export const OPS_LLM_ACTOR = "高本 聖斗";

/** 上の個別の値を決めた時の記録（見本）：誰が・いつ・どの会社の上限を・いくつからいくつに・理由 */
export const OPS_LLM_CUSTOM_LOG: readonly LimitChange[] = [
  {
    id: "seed-engine-base-150",
    at: "12/26 14:30",
    who: OPS_LLM_ACTOR,
    companyId: ENGINE_BASE.id,
    company: ENGINE_BASE.company,
    from: 100,
    to: 150,
    reset: false,
    reason: "問い合わせ「月末の請求書の取り込みで、今月だけ上限に届きそう」",
  },
];

/** 小窓の理由の欄に書いた形の見本（150 万 → 200 万に上げる時） */
export const OPS_LLM_EDIT_REASON = "問い合わせ「決算の資料の取り込みで、来月まで使用量が増える」";
