import type { V2Screen } from "@/features/V2/types";
import { OpsLlmHost } from "./flow";
import {
  METERED_YEN_PER_MAN,
  OPS_LLM,
  OPS_LLM_ACTOR,
  OPS_LLM_CUSTOM,
  OPS_LLM_CUSTOM_LOG,
  OPS_LLM_EDIT_REASON,
  OPS_LLM_EMPTY,
  OPS_LLM_METERED,
  PLAN_LIMITS,
  type OpsLlmBase,
} from "./sample";

/** 状態 key ごとの入口は、入れ物（flow.tsx）の最初の値を変えた物 */
const host = (base: OpsLlmBase) => ({
  ...base,
  planLimits: PLAN_LIMITS,
  yenPerMan: METERED_YEN_PER_MAN,
  actor: OPS_LLM_ACTOR,
});
/** 個別に変えた行が在る状態の最初の値（個別の上限と、それを決めた時の記録） */
const CUSTOM = { overrides: OPS_LLM_CUSTOM, history: OPS_LLM_CUSTOM_LOG };
/** 小窓に 200 と理由を書いた形（株式会社ENGINE BASE・150 万 → 200 万） */
const WRITTEN = { editing: "engine-base", editingValue: "200", editingReason: OPS_LLM_EDIT_REASON };

export const SCREEN: V2Screen = {
  id: "ops-llm",
  frame: "ops",
  crumbs: [{ label: "AI の動かし方と使用量" }],
  states: [
    {
      key: "default",
      label: "許可 2 社・申請 1 社・提供者 3 社の使用量・費用は全社が上限内",
      render: () => <OpsLlmHost {...host(OPS_LLM)} />,
    },
    {
      key: "metered",
      label: "上限に届いて従量に切り替わった会社が在る",
      render: () => <OpsLlmHost {...host(OPS_LLM_METERED)} />,
    },
    {
      key: "limit-custom",
      label: "上限を個別に変えた会社が在る（札「個別」）",
      render: () => <OpsLlmHost {...host(OPS_LLM)} {...CUSTOM} />,
    },
    {
      key: "limit-edit",
      label:
        "「上限を変える」の小窓を開いた・理由を書く前（理由が空なので「決める」「プランの値に戻す」を押せない・欄の下に訳の字・上限の変更の履歴が理由つきで 1 行）",
      render: () => <OpsLlmHost {...host(OPS_LLM)} {...CUSTOM} editing="engine-base" />,
    },
    {
      key: "limit-reason",
      label: "「上限を変える」の小窓に 200 と理由を書いた後（「決める」「プランの値に戻す」を押せる）",
      render: () => <OpsLlmHost {...host(OPS_LLM)} {...CUSTOM} {...WRITTEN} />,
    },
    {
      key: "limit-confirm",
      label:
        "理由を書いて上限を 150 → 200 万に決めた後、反映の前の本人確認の小窓（パスキーで確かめると反映して理由と一緒に記録に残る・やめると元の小窓に戻る）",
      render: () => <OpsLlmHost {...host(OPS_LLM)} {...CUSTOM} {...WRITTEN} confirming />,
    },
    {
      key: "limit-confirm-fail",
      label: "本人確認が通らなかった（小窓の中に誤りの文。上限は変わらない・記録も残らない）",
      render: () => <OpsLlmHost {...host(OPS_LLM)} {...CUSTOM} {...WRITTEN} confirming passkeyFails />,
    },
    {
      key: "empty",
      label: "会社も使用も無い",
      render: () => <OpsLlmHost {...host(OPS_LLM_EMPTY)} />,
    },
  ],
};
