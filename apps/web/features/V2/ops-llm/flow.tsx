"use client";
// 運営：AI の動かし方と使用量 の下絵の入れ物（K-2012）。会社ごとに個別に変えた上限と、開いている小窓の中身を持ち、OpsLlmView に値と口を渡すだけ。
//   行の「上限を変える」→ 小窓 → 数字と理由を入れて「決める」で、表の上限・超過・請求がその場で替わり、その会社に札「個別」が付く。
//   「プランの値に戻す」で個別の値が外れる。やめる・×・Esc は何も変えずに閉じる。保存はしない（口は呼ばない）。
//   理由（決める人 2026-12-27）：理由の欄は必須。空の間は「決める」「プランの値に戻す」を押せず（views）、ここでも進めない。書いた理由は記録の 1 行に入る。
//   「決める」「プランの値に戻す」の後、反映の前に本人確認の小窓を出す（confirm）。確かめられたら反映・やめたら元の小窓に戻る（何も変わらない）・
//   失敗は小窓の中に本体の誤りの文（E-AUTH-021）。下絵なので実際の認証はしない：passkeyFails が真の入口だけ、押すたびに失敗する。数が変わらない時は確かめない。
//   変えた・戻した事は、誰が・いつ・どの会社の上限を・いくつからいくつに・理由、を 1 行の記録にして持ち（小窓の履歴に出す）、
//   下見の間だけの置き場（limit-log.ts）にも書く（運営の記録の下絵 ops-audit がそこから読んで 1 行で出す）。数が変わらない時は記録しない。
//   状態 key ごとの入口（?state=…）は、この入れ物の最初の値（個別の上限・開いている会社・欄に入れておく数と理由）を変えた物
import { useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { isReasonEmpty } from "@/features/F12/ops/reason-field";
import { stampOf, type LimitChange } from "./limit-change";
import { appendLimitChange } from "./limit-log";
import {
  LIMIT_ERROR,
  historyItems,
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
import { OpsLlmView, type LimitConfirm, type LimitEdit, type PlanLimit, type ProviderUsageRow } from "./views";

/** 本人か確かめられなかった時の文（本体の取り直しの小窓と同じ正本の文） */
const failedText = (): string => CATALOG["E-AUTH-021"]?.message ?? "";
/** 本人確認の小窓の「何の前の確かめか」 */
const CONFIRM_REASON = {
  save: "上限を変える前に、本人か確かめます",
  reset: "上限をプランの値に戻す前に、本人か確かめます",
} as const;

export interface OpsLlmHostProps {
  companies: readonly LlmCompany[];
  usage: readonly ProviderUsageRow[];
  /** プランごとの上限（運営の プラン の画面 から来る） */
  planLimits: readonly PlanLimit[];
  /** 超過 1 万あたりの従量の値段（円） */
  yenPerMan: number;
  /** 最初から個別に変えてある上限（会社の id → 万） */
  overrides?: LimitOverrides;
  /** 最初から「上限を変える」の小窓を開いておく会社の id */
  editing?: string;
  /** 小窓を開いておく時に、欄に入れておく字（無ければいまの上限） */
  editingValue?: string;
  /** 小窓を開いておく時に、理由の欄に入れておく字（無ければ空＝まだ書いていない） */
  editingReason?: string;
  /** 最初から本人確認の小窓を開いておく（editing と editingValue の値を決める所まで進んだ形） */
  confirming?: boolean;
  /** 本人確認が通らない入口（押すたびに失敗の文が出る。最初から文を出しておく） */
  passkeyFails?: boolean;
  /** 上限を変える運営の人の名前（記録の「誰が」） */
  actor: string;
  /** 最初から在る上限の変更の記録（見本・新しい順） */
  history?: readonly LimitChange[];
}

/** 小窓の書きかけ（どの会社か・入れている字・書いている理由・誤りの文） */
interface Draft {
  id: string;
  value: string;
  reason: string;
  error: string | null;
}
/** 本人確認を待っている変更（limit が null ならプランの値に戻す）と、確かめられなかった時の文 */
interface Pending {
  limit: number | null;
  error: string | null;
}

export function OpsLlmHost(p: OpsLlmHostProps) {
  const [overrides, setOverrides] = useState<LimitOverrides>(p.overrides ?? {});
  const [changes, setChanges] = useState<readonly LimitChange[]>(p.history ?? []);
  const [logUnsaved, setLogUnsaved] = useState<boolean>(false);
  const draftOf = (id: string, now: LimitOverrides): Draft | null => {
    const c = p.companies.find((x) => x.id === id);
    const limit = c ? limitOf(p.planLimits, now, c) : null;
    return limit === null ? null : { id, value: String(limit), reason: "", error: null };
  };
  const [draft, setDraft] = useState<Draft | null>(() => {
    const first = p.editing ? draftOf(p.editing, p.overrides ?? {}) : null;
    return first ? { ...first, value: p.editingValue ?? first.value, reason: p.editingReason ?? "" } : first;
  });
  const [pending, setPending] = useState<Pending | null>(() => {
    const written = !isReasonEmpty(p.editingReason ?? "");
    const n = p.confirming && written && p.editingValue !== undefined ? parseLimit(p.editingValue) : null;
    return n === null ? null : { limit: n, error: p.passkeyFails ? failedText() : null };
  });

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
          reason: draft.reason,
          custom: target.id in overrides,
          history: historyItems(changes, target.id),
        }
      : null;

  /** 上限を替えて（limit が null ならプランの値に戻して）、記録を 1 行残し、小窓を閉じる。数が変わらなければ記録しない */
  const apply = (limit: number | null) => {
    if (!draft || !target || planLimit === null) return;
    const from = limitOf(p.planLimits, overrides, target);
    const to = limit ?? planLimit;
    if (from !== null && from !== to) {
      const now = new Date();
      const change: LimitChange = {
        id: `${target.id}-${now.getTime()}`,
        at: stampOf(now),
        who: p.actor,
        companyId: target.id,
        company: target.company,
        from,
        to,
        reset: limit === null,
        reason: draft.reason.trim(),
      };
      setChanges([change, ...changes]);
      setLogUnsaved(!appendLimitChange(change));
    }
    setOverrides(withLimit(overrides, draft.id, limit));
    setDraft(null);
  };

  /** 反映の前に本人か確かめる。理由が空の間は進めない。数が変わらない時は確かめずに閉じる（何も変わらない・記録もしない） */
  const ask = (limit: number | null) => {
    if (!draft || !target || planLimit === null) return;
    if (isReasonEmpty(draft.reason)) return;
    if (limitOf(p.planLimits, overrides, target) === (limit ?? planLimit)) return apply(limit);
    setPending({ limit, error: null });
  };
  const save = () => {
    if (!draft) return;
    const n = parseLimit(draft.value);
    if (n === null) {
      setDraft({ ...draft, error: LIMIT_ERROR });
      return;
    }
    // プランの値と同じ数を入れたら、個別ではなくプランの値に戻った物として扱う
    ask(n === planLimit ? null : n);
  };
  const reset = () => ask(null);

  const confirmed = () => {
    if (!pending) return;
    if (p.passkeyFails) {
      setPending({ ...pending, error: failedText() });
      return;
    }
    apply(pending.limit);
    setPending(null);
  };
  const limitConfirm: LimitConfirm | null =
    pending && limitEdit
      ? { reason: CONFIRM_REASON[pending.limit === null ? "reset" : "save"], error: pending.error }
      : null;

  return (
    <OpsLlmView
      permits={permitRows(p.companies, p.planLimits, overrides)}
      usage={p.usage}
      costs={costRows(p.companies, p.planLimits, overrides, p.yenPerMan)}
      metered={meteredNotices(p.companies, p.planLimits, overrides)}
      planLimits={p.planLimits}
      limitEdit={limitEdit}
      logUnsaved={logUnsaved}
      limitConfirm={limitConfirm}
      onLimitConfirm={confirmed}
      onLimitConfirmCancel={() => setPending(null)}
      onLimitOpen={(id) => setDraft(draftOf(id, overrides))}
      onLimitInput={(value) => setDraft(draft ? { ...draft, value, error: null } : null)}
      onLimitReason={(reason) => setDraft(draft ? { ...draft, reason } : null)}
      onLimitSave={save}
      onLimitReset={reset}
      onLimitClose={() => setDraft(null)}
    />
  );
}
