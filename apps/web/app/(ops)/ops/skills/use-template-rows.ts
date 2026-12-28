"use client";
// 運営：配るもの（K-2032）の「テンプレ」の操作：ファイルを読んでデザインに起こす・作る・直す（次の版の下書き）・止める。
//   起こし方と誤りは下見と同じ（template-file.ts・template.ts）。PDF は中を読めないので受けない（下見の見本の形は、本物では出さない）
import { useState } from "react";
import { notify } from "@/components/k";
import {
  blankTemplateForm,
  formOfTemplate,
  templateFormErrors,
  usedBy,
  type TemplateForm,
  type TemplateFormErrors,
} from "@/features/V2/ops-catalog/template";
import {
  TemplateFileError,
  designOfFile,
  extOf,
  fileErrorText,
  kindOfFile,
  nameOfFile,
  pickedFile,
  wrongKindText,
} from "@/features/V2/ops-catalog/template-file";
import { templateContent } from "@/features/V2/ops-catalog/to-body";
import type { CatalogView } from "@/features/V2/ops-catalog/to-view";
import type { OpsCatalogViewProps } from "@/features/V2/ops-catalog/views";
import { jobs, type CatalogSend } from "./use-ops-catalog";

type Props = Pick<
  OpsCatalogViewProps,
  | "templateForm"
  | "templateErrors"
  | "onTemplateEdit"
  | "onTemplatePatch"
  | "onTemplateFormChange"
  | "onTemplateFile"
  | "onTemplateWrite"
  | "onTemplateFormSave"
  | "onTemplateFormClose"
  | "templateStopAsk"
  | "onTemplateStop"
  | "onTemplateStopConfirm"
  | "onTemplateStopClose"
>;

/** 選んだファイルをデザインに起こす。kind＝直しているテンプレの種類（作る時は null＝ファイルから決まる） */
async function raise(picked: File, only: TemplateForm["kind"] | null): Promise<Partial<TemplateForm>> {
  const file = await pickedFile(picked);
  const kind = kindOfFile(file.name);
  if (kind === null) throw new TemplateFileError(`${file.name} は、デザインに起こせない形式です`);
  if (extOf(file.name) === ".pdf")
    throw new TemplateFileError(`${file.name}：PDF は中を読めません。元の Word・Markdown・HTML を選んでください`);
  if (only !== null && kind !== only) throw new TemplateFileError(wrongKindText(file.name, only, kind));
  const { design, source } = await designOfFile(file);
  return { kind, base: nameOfFile(file.name), design, source };
}

export function useTemplateRows(
  view: CatalogView,
  send: CatalogSend["send"],
  open: (id: string) => void,
): { props: Props; create: () => void } {
  const [form, setForm] = useState<TemplateForm | null>(null);
  const [errors, setErrors] = useState<TemplateFormErrors>({});
  const [stopAsk, setStopAsk] = useState<string | null>(null);
  const rows = view.templates;
  const start = (next: TemplateForm | null): void => {
    setErrors({});
    setForm(next);
  };

  const onSave = (): void => {
    if (!form) return;
    const found = templateFormErrors(
      form,
      rows.filter((t) => t.id !== form.id).map((t) => t.name),
    );
    setErrors(found);
    if (Object.keys(found).length > 0 || !form.design) return;
    const name = form.name.trim();
    const { id } = form;
    const content = templateContent({ base: form.base.trim() || name, design: form.design, source: form.source });
    const made = (key: string | null, said: string, more: string): void => {
      setForm(null);
      if (key) open(key);
      notify(said, { description: more });
    };
    if (id === null) {
      const note = form.source ? `${form.source.file.name} から起こした` : "ここで書いた";
      return send(jobs.create({ kind: "template", name, plan_ids: form.plans, content, note }), (_, key) =>
        made(key, `テンプレ「${name}」の下書きを作りました`, "中身を確かめてから、版を出すと配られます"),
      );
    }
    send(
      jobs.edit(id, () => ({ name, plan_ids: form.plans, content, note: form.note.trim() })),
      () => made(id, `テンプレ「${name}」の下書きを保存しました`, "版を出すまで、いまの版を配ったままです"),
    );
  };

  const onFile = (picked: File): void => {
    if (!form) return;
    setErrors({});
    setForm({ ...form, reading: true });
    raise(picked, form.id === null ? null : form.kind).then(
      (part) =>
        setForm(
          (now) =>
            now && { ...now, ...part, reading: false, name: now.name.trim() === "" ? (part.base ?? "") : now.name },
        ),
      (e: unknown) => {
        // 読めない・起こせない時は、欄の下に訳を出す（前のデザインは残す＝受けない）
        setForm((now) => now && { ...now, reading: false });
        setErrors({ file: fileErrorText(e, picked.name) });
      },
    );
  };

  return {
    props: {
      templateForm: form,
      templateErrors: errors,
      onTemplateEdit: (id) => {
        const row = rows.find((t) => t.id === id);
        if (row) start(formOfTemplate(row));
      },
      onTemplatePatch: (id, { name, plans }) => {
        if (plans?.length === 0) return void notify("配るプランを 1 つ以上選んでください", { type: "error" });
        send(
          jobs.edit(id, () => ({
            ...(name === undefined ? {} : { name }),
            ...(plans === undefined ? {} : { plan_ids: plans }),
          })),
        );
      },
      onTemplateFormChange: start,
      onTemplateFile: onFile,
      onTemplateWrite: () =>
        form &&
        start({ ...form, kind: "mail", base: "", source: null, design: { kind: "mail", subject: "", paragraphs: [] } }),
      onTemplateFormSave: onSave,
      onTemplateFormClose: () => setForm(null),
      templateStopAsk: stopAsk,
      onTemplateStop: setStopAsk,
      onTemplateStopConfirm: () => {
        const row = rows.find((t) => t.id === stopAsk);
        setStopAsk(null);
        // スキルが使っている間は止めない（画面は止められない訳を出している。口も 409 で断る）
        if (!row || usedBy(row.id, view.abilities).length > 0) return;
        send(jobs.turn(row.id, false), () => notify(`${row.name} を配るのを止めました`));
      },
      onTemplateStopClose: () => setStopAsk(null),
    },
    create: () => start(blankTemplateForm(view.plans)),
  };
}
