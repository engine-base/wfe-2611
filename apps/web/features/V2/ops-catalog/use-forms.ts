"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：頭の「作る」の小窓と、「フックを足す」の小窓を持つ（フックを直すのは、開いた中身で）。
//   入れた値を確かめ（誤りは欄の下）、通ったら表に行を足して、知らせを出す。作った物は下書きの行。口は呼ばない
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import type { PlanName } from "./abilities";
import { abilityOfCreate, blankCreate, createErrors, hookErrors } from "./forms";
import { hookOfDraft } from "./forms";
import type { CreateDraft, CreateErrors } from "./forms";
import type { HookDraft, HookDraftErrors } from "./hooks";
import type { CatalogRows } from "./use-rows";
import type { CatalogTab, OpsCatalogViewProps } from "./views";

type FormProps = Pick<
  OpsCatalogViewProps,
  | "hookNew"
  | "hookErrors"
  | "onHookNewChange"
  | "onHookNewSave"
  | "onHookNewClose"
  | "createDraft"
  | "createErrors"
  | "onCreateChange"
  | "onCreateSave"
  | "onCreateClose"
>;

export interface CatalogForms {
  props: FormProps;
  /** 頭のボタンを押した時（フック・スキル。テンプレは別） */
  create: (tab: CatalogTab) => void;
}

/** init＝最初の値・hookBlank＝「フックを足す」の小窓の最初の中身・rows＝表の行・defs＝いまのプランの並び */
export function useCatalogForms(
  init: OpsCatalogViewProps,
  hookBlank: HookDraft | null,
  rows: CatalogRows,
  defs: readonly PlanName[],
  today: string,
  places: number,
): CatalogForms {
  const [hook, setHook] = useState<HookDraft | null>(init.hookNew ?? null);
  const [hookErrs, setHookErrs] = useState<HookDraftErrors>(init.hookErrors ?? {});
  const [draft, setDraft] = useState<CreateDraft | null>(init.createDraft ?? null);
  const [errs, setErrs] = useState<CreateErrors>(init.createErrors ?? {});
  const count = useRef(0);
  const freshId = (kind: string): string => {
    count.current += 1;
    return `new-${kind}-${count.current}`;
  };

  /** フックの小窓の選ぶ欄：かけるスキルは、いまの表のスキル（止めた物は除く） */
  const hookChoices = (): Pick<HookDraft, "skills" | "workspaces" | "hours"> => ({
    skills: rows.abilities.filter((a) => a.state !== "stopped").map((a) => ({ value: a.id, label: a.name })),
    workspaces: hookBlank?.workspaces ?? [],
    hours: hookBlank?.hours ?? "",
  });

  const onHookSave = (): void => {
    if (!hook) return;
    const errors = hookErrors(hook);
    setHookErrs(errors);
    if (Object.keys(errors).length > 0) return;
    const row = hookOfDraft(hook, freshId("hook"), rows.abilities, places, today);
    rows.setHooks([...rows.hooks, row]);
    setHook(null);
    notify(`フック「${row.name}」の下書きを作りました`, {
      description: "まだ効いていません。止める訳と条件を書いてから、版をかけると効きます",
    });
    rows.props.onOpenClose?.();
    rows.props.onHookOpen?.(row.id);
  };

  const onCreateSave = (): void => {
    if (!draft) return;
    const errors = createErrors(
      draft,
      rows.abilities.map((r) => r.name),
    );
    setErrs(errors);
    if (Object.keys(errors).length > 0) return;
    const id = freshId("abilities");
    rows.setAbilities([...rows.abilities, abilityOfCreate(draft, id, defs, today)]);
    setDraft(null);
    notify(`スキル「${draft.name.trim()}」の下書きを作りました`, {
      description: "中身を確かめてから、版を出すと配られます",
    });
    rows.open(id);
  };

  return {
    props: {
      hookNew: hook,
      hookErrors: hookErrs,
      onHookNewChange: (next) => {
        setHook(next);
        setHookErrs({});
      },
      onHookNewSave: onHookSave,
      onHookNewClose: () => setHook(null),
      createDraft: draft,
      createErrors: errs,
      onCreateChange: (next) => {
        setDraft(next);
        setErrs({});
      },
      onCreateSave,
      onCreateClose: () => setDraft(null),
    },
    create: (tab) => {
      if (tab === "hooks") {
        if (!hookBlank) return;
        setHookErrs({});
        setHook({ ...hookBlank, ...hookChoices() });
        return;
      }
      if (tab !== "abilities") return;
      setErrs({});
      setDraft(blankCreate(defs));
    },
  };
}
