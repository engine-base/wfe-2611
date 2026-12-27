"use client";
// 運営：配るもの の「テンプレを作る」「テンプレを直す」の小窓（K-2011・決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにする」）。見た目だけ（値と口は props）。
//   テンプレの正本はデザイン。作る：名前 → 手元のファイル（PDF・Word など）を上げる → それを元にデザインに起こす → 起こしたデザインが、その場で紙の形で見える → 配るプラン。
//   形式を選ぶ欄は無い（形式は、取り出す時に選ぶ）。種類（紙の書類・メールの文・会社モデルの定義）は、上げたファイルから決まる。出せる形式の一覧を、見せるだけ。
//   字として読める物は、本当に読んで起こす。PDF は、下絵では中を読めないので、起こした後の見本の形を出し、そうである事を帯で出す（上げた PDF を画像にはしない）。
//   起こしたデザインは、紙の上で字を押して直せる（template-preview.tsx の onDesign。会社モデルの定義は、ここでは直せない＝ファイルを上げ直す）。
//   ファイルなしで作る道は、メールの文だけ（紙の上で、件名と文面を書く）。
//   どのスキルが使うかは、ここでは決めない（スキルの中身の「使えるテンプレ」で選ぶ）。
//   直す：名前・デザイン（紙の上で直す／別のファイルから起こし直す）・この版で変えた事・配るプラン。直した物は次の版の下書きになり、いまの版は配ったまま。誤りは欄の下。
//   ファイルを落とす所は共通の features/V2/drop-zone.tsx。ファイルを読んで起こすのは入れ物（use-templates.ts → template-file.ts）
import { useRef } from "react";
import { FileUp, PenLine } from "lucide-react";
import { Badge, Button, Callout, TextField } from "@/components/k";
import { DropZone } from "@/features/V2/drop-zone";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { type PlanName } from "./abilities";
import { FormDialog } from "./form-dialog";
import { PlanChecks } from "./plan-checks";
import { type TemplateForm, type TemplateFormErrors } from "./template";
import { TEMPLATE_KIND, type TemplateDesign } from "./template-design";
import { TEMPLATE_EXT, fileSizeText } from "./template-file";
import { outsText } from "./template-out";
import { TemplatePreview } from "./template-preview";

export interface TemplateFormDialogProps {
  form: TemplateForm;
  errors?: TemplateFormErrors | undefined;
  /** 配るプランの印の並び */
  plans: readonly PlanName[];
  onChange?: ((next: TemplateForm) => void) | undefined;
  /** ファイルを選んだ時（入れ物が読んで、デザインに起こす） */
  onFile?: ((file: File) => void) | undefined;
  /** 「ファイルなしで、メールの文をここで書く」を押した時 */
  onWrite?: (() => void) | undefined;
  onSave: (() => void) | undefined;
  onClose: (() => void) | undefined;
}

/** ファイルを上げる所：落とす所の中に「ファイルを選ぶ」（隠した input を開く）。まだデザインが無い時だけ、メールの文をここで書く道も出す */
function FileField({ p }: { p: TemplateFormDialogProps }) {
  const picker = useRef<HTMLInputElement>(null);
  const f = p.form;
  return (
    <Stack gap="sm">
      <DropZone
        title={
          f.source
            ? `${f.source.file.name}（${fileSizeText(f.source.file.size)}）から起こしました`
            : "手元のファイルを、ここに置く（デザインに起こします）"
        }
        note={`起こせるファイル：${TEMPLATE_EXT.join("・")}（形式は、取り出す時に選びます）`}
      >
        <Button
          variant="outlined"
          icon={<FileUp size={14} />}
          loading={f.reading ?? false}
          onClick={() => picker.current?.click()}
        >
          {f.design ? "別のファイルから起こし直す" : "ファイルを選ぶ"}
        </Button>
        {f.id === null && !f.design ? (
          <Button variant="ghost" icon={<PenLine size={14} />} onClick={p.onWrite}>
            ファイルなしで、メールの文をここで書く
          </Button>
        ) : null}
      </DropZone>
      <input
        ref={picker}
        type="file"
        accept={TEMPLATE_EXT.join(",")}
        hidden
        aria-label="デザインに起こすファイル"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) p.onFile?.(file);
        }}
      />
      {p.errors?.file ? <Callout tone="danger">{p.errors.file}</Callout> : null}
    </Stack>
  );
}

/** 起こしたデザイン：種類と出せる形式（見せるだけ）・どう起こしたか・紙の形（字を押して直せる） */
function Design({ p, design }: { p: TemplateFormDialogProps; design: TemplateDesign }) {
  const f = p.form;
  const editable = design.kind !== "model";
  return (
    <Stack gap="sm">
      <Inline>
        <Note>種類</Note>
        <Badge>{TEMPLATE_KIND[design.kind]}</Badge>
        <Note>{`出せる形式：${outsText(design.kind)}（取り出す時に選びます）`}</Note>
      </Inline>
      {f.source?.raised === "sample" ? (
        <Callout tone="warn" title="下に出ているのは、見本の形です">
          {f.source.how}
        </Callout>
      ) : f.source ? (
        <Note>{f.source.how}</Note>
      ) : null}
      <Note>
        {editable
          ? "デザインです。紙の上の字を押すと、そのまま直せます。〔 〕の中は、差し込む欄です。"
          : "デザインです。会社モデルの定義は、ここでは直せません。直した .json を上げ直します。"}
      </Note>
      <TemplatePreview
        design={design}
        onDesign={editable ? (next) => p.onChange?.({ ...f, design: next }) : undefined}
      />
    </Stack>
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
          ? "手元のファイルを 1 つ上げると、それを元にデザインに起こします。作った物は下書きになり、版を出すと配られます。どのスキルで使うかは、スキルの「使えるテンプレ」で選びます"
          : "直したデザインは、次の版の下書きになります。版を出すまで、いまの版を配ったままです"
      }
      saveLabel={adding ? "下書きを作る" : "下書きに保存する"}
      saveDisabled={f.reading ?? false}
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
        <FileField p={p} />
        {f.design ? <Design p={p} design={f.design} /> : null}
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
