"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：頭の「自分のAI と話して作る」と、「フックを足す」の小窓を持つ（フックを直すのは、開いた中身で）。
//   自分のAI と話して作る：小窓は出さない。空の下書きの行を足して、スキルのフォルダの形で開く → 帯で頼む事を書き「下書きを書いてもらう」→ 自分のAI の下書き（見本）がフォルダに入る。
//   フック：入れた値を確かめ（誤りは欄の下）、通ったら表に行を足して、知らせを出す。作った物は下書きの行。口は呼ばない
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import type { PlanName } from "./abilities";
import { abilityOfTalk, draftedAbility, hookErrors, hookOfDraft, type TalkSample } from "./forms";
import { freeName } from "./skill-folder";
import type { HookDraft, HookDraftErrors } from "./hooks";
import type { CatalogRows } from "./use-rows";
import type { CatalogTab, OpsCatalogViewProps } from "./views";

type FormProps = Pick<
  OpsCatalogViewProps,
  "hookNew" | "hookErrors" | "onHookNewChange" | "onHookNewSave" | "onHookNewClose" | "onAbilityTalk"
>;

export interface CatalogForms {
  props: FormProps;
  /** 頭のボタンを押した時（フック・スキル。テンプレは別） */
  create: (tab: CatalogTab) => void;
}

/** 「自分のAI と話して作る」でできる下書きの、最初の名前 */
const NEW_SKILL = "新しいスキル";

/** init＝最初の値・hookBlank＝「フックを足す」の小窓の最初の中身・talk＝自分のAI が書く下書きの見本・rows＝表の行・defs＝いまのプランの並び */
export function useCatalogForms(
  init: OpsCatalogViewProps,
  hookBlank: HookDraft | null,
  talk: TalkSample,
  rows: CatalogRows,
  defs: readonly PlanName[],
  today: string,
  places: number,
): CatalogForms {
  const [hook, setHook] = useState<HookDraft | null>(init.hookNew ?? null);
  const [hookErrs, setHookErrs] = useState<HookDraftErrors>(init.hookErrors ?? {});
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

  /** 「下書きを書いてもらう」：頼む事が空なら進めない。書けたら、自分のAI の下書き（見本）をフォルダに入れる */
  const onAbilityTalk = (id: string): void => {
    const row = rows.abilities.find((a) => a.id === id);
    if (!row?.folder.talk || row.folder.talk.done) return;
    if (row.folder.talk.ask.trim() === "") {
      notify("何をするスキルか・いつ使うかを、先に書いてください", { type: "error" });
      return;
    }
    const taken = rows.abilities.filter((a) => a.id !== id).map((a) => a.name);
    const next = draftedAbility(row, talk, taken);
    rows.setAbilities(rows.abilities.map((a) => (a.id === id ? next : a)));
    notify(`自分のAI が「${next.name}」の下書きを書きました`, {
      description: "ファイルを開いて確かめ、頼み方の例で試してから、版を出します",
    });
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
      onAbilityTalk,
    },
    create: (tab) => {
      if (tab === "hooks") {
        if (!hookBlank) return;
        setHookErrs({});
        setHook({ ...hookBlank, ...hookChoices() });
        return;
      }
      if (tab !== "abilities") return;
      const id = freshId("abilities");
      const name = freeName(
        NEW_SKILL,
        rows.abilities.map((a) => a.name),
      );
      rows.setAbilities([...rows.abilities, abilityOfTalk(id, name, defs, today)]);
      rows.open(id);
    },
  };
}
