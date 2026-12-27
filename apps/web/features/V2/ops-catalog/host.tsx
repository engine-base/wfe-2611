"use client";
// 運営：配るもの の下絵の入れ物（K-2011）。押した結果を持ち、OpsCatalogView に値と口を渡すだけ（views は描くだけ・口は呼ばない）。
//   持つ物は 5 つに分けてある：テンプレ（use-templates.ts）／表の行と行の操作（use-rows.ts）／「作る」とフックの小窓（use-forms.ts）／スキルのアップロード（use-upload.ts）／
//   プランの定義（use-plan-edit.ts＝下見の間だけの置き場に書き、支払いの画面の下絵が同じ値を読む）。タブと、フックの一覧の絞り込みの条件はここで持つ（絞る計算は hook-filter.ts）。
//   状態 key ごとの入口（?state=…）は、この入れ物の最初の値を変えた物（開いた所から先は、押して進める）
import { useState } from "react";
import { HOOK_FILTER_NONE, type HookFilter } from "./hook-filter";
import type { HookDraft } from "./hooks";
import { useCatalogForms } from "./use-forms";
import { useCatalogPlans } from "./use-plan-edit";
import { useCatalogRows } from "./use-rows";
import { useCatalogTemplates } from "./use-templates";
import { useCatalogUpload, type UploadSamples } from "./use-upload";
import { OpsCatalogView, type CatalogTab, type OpsCatalogViewProps } from "./views";

/** 入れ物だけが使う見本の値（どの状態の入口でも同じ） */
export interface OpsCatalogHostSamples {
  /** 「フックを足す」を押した時に開く小窓の最初の中身 */
  hookDraft: HookDraft | null;
  /** 配った日・作った日に書く字（「12/27」） */
  today: string;
  /** アップロードで読めた中身の見本 */
  upload: UploadSamples;
}

export interface OpsCatalogHostProps {
  /** 最初の値（状態の入口ごと） */
  init: OpsCatalogViewProps;
  samples: OpsCatalogHostSamples;
}

export function OpsCatalogHost({ init, samples }: OpsCatalogHostProps) {
  const [tab, setTab] = useState<CatalogTab>(init.tab);
  const [hookFilter, setHookFilter] = useState<HookFilter>(init.hookFilter ?? HOOK_FILTER_NONE);
  const plans = useCatalogPlans(init);
  const places = plans.plans.reduce((sum, p) => sum + p.places, 0);
  const rows = useCatalogRows(init, plans.plans, samples.today, places);
  const forms = useCatalogForms(init, samples.hookDraft, rows, plans.plans, samples.today, places);
  const upload = useCatalogUpload(init, samples.upload, rows, plans.plans, samples.today);
  const templates = useCatalogTemplates(init, plans.plans, samples.today);
  return (
    <OpsCatalogView
      {...init}
      {...rows.props}
      {...forms.props}
      {...upload}
      {...plans.props}
      {...templates.props}
      release={templates.release ?? rows.props.release ?? null}
      onRelease={(id) => {
        if (!templates.askRelease(id)) rows.props.onRelease?.(id);
      }}
      onReleaseConfirm={() => (templates.release ? templates.confirmRelease() : rows.props.onReleaseConfirm?.())}
      onReleaseClose={() => {
        templates.closeRelease();
        rows.props.onReleaseClose?.();
      }}
      tab={tab}
      onTab={setTab}
      hookFilter={hookFilter}
      onHookFilter={setHookFilter}
      onCreate={(t) => (t === "plans" ? plans.add() : t === "templates" ? templates.create() : forms.create(t))}
    />
  );
}
