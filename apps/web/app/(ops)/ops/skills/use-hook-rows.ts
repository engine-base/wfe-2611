"use client";
// 運営：配るもの（K-2032）の「フック」の操作：足す小窓・直す（次の版の下書き）・止める／効かせる。誤りの出し方は下見と同じ（forms.ts の hookErrors）
import { useState } from "react";
import { notify } from "@/components/k";
import { hookErrors } from "@/features/V2/ops-catalog/forms";
import type { HookDraftErrors } from "@/features/V2/ops-catalog/hooks";
import { editedHook } from "@/features/V2/ops-catalog/shape";
import { hookContent, hookOfForm, hoursOk } from "@/features/V2/ops-catalog/to-body";
import { toView, type CatalogView } from "@/features/V2/ops-catalog/to-view";
import type { HookDraft, OpsCatalogViewProps } from "@/features/V2/ops-catalog/views";
import { jobs, type CatalogSend } from "./use-ops-catalog";

const HOURS = "時間は「22:00〜7:00」の形で入れてください";
const BLANK: Omit<HookDraft, "skills" | "workspaces"> = {
  name: "",
  scope: "all",
  target: "",
  action: "block",
  hours: "22:00〜7:00",
  message: "",
};
type Props = Pick<
  OpsCatalogViewProps,
  "hookNew" | "hookErrors" | "onHookNewChange" | "onHookNewSave" | "onHookNewClose" | "onHookPatch" | "onHookToggle"
>;

export function useHookRows(
  view: CatalogView,
  send: CatalogSend["send"],
  open: (id: string) => void,
): { props: Props; create: () => void } {
  const [draft, setDraft] = useState<HookDraft | null>(null);
  const [errors, setErrors] = useState<HookDraftErrors>({});

  const onSave = (): void => {
    if (!draft) return;
    const found: HookDraftErrors = {
      ...(draft.action === "quiet" && !hoursOk(draft.hours) ? { hours: HOURS } : {}),
      ...hookErrors(draft),
    };
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const name = draft.name.trim();
    if (view.hooks.some((h) => h.name === name))
      return setErrors({ name: "同じ名前のフックがもう在ります。別の名前にしてください" });
    send(jobs.create({ kind: "hook", name, plan_ids: [], content: hookOfForm(draft), note: "作り始めた" }), (_, id) => {
      setDraft(null);
      notify(`フック「${name}」の下書きを作りました`, {
        description: "まだ効いていません。止める訳と条件を書いてから、版をかけると効きます",
      });
      if (id) open(id);
    });
  };

  return {
    props: {
      hookNew: draft,
      hookErrors: errors,
      onHookNewChange: (next) => {
        setDraft(next);
        setErrors({});
      },
      onHookNewSave: onSave,
      onHookNewClose: () => setDraft(null),
      onHookPatch: (id, patch) => {
        const { name, ...content } = patch;
        send(
          jobs.edit(id, (now) => {
            const v = toView(now);
            const row = v.hooks.find((h) => h.id === id);
            if (!row) return null;
            if (Object.keys(content).length === 0) return name === undefined ? null : { name };
            const next = hookContent(editedHook(row, patch, "", v.abilities, 0), v.abilities, v.hookPlaces);
            return next && { ...(name === undefined ? {} : { name }), content: next };
          }),
        );
      },
      onHookToggle: (id, on) => {
        const row = view.hooks.find((h) => h.id === id);
        // 下書き（まだ版をかけていない物）は、入り切りできない：効かせるのは「版をかける」だけ
        if (!row || row.state === "draft") return;
        send(jobs.turn(id, on), () =>
          notify(on ? `フック「${row.name}」を、もう一度効かせました` : `フック「${row.name}」を止めました`),
        );
      },
    },
    create: () => {
      setErrors({});
      setDraft({
        ...BLANK,
        skills: view.abilities.filter((a) => a.state !== "stopped").map((a) => ({ value: a.id, label: a.name })),
        workspaces: view.hookPlaces.map((w) => ({ value: w.id, label: w.name })),
      });
    },
  };
}
