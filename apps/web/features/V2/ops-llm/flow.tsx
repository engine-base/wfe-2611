"use client";
// 運営：AI の動かし方と使用量 の下絵の入れ物（K-2012）。会社ごとに個別に変えた上限と、開いている小窓の中身を持ち、OpsLlmView に値と口を渡すだけ。
//   行の「上限を変える」→ 小窓 → 数字を入れて「決める」で、表の上限・超過・請求がその場で替わり、その会社に札「個別」が付く。
//   「プランの値に戻す」で個別の値が外れる。やめる・×・Esc は何も変えずに閉じる。保存はしない（口は呼ばない）。
//   状態 key ごとの入口（?state=…）は、この入れ物の最初の値（個別の上限・開いている会社）を変えた物
import { useState } from "react";
import {
  LIMIT_ERROR,
  costRows,
  limitOf,
  meteredNotices,
  parseLimit,
  permitRows,
  planLimitOf,
  withLimit,
  type LimitOverrides,
  type LlmCompany,
} from "./limits";
import { OpsLlmView, type LimitEdit, type PlanLimit, type ProviderUsageRow } from "./views";

export interface OpsLlmHostProps {
  companies: readonly LlmCompany[];
  usage: readonly ProviderUsageRow[];
  /** プランごとの上限（配るもの › プランの定義 から来る） */
  planLimits: readonly PlanLimit[];
  /** 超過 1 万あたりの従量の値段（円） */
  yenPerMan: number;
  /** 最初から個別に変えてある上限（会社の id → 万） */
  overrides?: LimitOverrides;
  /** 最初から「上限を変える」の小窓を開いておく会社の id */
  editing?: string;
}

/** 小窓の書きかけ（どの会社か・入れている字・誤りの文） */
interface Draft {
  id: string;
  value: string;
  error: string | null;
}

export function OpsLlmHost(p: OpsLlmHostProps) {
  const [overrides, setOverrides] = useState<LimitOverrides>(p.overrides ?? {});
  const draftOf = (id: string, now: LimitOverrides): Draft | null => {
    const c = p.companies.find((x) => x.id === id);
    const limit = c ? limitOf(p.planLimits, now, c) : null;
    return limit === null ? null : { id, value: String(limit), error: null };
  };
  const [draft, setDraft] = useState<Draft | null>(() => (p.editing ? draftOf(p.editing, p.overrides ?? {}) : null));

  const target = draft ? p.companies.find((c) => c.id === draft.id) : undefined;
  const planLimit = target ? planLimitOf(p.planLimits, target.planKey) : null;
  const limitEdit: LimitEdit | null =
    draft && target && planLimit !== null
      ? {
          companyId: target.id,
          company: target.company,
          planName: p.planLimits.find((x) => x.key === target.planKey)?.name ?? target.planKey,
          planLimit,
          value: draft.value,
          error: draft.error,
          custom: target.id in overrides,
        }
      : null;

  const save = () => {
    if (!draft) return;
    const n = parseLimit(draft.value);
    if (n === null) {
      setDraft({ ...draft, error: LIMIT_ERROR });
      return;
    }
    // プランの値と同じ数を入れたら、個別ではなくプランの値に戻った物として扱う
    setOverrides(withLimit(overrides, draft.id, n === planLimit ? null : n));
    setDraft(null);
  };
  const reset = () => {
    if (!draft) return;
    setOverrides(withLimit(overrides, draft.id, null));
    setDraft(null);
  };

  return (
    <OpsLlmView
      permits={permitRows(p.companies, p.planLimits, overrides)}
      usage={p.usage}
      costs={costRows(p.companies, p.planLimits, overrides, p.yenPerMan)}
      metered={meteredNotices(p.companies, p.planLimits, overrides)}
      planLimits={p.planLimits}
      limitEdit={limitEdit}
      onLimitOpen={(id) => setDraft(draftOf(id, overrides))}
      onLimitInput={(value) => setDraft(draft ? { ...draft, value, error: null } : null)}
      onLimitSave={save}
      onLimitReset={reset}
      onLimitClose={() => setDraft(null)}
    />
  );
}
