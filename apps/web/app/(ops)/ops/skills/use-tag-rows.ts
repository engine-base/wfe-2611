"use client";
// 運営：配るもの（K-2032）の「タグを管理する」の小窓：足す・直す・並べ替える・消す。どれもマスターの並びごと保存する（決まりは下見と同じ tags.ts）
import { useState } from "react";
import { notify } from "@/components/k";
import { gripLive, useGripOrder } from "@/features/F9/settings/use-grip-order";
import type { OpsCatalog } from "@/features/V2/ops-catalog/catalog-data";
import type { TagManageProps } from "@/features/V2/ops-catalog/tag-manage";
import {
  TAG_MANAGE_OPEN,
  TAG_NEW,
  TAG_NEW_COLOR,
  movedTag,
  savedTags,
  tagNameError,
  type CatalogTag,
  type TagManage,
} from "@/features/V2/ops-catalog/tags";
import { tagsBody } from "@/features/V2/ops-catalog/to-body";
import { jobs, type CatalogSend } from "./use-ops-catalog";

export interface TagRows {
  props: TagManageProps;
  /** その場で 1 つ足す：受けられない名前は誤りの文・足せたら made に新しい id */
  quick: (name: string, made: (id: string) => void) => string | undefined;
}

export function useTagRows(tags: readonly CatalogTag[], cat: OpsCatalog, send: CatalogSend["send"]): TagRows {
  const [manage, setManage] = useState<TagManage | null>(null);
  const save = (next: readonly CatalogTag[], done?: (id: string | null) => void): void =>
    send(jobs.tags(tagsBody(next, cat)), (_, id) => done?.(id));
  const grip = useGripOrder({
    ids: tags.map((t) => t.id),
    canMove: (to, size) => to >= 0 && to < size,
    onDrop: (id, to) => save(movedTag(tags, id, to)),
  });

  return {
    props: {
      tags,
      tagManage: manage,
      tagOrder: grip.order,
      tagGrip: gripLive(grip, false),
      onTagManage: (open) => setManage(open ? TAG_MANAGE_OPEN : null),
      onTagEdit: (id) => {
        const row = tags.find((t) => t.id === id);
        const draft = row ? { name: row.name, color: row.color } : TAG_MANAGE_OPEN.draft;
        setManage((m) => m && { editing: id, draft, deleting: null });
      },
      onTagDraft: (part) =>
        setManage((m) => m && { editing: m.editing, draft: { ...m.draft, ...part }, deleting: null }),
      onTagSave: () => {
        if (!manage?.editing) return;
        const adding = manage.editing === TAG_NEW;
        const error = tagNameError(manage.draft.name, tags, adding ? undefined : manage.editing);
        if (error) return setManage({ ...manage, error });
        save(savedTags(tags, manage.editing, manage.draft, TAG_NEW), () => {
          setManage(TAG_MANAGE_OPEN);
          notify(`タグ「${manage.draft.name.trim()}」を${adding ? "足しました" : "直しました"}`);
        });
      },
      onTagDeleteAsk: (id) => setManage((m) => m && { ...m, deleting: id }),
      onTagDeleteConfirm: () => {
        const target = tags.find((t) => t.id === manage?.deleting);
        if (!target) return;
        save(
          tags.filter((t) => t.id !== target.id),
          () => {
            setManage((m) => m && { ...m, deleting: null });
            notify(`タグ「${target.name}」を消しました`);
          },
        );
      },
    },
    quick: (name, made) => {
      const error = tagNameError(name, tags);
      if (error) return error;
      save([...tags, { id: TAG_NEW, name: name.trim(), color: TAG_NEW_COLOR }], (id) => id && made(id));
      return undefined;
    },
  };
}
