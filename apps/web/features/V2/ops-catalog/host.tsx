"use client";
// 運営：配るもの の下絵の入れ物（K-2011）。押した結果を持ち、OpsCatalogView に値と口を渡すだけ（views は描くだけ・口は呼ばない）。
//   持つ物は 5 つに分けてある：テンプレ（use-templates.ts）／表の行と行の操作（use-rows.ts）／「自分のAI と話して作る」とフックの小窓（use-forms.ts）／「zip を上げる」（use-upload.ts）／タグのマスター（use-tags.ts）。
//   「自分のAI と話して作る」は、できた下書きを頁で開く（スキルのフォルダの形の 1 つの画面）。
//   タブと、スキル・フックの一覧の絞り込みの条件（スキルは「タグごとにまとめる」も）はここで持つ（絞る・まとめる計算は ability-filter.ts・hook-filter.ts）。
//   その場でタグを足す（zip を上げる小窓・開いた中身）：タグのマスターに足し、足せたらその場のスキルに付ける。受けられない名前は欄の下に誤り。
//   開いた 1 件の開き方（右の窓 → 中央の窓 → 頁。本体のチケットの詳細と同じ 3 段）もここで持つ。閉じたら右の窓に戻す。
//   配る先に選べるプランは、「プラン」の画面（下絵 v2-ops-plans）で決めた今の値を読むだけ（features/V2/plans-store.ts の usePlans。ここでは足さない・変えない）。
//   状態 key ごとの入口（?state=…）は、この入れ物の最初の値を変えた物（開いた所から先は、押して進める）
import { useState } from "react";
import { usePlans } from "@/features/V2/plans-store";
import type { V2FrameIo } from "@/features/V2/types";
import { ABILITY_FILTER_NONE, type AbilityFilter } from "./ability-filter";
import { HOOK_FILTER_NONE, type HookFilter } from "./hook-filter";
import type { TalkSample } from "./forms";
import type { HookDraft } from "./hooks";
import type { DetailPlace } from "./item-detail";
import { usePageCrumb } from "./use-crumb";
import { useCatalogForms } from "./use-forms";
import { useCatalogRows } from "./use-rows";
import { useCatalogTags } from "./use-tags";
import { useCatalogTemplates } from "./use-templates";
import { useCatalogUpload, type UploadSamples } from "./use-upload";
import { OpsCatalogView, type CatalogTab, type OpsCatalogViewProps, type TagQuickWhere } from "./views";

/** 入れ物だけが使う見本の値（どの状態の入口でも同じ） */
export interface OpsCatalogHostSamples {
  /** 「フックを足す」を押した時に開く小窓の最初の中身 */
  hookDraft: HookDraft | null;
  /** 配った日・作った日に書く字（「12/27」） */
  today: string;
  /** 「見本の zip で試す」で読めた中身の見本 */
  upload: UploadSamples;
  /** 「自分のAI と話して作る」で、自分のAI が書く下書きの見本 */
  talk: TalkSample;
}

export interface OpsCatalogHostProps {
  /** 最初の値（状態の入口ごと） */
  init: OpsCatalogViewProps;
  samples: OpsCatalogHostSamples;
  /** 1 件を頁で開いている間、その名前を下見の枠のパンくずに伝える（閉じたら null。features/V2/types.ts の V2FrameIo） */
  onCrumb?: V2FrameIo["onCrumb"] | undefined;
}

export function OpsCatalogHost({ init, samples, onCrumb }: OpsCatalogHostProps) {
  const [tab, setTab] = useState<CatalogTab>(init.tab);
  const [hookFilter, setHookFilter] = useState<HookFilter>(init.hookFilter ?? HOOK_FILTER_NONE);
  const [abilityFilter, setAbilityFilter] = useState<AbilityFilter>(init.abilityFilter ?? ABILITY_FILTER_NONE);
  const [quickError, setQuickError] = useState<string | undefined>(init.tagQuickError);
  const [place, setPlace] = useState<DetailPlace>(init.place ?? "side");
  const plans = usePlans(init.plans).plans;
  const places = plans.reduce((sum, p) => sum + p.places, 0);
  const rows = useCatalogRows(init, plans, samples.today, places);
  const forms = useCatalogForms(init, samples.hookDraft, samples.talk, rows, plans, samples.today, places);
  // 「zip を上げる」で入った下書きも、「自分のAI と話して作る」と同じ頁（スキルのフォルダの形）で開く
  const pageRows = {
    ...rows,
    open: (id: string): void => {
      rows.open(id);
      setPlace("page");
    },
  };
  const upload = useCatalogUpload(init, samples.upload, pageRows, plans, samples.today);
  const templates = useCatalogTemplates(init, plans, samples.today, rows.abilities);
  const tags = useCatalogTags(init, rows);

  // 頁で開いている 1 件の名前（題名を直したら、パンくずも替わる）。頁でなければ null＝パンくずは「配るもの」だけ
  const opened =
    rows.abilities.find((a) => a.id === rows.props.openAbility) ??
    rows.hooks.find((h) => h.id === rows.props.openHook) ??
    templates.props.templates.find((t) => t.id === templates.props.openTemplate);
  usePageCrumb(onCrumb, place === "page" && opened ? opened.name : null, () => {
    rows.props.onOpenClose?.();
    rows.props.onHookClose?.();
    templates.props.onTemplateClose?.();
    setPlace("side");
  });

  /** その場で新しいタグを足す：足せたら、足した所（zip を上げる小窓・開いたスキル）にそのまま付ける */
  const onTagQuick = (where: TagQuickWhere, name: string): void => {
    const made = tags.quick(name);
    if ("error" in made) return setQuickError(made.error);
    setQuickError(undefined);
    if (where === "upload") {
      if (upload.upload) upload.onUploadTags?.([...upload.upload.tags, made.id]);
      return;
    }
    const row = rows.abilities.find((a) => a.id === rows.props.openAbility);
    if (row) rows.props.onAbilityTags?.(row.id, [...row.tags, made.id]);
  };
  return (
    <OpsCatalogView
      {...init}
      {...rows.props}
      {...forms.props}
      {...upload}
      {...tags.props}
      tagQuickError={quickError}
      onTagQuick={onTagQuick}
      abilityFilter={abilityFilter}
      onAbilityFilter={setAbilityFilter}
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
        setQuickError(undefined);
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
      onCreate={(t) => {
        setQuickError(undefined);
        if (t === "templates") return templates.create();
        // 「自分のAI と話して作る」：できた下書きを、頁（スキルのフォルダの形の 1 つの画面）で開く
        if (t === "abilities") {
          rows.props.onHookClose?.();
          templates.props.onTemplateClose?.();
          setPlace("page");
        }
        forms.create(t);
      }}
      onUpload={() => {
        setQuickError(undefined);
        upload.onUpload?.();
      }}
    />
  );
}
