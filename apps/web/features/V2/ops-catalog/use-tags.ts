"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：スキルに付けるタグのマスターと、「タグを管理する」の小窓を持つ。
//   足す・名前を変える・色を変える（名前は境界で確かめ、誤りは欄の下）／つまみで並べ替える（本体の use-grip-order）／消す確かめ → 消すと、付いていたスキルからそのタグが外れる。
//   その場で足す（スキルの中身を直す時・zip を上げる時）口 quick もここ。決まりは tags.ts。口は呼ばない・保存はしない
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import { gripLive, useGripOrder } from "@/features/F9/settings/use-grip-order";
import type { TagManageProps } from "./tag-manage";
import { TAG_MANAGE_OPEN, TAG_NEW, TAG_NEW_COLOR, movedTag, savedTags, tagNameError, untagged } from "./tags";
import type { CatalogTag, TagManage } from "./tags";
import type { CatalogRows } from "./use-rows";

export interface CatalogTags {
  /** 画面に渡す値と口 */
  props: Required<Omit<TagManageProps, "tagGrip">> & Pick<TagManageProps, "tagGrip">;
  /** その場で 1 つ足す：受けられれば足したタグの id、受けられなければ誤りの文 */
  quick: (name: string) => { id: string } | { error: string };
}

/** 小窓の開閉と、つまみの並べ替えの見え方（下見と本体の入れ物が同じ物を渡す） */
export const tagWindow = (
  manage: TagManage | null,
  grip: ReturnType<typeof useGripOrder>,
  setManage: (next: TagManage | null) => void,
): Required<Pick<TagManageProps, "tagManage" | "tagOrder" | "onTagManage">> & Pick<TagManageProps, "tagGrip"> => ({
  tagManage: manage,
  tagOrder: grip.order,
  tagGrip: gripLive(grip, false),
  onTagManage: (open) => setManage(open ? TAG_MANAGE_OPEN : null),
});

/** init＝最初の値（状態の入口ごと）・rows＝表の行（タグを消した時に、スキルから外す） */
export function useCatalogTags(init: TagManageProps, rows: CatalogRows): CatalogTags {
  const [tags, setTags] = useState<readonly CatalogTag[]>(init.tags);
  const [manage, setManage] = useState<TagManage | null>(init.tagManage ?? null);
  const count = useRef(0);
  const freshId = (): string => {
    count.current += 1;
    return `new-tag-${count.current}`;
  };
  const grip = useGripOrder({
    ids: tags.map((t) => t.id),
    canMove: (to, size) => to >= 0 && to < size,
    onDrop: (id, to) => setTags(movedTag(tags, id, to)),
  });

  const onTagSave = (): void => {
    if (!manage?.editing) return;
    const error = tagNameError(manage.draft.name, tags, manage.editing === TAG_NEW ? undefined : manage.editing);
    if (error) return setManage({ ...manage, error });
    setTags(savedTags(tags, manage.editing, manage.draft, freshId()));
    setManage(TAG_MANAGE_OPEN);
    notify(
      manage.editing === TAG_NEW
        ? `タグ「${manage.draft.name.trim()}」を足しました`
        : `タグ「${manage.draft.name.trim()}」を直しました`,
    );
  };

  const onTagDeleteConfirm = (): void => {
    const target = tags.find((t) => t.id === manage?.deleting);
    if (!manage || !target) return;
    setTags(tags.filter((t) => t.id !== target.id));
    rows.setAbilities(untagged(rows.abilities, target.id));
    setManage({ ...manage, deleting: null });
    notify(`タグ「${target.name}」を消しました`);
  };

  return {
    props: {
      tags,
      ...tagWindow(manage, grip, setManage),
      onTagEdit: (id) => {
        if (!manage) return;
        const row = tags.find((t) => t.id === id);
        setManage({
          editing: id,
          draft: row ? { name: row.name, color: row.color } : TAG_MANAGE_OPEN.draft,
          deleting: null,
        });
      },
      onTagDraft: (part) => {
        if (manage) setManage({ editing: manage.editing, draft: { ...manage.draft, ...part }, deleting: null });
      },
      onTagSave,
      onTagDeleteAsk: (id) => {
        if (manage) setManage({ ...manage, deleting: id });
      },
      onTagDeleteConfirm,
    },
    quick: (name) => {
      const error = tagNameError(name, tags);
      if (error) return { error };
      const id = freshId();
      setTags([...tags, { id, name: name.trim(), color: TAG_NEW_COLOR }]);
      return { id };
    },
  };
}
