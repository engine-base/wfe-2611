"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：表の行（スキル・ひな形・フック・テンプレ・目標スキル）と、行の操作の結果を持つ。
//   中身を開く／版を配る確かめ → 配ると版が上がる／止める確かめ → 止めると状態が「止めた」／フックの「止める」「効かせる」はその場で替わる。口は呼ばない
import { useState } from "react";
import { notify } from "@/components/k";
import type { CatalogAbility, PlanName } from "./abilities";
import type { CreateKind } from "./forms";
import type { CatalogHook } from "./hooks";
import { abilityRelease, hookUsing, releasedAbility, releasedRow, rowRelease, stoppedAbility } from "./shape";
import type { CatalogDuty, CatalogSkill, CatalogTemplate, OpsCatalogViewProps, ReleaseDraft } from "./views";

/** 版を配る確かめを開いている行（どの表の・どの行か）と、確かめに出す中身 */
interface Releasing {
  kind: CreateKind;
  id: string;
  draft: ReleaseDraft;
}

type RowProps = Pick<
  OpsCatalogViewProps,
  | "abilities"
  | "duties"
  | "hooks"
  | "templates"
  | "skills"
  | "openAbility"
  | "onOpen"
  | "onOpenClose"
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
  setDuties: (next: readonly CatalogDuty[]) => void;
  setHooks: (next: readonly CatalogHook[]) => void;
  setTemplates: (next: readonly CatalogTemplate[]) => void;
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

/** init＝最初の値（状態の入口ごと）・defs＝いまのプランの定義・today＝配った日に書く字（「12/27」）・places＝全部のワークスペースの数 */
export function useCatalogRows(
  init: OpsCatalogViewProps,
  defs: readonly PlanName[],
  today: string,
  places: number,
): CatalogRows {
  const [abilities, setAbilities] = useState<readonly CatalogAbility[]>(init.abilities);
  const [duties, setDuties] = useState<readonly CatalogDuty[]>(init.duties);
  const [hooks, setHooks] = useState<readonly CatalogHook[]>(init.hooks);
  const [templates, setTemplates] = useState<readonly CatalogTemplate[]>(init.templates);
  const [skills, setSkills] = useState<readonly CatalogSkill[]>(init.skills);
  const [opened, setOpened] = useState<string | null>(init.openAbility ?? null);
  const [releasing, setReleasing] = useState<Releasing | null>(() => firstReleasing(init));
  const [stopAsk, setStopAsk] = useState<string | null>(init.stopAsk ?? null);

  const onRelease = (id: string): void => {
    const a = abilities.find((r) => r.id === id);
    if (a) return setReleasing({ kind: "abilities", id, draft: abilityRelease(a, defs) });
    const d = duties.find((r) => r.id === id);
    if (d) return setReleasing({ kind: "duties", id, draft: rowRelease(d, defs) });
    const t = templates.find((r) => r.id === id);
    if (t) return setReleasing({ kind: "templates", id, draft: rowRelease(t, defs) });
    const k = skills.find((r) => r.id === id);
    if (k) setReleasing({ kind: "skills", id, draft: rowRelease(k, defs) });
  };

  const onReleaseConfirm = (): void => {
    if (!releasing) return;
    const { kind, id, draft } = releasing;
    if (kind === "abilities") setAbilities(swap(abilities, id, (r) => releasedAbility(r, draft.to, today)));
    if (kind === "duties") setDuties(swap(duties, id, (r) => releasedRow(r, draft.to)));
    if (kind === "templates") setTemplates(swap(templates, id, (r) => releasedRow(r, draft.to)));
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
      duties,
      hooks,
      templates,
      skills,
      openAbility: opened,
      onOpen: setOpened,
      onOpenClose: () => setOpened(null),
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
    setDuties,
    setHooks,
    setTemplates,
    setSkills,
    open: setOpened,
  };
}
