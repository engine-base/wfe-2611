// 運営：配るもの の「スキル」の一覧を絞る・タグごとにまとめる決まり（K-2011・決める人 2026-12-27）。値を受けて新しい値を返すだけ（画面も置き場も持たない）。
//   絞り込み：状態・タグ（札）／文字で探す。重ねてかけられ、外すと戻る。
//   まとめる：タグごとの区切りに分ける（タグのマスターの並びの順）。タグを 2 つ以上持つスキルは、付いているタグそれぞれの区切りに出る（同じスキルが 2 か所に並ぶ）。
//     タグが 1 つも無いスキルは、終わりの区切り「タグなし」に出る。タグの札で絞っている間は、そのタグの区切りだけを出す
import type { CatalogAbility } from "./abilities";
import { FILTER_ALL } from "./hook-filter";
import type { CatalogTag } from "./tags";

/** タグの札で「タグが 1 つも無いスキル」を選んだ時の値 */
export const TAG_NONE = "none";

/** スキルの一覧にいま掛かっている条件（入れ物 host.tsx が持つ） */
export interface AbilityFilter {
  /** 文字で探す欄の字 */
  q: string;
  /** 状態（live・broken・draft・stopped・all） */
  state: string;
  /** タグの id（TAG_NONE＝タグなし・all） */
  tag: string;
  /** タグごとにまとめて出す */
  grouped: boolean;
}

export const ABILITY_FILTER_NONE: AbilityFilter = { q: "", state: FILTER_ALL, tag: FILTER_ALL, grouped: false };

/** 絞る条件が 1 つでも掛かっているか（まとめるかどうかは、絞り込みに数えない） */
export const abilityFilterOn = (f: AbilityFilter): boolean =>
  f.q.trim() !== "" || f.state !== FILTER_ALL || f.tag !== FILTER_ALL;

const tagHit = (a: CatalogAbility, tag: string): boolean =>
  tag === FILTER_ALL || (tag === TAG_NONE ? a.tags.length === 0 : a.tags.includes(tag));

/** 条件に合うスキルだけを残す。text＝文字で探す欄で当てる字（行ごと） */
export function filterAbilities(
  rows: readonly CatalogAbility[],
  f: AbilityFilter,
  text: (a: CatalogAbility) => string,
): CatalogAbility[] {
  const word = f.q.trim().toLowerCase();
  return rows.filter(
    (a) =>
      (f.state === FILTER_ALL || a.state === f.state) &&
      tagHit(a, f.tag) &&
      (word === "" || text(a).toLowerCase().includes(word)),
  );
}

/** タグごとの区切り 1 つ（tag が null＝タグなし） */
export interface AbilityGroup {
  key: string;
  tag: CatalogTag | null;
  rows: readonly CatalogAbility[];
}

/** タグごとにまとめる。only＝タグの札で絞っている時の値（その区切りだけを出す）。行の無い区切りは出さない */
export function groupAbilities(
  rows: readonly CatalogAbility[],
  tags: readonly CatalogTag[],
  only: string = FILTER_ALL,
): AbilityGroup[] {
  const known = new Set(tags.map((t) => t.id));
  const byTag: AbilityGroup[] = tags
    .filter((t) => only === FILTER_ALL || only === t.id)
    .map((t) => ({ key: t.id, tag: t, rows: rows.filter((a) => a.tags.includes(t.id)) }));
  const none: AbilityGroup = {
    key: TAG_NONE,
    tag: null,
    rows: only === FILTER_ALL || only === TAG_NONE ? rows.filter((a) => !a.tags.some((id) => known.has(id))) : [],
  };
  return [...byTag, none].filter((g) => g.rows.length > 0);
}
