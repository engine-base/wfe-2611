"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：表の行（スキル・フック・目標スキル）と、行の操作の結果を持つ。
//   中身を開く（開き方＝右の窓・中央の窓・頁 は host.tsx が持つ）／開いた中身でその場で直す → 次の版の下書きになる／版を配る確かめ → 配ると版が上がる／止める確かめ → 止めると状態が「止めた」／フックの「止める」「効かせる」はその場で替わる。口は呼ばない
import { useState } from "react";
import { notify } from "@/components/k";
import type { CatalogAbility, PlanName } from "./abilities";
import type { CreateKind } from "./forms";
import { scopeText, type CatalogHook } from "./hooks";
import { abilityRelease, editedAbility, hookUsing, releasedAbility, releasedRow, rowRelease } from "./shape";
import { editedHook, hookRelease, releasedHook, stoppedAbility } from "./shape";
import type { AbilityPatch, HookPatch } from "./shape";
import type { CatalogSkill, OpsCatalogViewProps, ReleaseDraft } from "./views";

/** 版を配る確かめを開いている行（どの表の・どの行か）と、確かめに出す中身 */
interface Releasing {
  kind: CreateKind | "hooks";
  id: string;
  draft: ReleaseDraft;
}

type RowProps = Pick<
  OpsCatalogViewProps,
  | "abilities"
  | "hooks"
  | "skills"
  | "openAbility"
  | "onOpen"
  | "onOpenClose"
  | "onAbilityEdit"
  | "openHook"
  | "onHookOpen"
  | "onHookClose"
  | "onHookPatch"
  | "release"
  | "onRelease"
  | "onReleaseConfirm"
  | "onReleaseClose"
  | "stopAsk"
  | "onStop"
  | "onStopConfirm"
  | "onStopClose"
  | "onHookToggle"
>;

export interface CatalogRows {
  /** 画面に渡す値と口 */
  props: RowProps;
  abilities: readonly CatalogAbility[];
  hooks: readonly CatalogHook[];
  setAbilities: (next: readonly CatalogAbility[]) => void;
  setHooks: (next: readonly CatalogHook[]) => void;
  setSkills: (next: readonly CatalogSkill[]) => void;
  /** スキルの中身の小窓を開く */
  open: (id: string) => void;
}

/** 状態の入口が持つ確かめ（見本の値）を、スキルの行に結び付ける */
function firstReleasing(p: OpsCatalogViewProps): Releasing | null {
  if (!p.release) return null;
  const row = p.abilities.find((a) => a.name === p.release?.name);
  return { kind: "abilities", id: row?.id ?? "", draft: p.release };
}

const swap = <R extends { id: string }>(rows: readonly R[], id: string, to: (r: R) => R): R[] =>
  rows.map((r) => (r.id === id ? to(r) : r));

/** init＝最初の値（状態の入口ごと）・defs＝いまのプランの並び・today＝配った日に書く字（「12/27」）・places＝全部のワークスペースの数 */
export function useCatalogRows(
  init: OpsCatalogViewProps,
  defs: readonly PlanName[],
  today: string,
  places: number,
): CatalogRows {
  const [abilities, setAbilities] = useState<readonly CatalogAbility[]>(init.abilities);
  const [hooks, setHooks] = useState<readonly CatalogHook[]>(init.hooks);
  const [skills, setSkills] = useState<readonly CatalogSkill[]>(init.skills);
  const [opened, setOpened] = useState<string | null>(init.openAbility ?? null);
  const [openedHook, setOpenedHook] = useState<string | null>(init.openHook ?? null);
  const [releasing, setReleasing] = useState<Releasing | null>(() => firstReleasing(init));
  const [stopAsk, setStopAsk] = useState<string | null>(init.stopAsk ?? null);

  const onRelease = (id: string): void => {
    const a = abilities.find((r) => r.id === id);
    if (a) return setReleasing({ kind: "abilities", id, draft: abilityRelease(a, defs) });
    const h = hooks.find((r) => r.id === id);
    if (h) return setReleasing({ kind: "hooks", id, draft: hookRelease(h, `かける先「${scopeText(h)}」`) });
    const k = skills.find((r) => r.id === id);
    if (k) setReleasing({ kind: "skills", id, draft: rowRelease(k, defs) });
  };

  const onReleaseConfirm = (): void => {
    if (!releasing) return;
    const { kind, id, draft } = releasing;
    if (kind === "abilities") setAbilities(swap(abilities, id, (r) => releasedAbility(r, draft.to, today)));
    if (kind === "hooks") setHooks(swap(hooks, id, (r) => releasedHook(r, draft.to, today)));
    if (kind === "skills") setSkills(swap(skills, id, (r) => releasedRow(r, draft.to)));
    setReleasing(null);
    notify(`${draft.name} の ${draft.to} を配りました`);
  };

  const onStopConfirm = (): void => {
    const row = abilities.find((a) => a.id === stopAsk);
    setStopAsk(null);
    if (!row) return;
    setAbilities(swap(abilities, row.id, (r) => stoppedAbility(r, today)));
    notify(`${row.name} を配るのを止めました`);
  };

  /** 開いた中身でその場で直した：次の版の下書きになる（配るプランを 0 個にはできない） */
  const onAbilityEdit = (id: string, patch: AbilityPatch): void => {
    if (patch.plans && patch.plans.length === 0) {
      notify("配るプランを 1 つ以上選んでください", { type: "error" });
      return;
    }
    setAbilities(swap(abilities, id, (r) => editedAbility(r, patch, today)));
  };

  /** 開いたフックの中身でその場で直した：次の版の下書きになる */
  const onHookPatch = (id: string, patch: HookPatch): void =>
    setHooks(swap(hooks, id, (h) => editedHook(h, patch, today, abilities, places)));

  const onHookToggle = (id: string, on: boolean): void => {
    const row = hooks.find((h) => h.id === id);
    if (!row) return;
    const state = on ? "on" : "off";
    setHooks(swap(hooks, id, (h) => ({ ...h, state, using: hookUsing({ ...h, state }, abilities, places) })));
    notify(on ? `フック「${row.name}」を、もう一度効かせました` : `フック「${row.name}」を止めました`);
  };

  return {
    props: {
      abilities,
      hooks,
      skills,
      openAbility: opened,
      onOpen: setOpened,
      onOpenClose: () => setOpened(null),
      onAbilityEdit,
      openHook: openedHook,
      onHookOpen: setOpenedHook,
      onHookClose: () => setOpenedHook(null),
      onHookPatch,
      release: releasing?.draft ?? null,
      onRelease,
      onReleaseConfirm,
      onReleaseClose: () => setReleasing(null),
      stopAsk,
      onStop: setStopAsk,
      onStopConfirm,
      onStopClose: () => setStopAsk(null),
      onHookToggle,
    },
    abilities,
    hooks,
    setAbilities,
    setHooks,
    setSkills,
    open: setOpened,
  };
}
