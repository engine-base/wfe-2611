"use client";
// 運営：配るもの の、いま開いている 1 件（K-2011）。見た目だけ（値と口は props）。
//   開いている物（スキル・フック・テンプレのどれか 1 つ）を、1 つの器 item-detail.tsx の形に直して渡す。写しを作らない
import { abilityView } from "./ability-detail";
import { hookView } from "./hook-detail";
import { usedBy } from "./template";
import { templateView } from "./template-detail";
import { ItemDetail, type ItemView } from "./item-detail";
import type { OpsCatalogViewProps } from "./views";

interface Opened {
  id: string;
  view: ItemView;
  close: (() => void) | undefined;
}

/** 同じ種類にもう在る名前（題名を直す時に確かめる） */
const SAME_NAME = "同じ名前の物がもう在ります。別の名前にしてください";
const taken = (rows: readonly { id: string; name: string }[], id: string, name: string): string | null =>
  rows.some((r) => r.id !== id && r.name === name) ? SAME_NAME : null;

function openedOf(p: OpsCatalogViewProps): Opened | null {
  const ability = p.openAbility ? p.abilities.find((a) => a.id === p.openAbility) : undefined;
  if (ability) {
    return {
      id: ability.id,
      view: abilityView(ability, {
        plans: p.plans,
        tags: p.tags,
        templates: p.templates,
        shown: p.abilityShown,
        onVersion: p.onAbilityVersion,
        tagError: p.tagQuickError,
        onTags: (ids) => p.onAbilityTags?.(ability.id, ids),
        onTagNew: (name) => p.onTagQuick?.("ability", name),
        nameError: (name) => taken(p.abilities, ability.id, name),
        onEdit: (patch) => p.onAbilityEdit?.(ability.id, patch),
        onRelease: () => p.onRelease?.(ability.id),
        onStop: () => p.onStop?.(ability.id),
        file: p.abilityFile,
        pick: p.abilityPick,
        onTry: () => p.onAbilityTry?.(ability.id),
        onTalk: () => p.onAbilityTalk?.(ability.id),
      }),
      close: p.onOpenClose,
    };
  }
  const hook = p.openHook ? p.hooks.find((h) => h.id === p.openHook) : undefined;
  if (hook) {
    return {
      id: hook.id,
      view: hookView(hook, {
        skills: p.abilities.map((a) => a.name),
        places: p.hookPlaces.map((x) => x.name),
        nameError: (name) => taken(p.hooks, hook.id, name),
        onEdit: (patch) => p.onHookPatch?.(hook.id, patch),
        onRelease: () => p.onRelease?.(hook.id),
        onToggle: (on) => p.onHookToggle?.(hook.id, on),
      }),
      close: p.onHookClose,
    };
  }
  const template = p.openTemplate ? p.templates.find((t) => t.id === p.openTemplate) : undefined;
  if (template) {
    return {
      id: template.id,
      view: templateView(template, {
        plans: p.plans,
        used: usedBy(template.id, p.abilities),
        onStop: () => p.onTemplateStop?.(template.id),
        shown: p.templateShown,
        take: p.templateTake,
        nameError: (name) => taken(p.templates, template.id, name),
        onVersion: p.onTemplateVersion,
        onPatch: (patch) => p.onTemplatePatch?.(template.id, patch),
        onEdit: () => p.onTemplateEdit?.(template.id),
        onRelease: () => p.onRelease?.(template.id),
      }),
      close: p.onTemplateClose,
    };
  }
  return null;
}

/** 1 件を頁で開いているか（頁の間は、画面の題とタブを出さない） */
export const detailOnPage = (p: OpsCatalogViewProps): boolean => p.place === "page" && openedOf(p) !== null;

export function CatalogDetail({ p }: { p: OpsCatalogViewProps }) {
  const opened = openedOf(p);
  if (!opened) return null;
  return (
    <ItemDetail
      view={opened.view}
      place={p.place ?? "side"}
      pageHref={p.itemHref(opened.id)}
      onPlace={p.onPlace}
      onClose={opened.close}
    />
  );
}
