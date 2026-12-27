"use client";
// 運営：配るもの の「テンプレを作る」「テンプレを直す」の小窓（K-2011）。見た目だけ（値と口は props・ファイルの中は読まない）。
//   作る：名前 → 形式を選ぶ → 使いみち → 入れ方（ファイルを上げる／その場で書く）→ 中身 → 配るプラン。作った物は下書き（v1）になり、版を出すと配られる。
//   直す：名前・使いみち・中身・この版で変えた事・配るプラン。直した中身は次の版の下書きになり、いまの版は配ったまま。誤りは欄の下。
//   ファイルを落とす所は共通の features/V2/drop-zone.tsx
import { useRef } from "react";
import { FileUp } from "lucide-react";
import { Button, Callout, Radio, RadioGroup, Select, TextArea, TextField } from "@/components/k";
import { DropZone } from "@/features/V2/drop-zone";
import { Stack } from "@/features/V2/parts";
import { type PlanName } from "./abilities";
import { FormDialog } from "./form-dialog";
import { PlanChecks } from "./plan-checks";
import { TEMPLATE_FORMAT, TEMPLATE_FORMAT_ORDER, headLabel, textLabel } from "./template";
import { type TemplateForm, type TemplateFormErrors } from "./template";

export interface TemplateFormDialogProps {
  form: TemplateForm;
  errors?: TemplateFormErrors | undefined;
  /** 配るプランの印の並び */
  plans: readonly PlanName[];
  onChange?: ((next: TemplateForm) => void) | undefined;
  onSave: (() => void) | undefined;
  onClose: (() => void) | undefined;
}

/** ファイルを上げる所：落とす所の中に「ファイルを選ぶ」（隠した input を開く。ファイルの名前だけを渡す） */
function FileField({ p }: { p: TemplateFormDialogProps }) {
  const picker = useRef<HTMLInputElement>(null);
  const f = p.form;
  const exts = TEMPLATE_FORMAT[f.format].ext;
  return (
    <Stack gap="sm">
      <DropZone
        title={f.file === "" ? "テンプレのファイルを、ここに置く" : f.file}
        note={`${TEMPLATE_FORMAT[f.format].label}で受けるファイル：${exts.join("・")}`}
      >
        <Button variant="outlined" icon={<FileUp size={14} />} onClick={() => picker.current?.click()}>
          {f.file === "" ? "ファイルを選ぶ" : "別のファイルを選ぶ"}
        </Button>
      </DropZone>
      <input
        ref={picker}
        type="file"
        accept={exts.join(",")}
        hidden
        aria-label="テンプレのファイル"
        onChange={(e) => {
          const file = e.target.files?.[0]?.name;
          e.target.value = "";
          if (file) p.onChange?.({ ...f, file });
        }}
      />
      {p.errors?.file ? <Callout tone="danger">{p.errors.file}</Callout> : null}
    </Stack>
  );
}

/** その場で書く所：頭の 1 行（メールの文＝件名・請求書＝備考）と中身 */
function WriteFields({ p }: { p: TemplateFormDialogProps }) {
  const f = p.form;
  const head = headLabel(f);
  const text = textLabel(f);
  return (
    <>
      {head ? (
        <TextField
          label={head}
          name="template-head"
          required={head === "件名"}
          value={f.head}
          error={p.errors?.head}
          onChange={(e) => p.onChange?.({ ...f, head: e.target.value })}
        />
      ) : null}
      <TextArea
        label={text.label}
        hint={text.hint}
        name="template-text"
        required
        value={f.text}
        error={p.errors?.text}
        onChange={(e) => p.onChange?.({ ...f, text: e.target.value })}
      />
    </>
  );
}

export function TemplateFormDialog(p: TemplateFormDialogProps) {
  const f = p.form;
  const adding = f.id === null;
  return (
    <FormDialog
      wide
      title={adding ? "テンプレを作る" : "テンプレを直す"}
      subtitle={
        adding
          ? "スキルが作る物の書式を 1 つ作ります。作った物は下書きになり、版を出すと配られます"
          : "直した中身は、次の版の下書きになります。版を出すまで、いまの版を配ったままです"
      }
      saveLabel={adding ? "下書きを作る" : "下書きに保存する"}
      onSave={p.onSave}
      onClose={p.onClose}
    >
      <Stack>
        <TextField
          label="テンプレの名前"
          name="template-name"
          required
          value={f.name}
          error={p.errors?.name}
          onChange={(e) => p.onChange?.({ ...f, name: e.target.value })}
        />
        {adding ? (
          <Select
            label="形式"
            name="template-format"
            required
            options={TEMPLATE_FORMAT_ORDER.map((k) => ({ value: k, label: TEMPLATE_FORMAT[k].label }))}
            value={f.format}
            onValueChange={(v) =>
              p.onChange?.({ ...f, format: TEMPLATE_FORMAT_ORDER.find((k) => k === v) ?? f.format, file: "" })
            }
          />
        ) : null}
        <TextField
          label="使いみち"
          hint="どのスキルの書式か"
          name="template-use"
          required
          value={f.use}
          error={p.errors?.use}
          onChange={(e) => p.onChange?.({ ...f, use: e.target.value })}
        />
        {adding ? (
          <RadioGroup
            legend="入れ方"
            name="template-how"
            value={f.how}
            onValueChange={(v) => p.onChange?.({ ...f, how: v === "file" ? "file" : "write" })}
          >
            <Radio value="write" description="この小窓の中で、中身を書きます">
              その場で書く
            </Radio>
            <Radio value="file" description="手元で作ったファイルを 1 つ上げます">
              ファイルを上げる
            </Radio>
          </RadioGroup>
        ) : null}
        {f.how === "file" ? <FileField p={p} /> : <WriteFields p={p} />}
        {adding ? null : (
          <TextField
            label="この版で変えた事"
            name="template-note"
            required
            value={f.note}
            error={p.errors?.note}
            onChange={(e) => p.onChange?.({ ...f, note: e.target.value })}
          />
        )}
        <PlanChecks
          name="template"
          plans={p.plans}
          value={f.plans}
          error={p.errors?.plans}
          onChange={(plans) => p.onChange?.({ ...f, plans })}
        />
      </Stack>
    </FormDialog>
  );
}
