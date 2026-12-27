// 運営：配るもの の「フック」の一覧を絞る決まり（K-2011・決める人 2026-12-27）。値を受けて新しい値を返すだけ（画面も置き場も持たない）。
//   絞り込み：状態・かける先・何をするか（札）／ワークスペース・スキル（選ぶ欄）／文字で探す。重ねてかけられ、外すと戻る。
//   ワークスペースを選んだ時は、その会社で実際に効く物を全部出す：全部にかかる物・その会社が使えるスキルにかかる物・その会社だけにかかる物
import type { CatalogAbility, PlanKey } from "./abilities";
import type { CatalogHook } from "./hooks";

/** 絞り込みを掛けない値（札の「すべて」・選ぶ欄の「すべての…」） */
export const FILTER_ALL = "all";

/** フックの一覧にいま掛かっている条件（入れ物 host.tsx が持つ） */
export interface HookFilter {
  /** 文字で探す欄の字 */
  q: string;
  /** 状態（on・off・all） */
  state: string;
  /** かける先（skill・workspace・all＝全部にかける物・FILTER_ALL と重なるので「全部」は every） */
  scope: string;
  /** 何をするか（block・approve・quiet・all） */
  action: string;
  /** ワークスペースの id（選んでいなければ all） */
  place: string;
  /** スキルの名前（選んでいなければ all） */
  skill: string;
}

/** かける先の札で「全部にかける物」を選んだ時の値（「すべて」の all と分ける） */
export const SCOPE_EVERY = "every";

export const HOOK_FILTER_NONE: HookFilter = {
  q: "",
  state: FILTER_ALL,
  scope: FILTER_ALL,
  action: FILTER_ALL,
  place: FILTER_ALL,
  skill: FILTER_ALL,
};

/** フックをかけられるワークスペース（会社の名前と、いまのプラン） */
export interface HookPlace {
  id: string;
  name: string;
  plan: PlanKey;
}

/** その会社へのかかり方：all＝全部にかかる／skill＝その会社が使えるスキルにかかる／own＝この会社だけにかかる */
export type HookReach = "all" | "skill" | "own";

/** フックが、その会社にどうかかるか。かからなければ null */
export function hookReach(
  h: Pick<CatalogHook, "scope" | "target">,
  place: HookPlace,
  abilities: readonly CatalogAbility[],
): HookReach | null {
  if (h.scope === "all") return "all";
  if (h.scope === "workspace") return h.target === place.name ? "own" : null;
  const skill = abilities.find((a) => a.name === h.target);
  if (!skill || skill.state === "draft" || skill.state === "stopped") return null;
  return skill.plans.includes(place.plan) ? "skill" : null;
}

/** 条件が 1 つでも掛かっているか */
export const hookFilterOn = (f: HookFilter): boolean =>
  f.q.trim() !== "" || [f.state, f.scope, f.action, f.place, f.skill].some((v) => v !== FILTER_ALL);

const scopeOf = (h: CatalogHook): string => (h.scope === "all" ? SCOPE_EVERY : h.scope);

/** 条件に合うフックだけを残す。text＝文字で探す欄で当てる字（行ごと） */
export function filterHooks(
  hooks: readonly CatalogHook[],
  f: HookFilter,
  places: readonly HookPlace[],
  abilities: readonly CatalogAbility[],
  text: (h: CatalogHook) => string,
): CatalogHook[] {
  const word = f.q.trim().toLowerCase();
  const place = places.find((p) => p.id === f.place);
  return hooks.filter(
    (h) =>
      (f.state === FILTER_ALL || h.state === f.state) &&
      (f.scope === FILTER_ALL || scopeOf(h) === f.scope) &&
      (f.action === FILTER_ALL || h.action === f.action) &&
      (f.skill === FILTER_ALL || (h.scope === "skill" && h.target === f.skill)) &&
      (place === undefined || hookReach(h, place, abilities) !== null) &&
      (word === "" || text(h).toLowerCase().includes(word)),
  );
}
