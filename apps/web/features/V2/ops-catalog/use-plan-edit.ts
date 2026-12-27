"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：プランの定義を持つ。「プランを足す」・行の「直す」の小窓と、「おすすめにする」の確かめ。
//   決めた値は features/V2/plans-store.ts の置き場に書く（下見の間だけ・この端末）。同じ置き場を「支払い方法を登録する」の下絵が読むので、
//   ここで足した・直した・おすすめにしたプランが、支払いの画面にそのまま出る。本番ではプランの口に差し替える
import { useState } from "react";
import { notify } from "@/components/k";
import { usePlans } from "@/features/V2/plans-store";
import { blankPlanDraft, draftOfPlan, planDraftErrors, plansWithDraft } from "./plan-form";
import type { PlanDraft, PlanDraftErrors } from "./plan-form";
import { withRecommended, type CatalogPlan } from "./plans";
import type { OpsCatalogViewProps } from "./views";

type PlanProps = Pick<
  OpsCatalogViewProps,
  | "plans"
  | "planDraft"
  | "planErrors"
  | "onPlanEdit"
  | "onPlanChange"
  | "onPlanSave"
  | "onPlanClose"
  | "recommendAsk"
  | "onRecommend"
  | "onRecommendConfirm"
  | "onRecommendClose"
  | "plansStored"
  | "onPlansReset"
>;

export interface CatalogPlans {
  props: PlanProps;
  plans: readonly CatalogPlan[];
  /** 頭の「プランを足す」を押した時 */
  add: () => void;
}

export function useCatalogPlans(init: OpsCatalogViewProps): CatalogPlans {
  const store = usePlans(init.plans);
  const plans = store.plans;
  const [draft, setDraft] = useState<PlanDraft | null>(init.planDraft ?? null);
  const [errs, setErrs] = useState<PlanDraftErrors>(init.planErrors ?? {});
  const [recommendAsk, setRecommendAsk] = useState<string | null>(init.recommendAsk ?? null);

  /** 置き場に書いて知らせる（書けなかった時は、その旨を知らせる：この頁の中では替わる） */
  const save = (next: readonly CatalogPlan[], done: string): void => {
    if (store.save(next)) {
      notify(done, { description: "支払い方法を登録する画面のプランの並びに、そのまま出ます" });
      return;
    }
    notify(done, {
      type: "error",
      description: "この端末の置き場に書けなかったため、支払い方法を登録する画面には出ません",
    });
  };

  const onPlanSave = (): void => {
    if (!draft) return;
    const errors = planDraftErrors(draft, plans);
    setErrs(errors);
    if (Object.keys(errors).length > 0) return;
    const name = draft.name.trim();
    save(
      plansWithDraft(draft, plans),
      draft.key === null ? `プラン「${name}」を足しました` : `プラン「${name}」を直しました`,
    );
    setDraft(null);
  };

  return {
    plans,
    add: () => {
      setErrs({});
      setDraft(blankPlanDraft(plans));
    },
    props: {
      plans,
      planDraft: draft,
      planErrors: errs,
      onPlanEdit: (key) => {
        const row = plans.find((p) => p.key === key);
        if (!row) return;
        setErrs({});
        setDraft(draftOfPlan(row));
      },
      onPlanChange: (next) => {
        setDraft(next);
        setErrs({});
      },
      onPlanSave,
      onPlanClose: () => setDraft(null),
      recommendAsk,
      onRecommend: setRecommendAsk,
      onRecommendConfirm: () => {
        const row = plans.find((p) => p.key === recommendAsk);
        setRecommendAsk(null);
        if (row) save(withRecommended(plans, row.key), `プラン「${row.name}」をおすすめにしました`);
      },
      onRecommendClose: () => setRecommendAsk(null),
      plansStored: store.stored,
      onPlansReset: () => {
        store.reset();
        notify("プランの定義を、見本の値に戻しました");
      },
    },
  };
}
