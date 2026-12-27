// 運営：配るもの の、スキルに付けるタグのマスターの決まり（K-2011・決める人 2026-12-27「タグをマスターのように自由に作れて、どのスキルにどのタグを当てはめるかを選べるようにする。『目標』もそのタグの 1 つ」）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）。
//   足す・名前を変える・色を変える・並べ替える・消す。名前は境界で確かめる（空・長さ・同じ名前）。色は本体の選べる色 16 の鍵だけ（components/k の ColorTag・ColorPick）。
//   消すと、付いていたスキルからそのタグが外れる（スキルは消えない）。タグ「目標」は、スキルの中身に 工程・置く数・ふりかえりの観点 を出す印なので消せない（名前と色は変えられる）
import type { ColorKey } from "@/components/k/color-of";
import type { ColorLook } from "@/components/k/color-tag";
import { GOAL_TAG_ID } from "./given";

export { GOAL_TAG_ID };

export interface CatalogTag {
  id: string;
  name: string;
  color: ColorKey;
}

/** タグの名前の長さの上限（字） */
export const TAG_NAME_MAX = 20;
/** 足したばかりのタグの色（その場で足した時。色は「タグを管理する」で変える） */
export const TAG_NEW_COLOR: ColorKey = "gray";

/** 直している（足している）値 */
export interface TagDraft {
  name: string;
  color: ColorKey;
}

/** 「タグを管理する」の小窓で、足している時の editing の値（直している時は、そのタグの id） */
export const TAG_NEW = "new";

/** 「タグを管理する」の小窓の今（開いている間だけ持つ） */
export interface TagManage {
  /** 直しているタグの id・足している時は TAG_NEW・どちらでもなければ null */
  editing: string | null;
  draft: TagDraft;
  /** 名前の欄の下の誤り */
  error?: string | undefined;
  /** 消す確かめを開いているタグの id */
  deleting: string | null;
}

/** 開いたばかりの小窓（何も直していない） */
export const TAG_MANAGE_OPEN: TagManage = { editing: null, draft: { name: "", color: TAG_NEW_COLOR }, deleting: null };

/** タグの名前の誤り（空・長さ・同じ名前）。self＝直しているタグの id（自分の今の名前は同じ名前に数えない）。受けられるなら undefined */
export function tagNameError(name: string, tags: readonly CatalogTag[], self?: string): string | undefined {
  const n = name.trim();
  if (n === "") return "タグの名前を入れてください";
  if (Array.from(n).length > TAG_NAME_MAX) return `タグの名前は ${TAG_NAME_MAX} 字までです`;
  if (tags.some((t) => t.id !== self && t.name === n)) return "同じ名前のタグがもう在ります。別の名前にしてください";
  return undefined;
}

/** 直した・足した後の並び：editing が TAG_NEW なら終わりに 1 つ足す（id は freshId）・ほかはそのタグの名前と色を替える */
export function savedTags(
  tags: readonly CatalogTag[],
  editing: string,
  draft: TagDraft,
  freshId: string,
): CatalogTag[] {
  const next = { name: draft.name.trim(), color: draft.color };
  if (editing === TAG_NEW) return [...tags, { id: freshId, ...next }];
  return tags.map((t) => (t.id === editing ? { ...t, ...next } : t));
}

/** 並べ替えた後の並び：id のタグを to 番目（0 から）へ */
export function movedTag(tags: readonly CatalogTag[], id: string, to: number): CatalogTag[] {
  const row = tags.find((t) => t.id === id);
  if (!row) return [...tags];
  const rest = tags.filter((t) => t.id !== id);
  return [...rest.slice(0, to), row, ...rest.slice(to)];
}

/** そのタグが付いているスキルの数 */
export const tagUse = (id: string, abilities: readonly { tags: readonly string[] }[]): number =>
  abilities.filter((a) => a.tags.includes(id)).length;

/** タグを消した後のスキルの並び：そのタグだけが外れる（スキルは消えない） */
export function untagged<A extends { tags: readonly string[] }>(abilities: readonly A[], id: string): A[] {
  return abilities.map((a) => (a.tags.includes(id) ? { ...a, tags: a.tags.filter((t) => t !== id) } : a));
}

/** 消せない訳（消せるなら空の字） */
export const tagLock = (t: Pick<CatalogTag, "id">): string =>
  t.id === GOAL_TAG_ID
    ? "スキルの中身に 工程・置く数・ふりかえりの観点 を出す印のタグなので消せません（名前と色は変えられます）"
    : "";

/** スキルに付いているタグを、マスターの並びの順で（マスターに無い id は出さない） */
export const tagsOf = (ids: readonly string[], tags: readonly CatalogTag[]): CatalogTag[] =>
  tags.filter((t) => ids.includes(t.id));

/** タグの顔（色のタグ）。一覧・選ぶ欄・色の選びの「見え方」で同じ物 */
export const tagLook = (t: Pick<CatalogTag, "name" | "color">): ColorLook => ({
  kind: "option",
  name: t.name,
  color: t.color,
});

/** 目標の立て方の型に付けるタグの今の名前（マスターで名前を変えたら、説明の文もその名前で出す） */
export const goalTagName = (tags: readonly CatalogTag[]): string =>
  tags.find((t) => t.id === GOAL_TAG_ID)?.name ?? "目標";
