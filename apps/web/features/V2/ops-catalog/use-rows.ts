"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：表の行（スキル・フック）と、行の操作の結果を持つ。
//   タグを付け外しする（版は変わらない）／開いたスキルの見る版を切り替える（前の版と今の版）／
//   中身を開く（開き方＝右の窓・中央の窓・頁 は host.tsx が持つ）／開いた中身でその場で直す → 次の版の下書きになる／版を配る確かめ → 配ると版が上がる／止める確かめ → 止めると状態が「止めた」／フックも同じ順（直す → 下書き → 版をかける。直してすぐ効く道は無い）。フックの「止める」「効かせる」は版とは別の効き目の入り切りで、その場で替わる。口は呼ばない
import { useState } from "react";
import { notify } from "@/components/k";
import type { CatalogAbility, PlanName } from "./abilities";
import { scopeText, type CatalogHook } from "./hooks";
import { abilityRelease, editedAbility, hookUsing, releasedAbility } from "./shape";
import { editedHook, hookRelease, releasedHook, stoppedAbility, taggedAbility, triedAbility } from "./shape";
import { folderErrors } from "./skill-folder";
import type { AbilityPatch, HookPatch } from "./shape";
import type { OpsCatalogViewProps, ReleaseDraft } from "./views";

/** 版を配る確かめを開いている行（どの表の・どの行か）と、確かめに出す中身 */
interface Releasing {
  kind: "abilities" | "hooks";
  id: string;
  draft: ReleaseDraft;
}

type RowProps = Pick<
  OpsCatalogViewProps,
  | "abilities"
  | "hooks"
  | "openAbility"
  | "onOpen"
  | "onOpenClose"
  | "onAbilityEdit"
  | "onAbilityTags"
  | "onAbilityTry"
  | "abilityShown"
  | "onAbilityVersion"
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
  /** スキルの中身を開く */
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
  const [opened, setOpened] = useState<string | null>(init.openAbility ?? null);
  const [shown, setShown] = useState<string | null>(init.abilityShown ?? null);
  const [openedHook, setOpenedHook] = useState<string | null>(init.openHook ?? null);
  const [releasing, setReleasing] = useState<Releasing | null>(() => firstReleasing(init));
  const [stopAsk, setStopAsk] = useState<string | null>(init.stopAsk ?? null);

  const onRelease = (id: string): void => {
    const a = abilities.find((r) => r.id === id);
    if (a) {
      // SKILL.md の頭（name・description）が決まりに合わない間は、版を出せない
      const errors = folderErrors(a.folder);
      if (errors.length > 0) {
        notify("SKILL.md の頭を直してから、版を出します", { type: "error", description: errors.join("／") });
        return;
      }
      return setReleasing({ kind: "abilities", id, draft: abilityRelease(a, defs) });
    }
    const h = hooks.find((r) => r.id === id);
    if (h) setReleasing({ kind: "hooks", id, draft: hookRelease(h, `かける先「${scopeText(h)}」`) });
  };

  const onReleaseConfirm = (): void => {
    if (!releasing) return;
    const { kind, id, draft } = releasing;
    if (kind === "abilities") setAbilities(swap(abilities, id, (r) => releasedAbility(r, draft.to, today)));
    if (kind === "hooks") setHooks(swap(hooks, id, (r) => releasedHook(r, draft.to, today, abilities, places)));
    setReleasing(null);
    notify(`${draft.name} の ${draft.to} を${kind === "hooks" ? "かけました" : "配りました"}`);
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

  /** スキルの中身を開く・閉じる：見る版は今の版に戻す */
  const open = (id: string | null): void => {
    setOpened(id);
    setShown(null);
  };

  /** 開いたフックの中身でその場で直した：次の版の下書きになる */
  const onHookPatch = (id: string, patch: HookPatch): void =>
    setHooks(swap(hooks, id, (h) => editedHook(h, patch, today, abilities, places)));

  const onHookToggle = (id: string, on: boolean): void => {
    const row = hooks.find((h) => h.id === id);
    // 下書き（まだ版をかけていない物）は、入り切りできない：効かせるのは「版をかける」だけ
    if (!row || row.state === "draft") return;
    const state = on ? "on" : "off";
    setHooks(swap(hooks, id, (h) => ({ ...h, state, using: hookUsing({ ...h, state }, abilities, places) })));
    notify(on ? `フック「${row.name}」を、もう一度効かせました` : `フック「${row.name}」を止めました`);
  };

  return {
    props: {
      abilities,
      hooks,
      openAbility: opened,
      onOpen: open,
      onOpenClose: () => open(null),
      onAbilityEdit,
      onAbilityTags: (id, tags) => setAbilities(swap(abilities, id, (r) => taggedAbility(r, tags))),
      onAbilityTry: (id) => {
        setAbilities(swap(abilities, id, triedAbility));
        notify("頼み方の例で、スキルあり・なしを比べました", { description: "結果は「試した結果」に出ています" });
      },
      abilityShown: shown,
      onAbilityVersion: setShown,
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
    open,
  };
}
