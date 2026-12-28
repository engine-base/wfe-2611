"use client";
// 運営：配るもの の下絵の入れ物の一部（K-2011）：テンプレの行・一覧の絞り込みの条件・中身の小窓（見ている版）・作る／直すの小窓・版を配る確かめ を持つ。
//   行を押す → 中身が開く（本体のチケットの詳細と同じ形）→ 版の履歴で前の版と今の版を切り替える／題名・配るプランはその場で直せる（次の版の下書きになる）／
//   「中身を直す」→ 小窓 → 次の版の下書きが頭に入る／「版を出す」→ 確かめ → 配ると版が上がる。
//   頭の「テンプレを作る」→ 小窓（手元のファイルを上げる → デザインに起こし、紙の形で見える）→ 下書きの行が増えて中身が開く。ファイルを読んで起こすのはここ（template-file.ts）。
//   起こしたデザインは、紙の上で字を直せる。保存はしない（その場で表と中身が替わる）。決まりは template.ts。口は呼ばない
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import type { PlanName } from "./abilities";
import { TEMPLATE_FILTER_NONE, blankTemplateForm, editedTemplate, formOfTemplate, releasedTemplate } from "./template";
import { stoppedTemplate, touchedTemplate, usedBy } from "./template";
import { templateFormErrors, templateOfForm, templateRelease } from "./template";
import type { CatalogTemplate, TemplateFilter, TemplateForm, TemplateFormErrors } from "./template";
import { TemplateFileError, designOfFile, fileErrorText, kindOfFile } from "./template-file";
import { nameOfFile, pickedFile, wrongKindText } from "./template-file";
import type { OpsCatalogViewProps, ReleaseDraft, TemplateFormKeys } from "./views";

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
  | TemplateFormKeys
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

/** 欄の面を閉じる口と、止める確かめの開閉（下見と本体の入れ物が同じ物を渡す） */
export const stopWindow = (
  stopAsk: string | null,
  setStopAsk: (id: string | null) => void,
  closeForm: () => void,
): Required<
  Pick<OpsCatalogViewProps, "onTemplateFormClose" | "templateStopAsk" | "onTemplateStop" | "onTemplateStopClose">
> => ({
  onTemplateFormClose: closeForm,
  templateStopAsk: stopAsk,
  onTemplateStop: setStopAsk,
  onTemplateStopClose: () => setStopAsk(null),
});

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
    const made = templateOfForm(form, id, today);
    if (!made) return;
    setRows([...rows, made]);
    open(id);
    notify(`テンプレ「${name}」の下書きを作りました`, { description: "中身を確かめてから、版を出すと配られます" });
  };

  /** ファイルを選んだ：境界で確かめて読み、デザインに起こす（種類は拡張子から）。読めない・起こせない時は、欄の下に訳を出す（前のデザインは残す＝受けない） */
  const onFile = (picked: File): void => {
    if (!form) return;
    const fail = (e: unknown): void => {
      setForm((now) => (now ? { ...now, reading: false } : now));
      setErrs({ file: fileErrorText(e, picked.name) });
    };
    setErrs({});
    setForm({ ...form, reading: true });
    pickedFile(picked)
      .then(async (file) => {
        const kind = kindOfFile(file.name);
        if (kind === null) throw new TemplateFileError(`${file.name} は、デザインに起こせない形式です`);
        // 直す時は、テンプレの種類は変えない（別の種類に起こすファイルは受けない）
        if (form.id !== null && kind !== form.kind)
          throw new TemplateFileError(wrongKindText(file.name, form.kind, kind));
        const { design, source } = await designOfFile(file);
        setForm((now) =>
          now
            ? {
                ...now,
                reading: false,
                kind,
                base: nameOfFile(file.name),
                design,
                source,
                name: now.name.trim() === "" ? nameOfFile(file.name) : now.name,
              }
            : now,
        );
      })
      .catch(fail);
  };

  /** 小窓の値を替えた（名前・紙の上で直したデザイン・この版で変えた事・配るプラン） */
  const onFormChange = (next: TemplateForm): void => {
    setErrs({});
    setForm(next);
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
      onTemplateFormChange: onFormChange,
      onTemplateFile: onFile,
      onTemplateWrite: () => {
        if (!form) return;
        setErrs({});
        setForm({
          ...form,
          kind: "mail",
          base: "",
          source: null,
          design: { kind: "mail", subject: "", paragraphs: [] },
        });
      },
      onTemplateFormSave: onSave,
      ...stopWindow(stopAsk, setStopAsk, () => setForm(null)),
      onTemplateStopConfirm: () => {
        const row = rows.find((t) => t.id === stopAsk);
        setStopAsk(null);
        // スキルが 1 つでも使っている間は止めない（画面は止められない訳を出している）
        if (!row || usedBy(row.id, skills).length > 0) return;
        setRows(rows.map((t) => (t.id === row.id ? stoppedTemplate(t) : t)));
        notify(`${row.name} を配るのを止めました`);
      },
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
