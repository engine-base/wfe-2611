"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：テンプレの行・一覧の絞り込みの条件・中身の小窓（見ている版）・作る／直すの小窓・版を配る確かめ を持つ。
//   行を押す → 中身が開く（本体のチケットの詳細と同じ形）→ 版の履歴で前の版と今の版を切り替える／題名・配るプランはその場で直せる（次の版の下書きになる）／
//   「中身を直す」→ 小窓 → 次の版の下書きが頭に入る／「版を出す」→ 確かめ → 配ると版が上がる。
//   頭の「テンプレを作る」→ 小窓（形式・入れ方）→ 下書きの行が増えて中身が開く。保存はしない（その場で表と中身が替わる）。決まりは template.ts。口は呼ばない
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import type { PlanName } from "./abilities";
import { TEMPLATE_FILTER_NONE, blankTemplateForm, editedTemplate, formOfTemplate, releasedTemplate } from "./template";
import { stoppedTemplate, touchedTemplate, usedBy } from "./template";
import { templateFormErrors, templateOfForm, templateRelease } from "./template";
import type { CatalogTemplate, TemplateFilter, TemplateForm, TemplateFormErrors } from "./template";
import type { OpsCatalogViewProps, ReleaseDraft } from "./views";

type TemplateProps = Pick<
  OpsCatalogViewProps,
  | "templates"
  | "templateFilter"
  | "onTemplateFilter"
  | "openTemplate"
  | "templateShown"
  | "onTemplateOpen"
  | "onTemplateClose"
  | "onTemplateVersion"
  | "templateForm"
  | "templateErrors"
  | "onTemplateEdit"
  | "onTemplatePatch"
  | "onTemplateFormChange"
  | "onTemplateFormSave"
  | "onTemplateFormClose"
  | "templateStopAsk"
  | "onTemplateStop"
  | "onTemplateStopConfirm"
  | "onTemplateStopClose"
>;

export interface CatalogTemplates {
  /** 画面に渡す値と口 */
  props: TemplateProps;
  /** 版を配る確かめの中身（テンプレの確かめを開いている時だけ） */
  release: ReleaseDraft | null;
  /** 「版を出す」を押した時。テンプレの id なら確かめを開いて true（ほかの表の id なら何もせず false） */
  askRelease: (id: string) => boolean;
  confirmRelease: () => void;
  closeRelease: () => void;
  /** 頭の「テンプレを作る」を押した時 */
  create: () => void;
}

/** init＝最初の値（状態の入口ごと）・defs＝いまのプランの並び・today＝配った日・作った日に書く字（「12/27」） */
export function useCatalogTemplates(
  init: OpsCatalogViewProps,
  defs: readonly PlanName[],
  today: string,
  /** スキル（止める時に、使っているスキルが在るかを確かめる） */
  skills: readonly { name: string; templates: readonly string[] }[],
): CatalogTemplates {
  const [rows, setRows] = useState<readonly CatalogTemplate[]>(init.templates);
  const [filter, setFilter] = useState<TemplateFilter>(init.templateFilter ?? TEMPLATE_FILTER_NONE);
  const [opened, setOpened] = useState<string | null>(init.openTemplate ?? null);
  const [shown, setShown] = useState<string | null>(init.templateShown ?? null);
  const [form, setForm] = useState<TemplateForm | null>(init.templateForm ?? null);
  const [errs, setErrs] = useState<TemplateFormErrors>(init.templateErrors ?? {});
  const [releasing, setReleasing] = useState<string | null>(init.releaseTemplate ?? null);
  const [stopAsk, setStopAsk] = useState<string | null>(init.templateStopAsk ?? null);
  const count = useRef(0);

  const open = (id: string | null): void => {
    setOpened(id);
    setShown(null);
  };
  const releaseRow = rows.find((t) => t.id === releasing);

  const onSave = (): void => {
    if (!form) return;
    const errors = templateFormErrors(
      form,
      rows.filter((t) => t.id !== form.id).map((t) => t.name),
    );
    setErrs(errors);
    if (Object.keys(errors).length > 0) return;
    const name = form.name.trim();
    const before = rows.find((t) => t.id === form.id);
    setForm(null);
    if (before) {
      const next = editedTemplate(before, form, today);
      setRows(rows.map((t) => (t.id === before.id ? next : t)));
      open(before.id);
      notify(`テンプレ「${name}」の ${next.versions[0]?.v ?? "次の版"} の下書きを保存しました`, {
        description: "版を出すまで、いまの版を配ったままです",
      });
      return;
    }
    count.current += 1;
    const id = `new-template-${count.current}`;
    setRows([...rows, templateOfForm(form, id, today)]);
    open(id);
    notify(`テンプレ「${name}」の下書きを作りました`, { description: "中身を確かめてから、版を出すと配られます" });
  };

  return {
    props: {
      templates: rows,
      templateFilter: filter,
      onTemplateFilter: setFilter,
      openTemplate: opened,
      templateShown: shown,
      onTemplateOpen: open,
      onTemplateClose: () => open(null),
      onTemplateVersion: setShown,
      templateForm: form,
      templateErrors: errs,
      onTemplateEdit: (id) => {
        const row = rows.find((t) => t.id === id);
        if (!row) return;
        setErrs({});
        setForm(formOfTemplate(row));
      },
      onTemplatePatch: (id, patch) => {
        if (patch.plans && patch.plans.length === 0) {
          notify("配るプランを 1 つ以上選んでください", { type: "error" });
          return;
        }
        setRows(rows.map((t) => (t.id === id ? touchedTemplate(t, patch, today) : t)));
      },
      onTemplateFormChange: (next) => {
        setForm(next);
        setErrs({});
      },
      onTemplateFormSave: onSave,
      onTemplateFormClose: () => setForm(null),
      templateStopAsk: stopAsk,
      onTemplateStop: setStopAsk,
      onTemplateStopConfirm: () => {
        const row = rows.find((t) => t.id === stopAsk);
        setStopAsk(null);
        // スキルが 1 つでも使っている間は止めない（画面は止められない訳を出している）
        if (!row || usedBy(row.id, skills).length > 0) return;
        setRows(rows.map((t) => (t.id === row.id ? stoppedTemplate(t) : t)));
        notify(`${row.name} を配るのを止めました`);
      },
      onTemplateStopClose: () => setStopAsk(null),
    },
    release: releaseRow ? templateRelease(releaseRow, defs) : null,
    askRelease: (id) => {
      if (!rows.some((t) => t.id === id)) return false;
      setReleasing(id);
      return true;
    },
    confirmRelease: () => {
      if (!releaseRow) return;
      const draft = templateRelease(releaseRow, defs);
      setRows(rows.map((t) => (t.id === releaseRow.id ? releasedTemplate(t, today) : t)));
      setReleasing(null);
      setShown(null);
      notify(`${draft.name} の ${draft.to} を配りました`);
    },
    closeRelease: () => setReleasing(null),
    create: () => {
      setErrs({});
      setForm(blankTemplateForm(defs));
    },
  };
}
