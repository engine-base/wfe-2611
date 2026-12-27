"use client";
// 運営：配るもの の下絵の入れ物（K-2011）。押した結果を持ち、OpsCatalogView に値と口を渡すだけ（views は描くだけ・口は呼ばない）。
//   持つ物は 5 つに分けてある：テンプレ（use-templates.ts）／表の行と行の操作（use-rows.ts）／「作る」とフックの小窓（use-forms.ts）／スキルのアップロード（use-upload.ts）／タグのマスター（use-tags.ts）。
//   タブと、フックの一覧の絞り込みの条件はここで持つ（絞る計算は hook-filter.ts）。
//   開いた 1 件の開き方（右の窓 → 中央の窓 → 頁。本体のチケットの詳細と同じ 3 段）もここで持つ。閉じたら右の窓に戻す。
//   配る先に選べるプランは、「プラン」の画面（下絵 v2-ops-plans）で決めた今の値を読むだけ（features/V2/plans-store.ts の usePlans。ここでは足さない・変えない）。
//   状態 key ごとの入口（?state=…）は、この入れ物の最初の値を変えた物（開いた所から先は、押して進める）
import { useState } from "react";
import { usePlans } from "@/features/V2/plans-store";
import { HOOK_FILTER_NONE, type HookFilter } from "./hook-filter";
import type { HookDraft } from "./hooks";
import type { DetailPlace } from "./item-detail";
import { useCatalogForms } from "./use-forms";
import { useCatalogRows } from "./use-rows";
import { useCatalogTags } from "./use-tags";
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
  const [place, setPlace] = useState<DetailPlace>(init.place ?? "side");
  const plans = usePlans(init.plans).plans;
  const places = plans.reduce((sum, p) => sum + p.places, 0);
  const rows = useCatalogRows(init, plans, samples.today, places);
  const forms = useCatalogForms(init, samples.hookDraft, rows, plans, samples.today, places);
  const upload = useCatalogUpload(init, samples.upload, rows, plans, samples.today);
  const templates = useCatalogTemplates(init, plans, samples.today);
  const tags = useCatalogTags(init, rows);
  return (
    <OpsCatalogView
      {...init}
      {...rows.props}
      {...forms.props}
      {...upload}
      {...tags.props}
      plans={plans}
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
      place={place}
      onPlace={setPlace}
      // 開く 1 件は 1 つだけ：別の種類の 1 件を開いたら、前に開いていた物は閉じる
      onOpen={(id) => {
        rows.props.onHookClose?.();
        templates.props.onTemplateClose?.();
        rows.props.onOpen?.(id);
      }}
      onHookOpen={(id) => {
        rows.props.onOpenClose?.();
        templates.props.onTemplateClose?.();
        rows.props.onHookOpen?.(id);
      }}
      onTemplateOpen={(id) => {
        rows.props.onOpenClose?.();
        rows.props.onHookClose?.();
        templates.props.onTemplateOpen?.(id);
      }}
      onOpenClose={() => {
        rows.props.onOpenClose?.();
        setPlace("side");
      }}
      onHookClose={() => {
        rows.props.onHookClose?.();
        setPlace("side");
      }}
      onTemplateClose={() => {
        templates.props.onTemplateClose?.();
        setPlace("side");
      }}
      tab={tab}
      onTab={setTab}
      hookFilter={hookFilter}
      onHookFilter={setHookFilter}
      onCreate={(t) => (t === "templates" ? templates.create() : forms.create(t))}
    />
  );
}
