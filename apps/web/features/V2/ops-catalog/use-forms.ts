"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：頭の「作る」の小窓と、フックの「足す」「直す」の小窓を持つ。
//   入れた値を確かめ（誤りは欄の下）、通ったら表に行を足す・直して、知らせを出す。作った物は下書きの行。口は呼ばない
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import type { PlanName } from "./abilities";
import { abilityOfCreate, blankCreate, createErrors, draftOfHook, dutyOfCreate, hookErrors } from "./forms";
import { hookOfDraft, skillOfCreate, templateOfCreate } from "./forms";
import type { CreateDraft, CreateErrors, CreateKind } from "./forms";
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
  | "onHookEdit"
  | "createDraft"
  | "createErrors"
  | "onCreateChange"
  | "onCreateSave"
  | "onCreateClose"
>;

export interface CatalogForms {
  props: FormProps;
  /** 頭のボタンを押した時（フック・作れる 4 つの種類。プランは別） */
  create: (tab: CatalogTab) => void;
}

const CREATE_KINDS: readonly CreateKind[] = ["abilities", "duties", "templates", "skills"];
const KIND_NAME: Record<CreateKind, string> = {
  abilities: "スキル",
  duties: "くり返すチケットのひな形",
  templates: "テンプレ",
  skills: "目標スキル",
};

/** init＝最初の値・hookBlank＝「フックを足す」の小窓の最初の中身・rows＝表の行・defs＝いまのプランの定義 */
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
    const before = rows.hooks.find((h) => h.id === hook.id);
    const row = hookOfDraft(hook, before?.id ?? freshId("hook"), before, rows.abilities, places);
    rows.setHooks(before ? rows.hooks.map((h) => (h.id === before.id ? row : h)) : [...rows.hooks, row]);
    setHook(null);
    notify(before ? `フック「${row.name}」を直しました` : `フック「${row.name}」をかけました`);
  };

  const onCreateSave = (): void => {
    if (!draft) return;
    const p = rows.props;
    const taken: Record<CreateKind, readonly { name: string }[]> = {
      abilities: p.abilities,
      duties: p.duties,
      templates: p.templates,
      skills: p.skills,
    };
    const errors = createErrors(
      draft,
      taken[draft.kind].map((r) => r.name),
    );
    setErrs(errors);
    if (Object.keys(errors).length > 0) return;
    const id = freshId(draft.kind);
    if (draft.kind === "abilities") rows.setAbilities([...p.abilities, abilityOfCreate(draft, id, defs, today)]);
    if (draft.kind === "duties") rows.setDuties([...p.duties, dutyOfCreate(draft, id)]);
    if (draft.kind === "templates") rows.setTemplates([...p.templates, templateOfCreate(draft, id)]);
    if (draft.kind === "skills") rows.setSkills([...p.skills, skillOfCreate(draft, id)]);
    setDraft(null);
    notify(`${KIND_NAME[draft.kind]}「${draft.name.trim()}」の下書きを作りました`, {
      description: "中身を確かめてから、版を出すと配られます",
    });
    if (draft.kind === "abilities") rows.open(id);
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
      onHookEdit: (id) => {
        const row = rows.hooks.find((h) => h.id === id);
        if (!row) return;
        setHookErrs({});
        setHook(draftOfHook(row, hookChoices()));
      },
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
      const kind = CREATE_KINDS.find((k) => k === tab);
      if (!kind) return;
      setErrs({});
      setDraft(blankCreate(kind, defs));
    },
  };
}
