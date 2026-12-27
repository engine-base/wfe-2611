"use client";
// 運営：配るもの の「テンプレを作る」「テンプレを直す」の小窓（K-2011・決める人 2026-12-27「中身を 1 行ずつ書くとかじゃなくて、ちゃんと出さないと」）。見た目だけ（値と口は props）。
//   テンプレは実物のファイル。作る：名前 → ファイルを上げる → 上げた物が、その場で実物の形で見える（PDF・書類・表・スライド・メールの文・会社モデルの定義）→ 配るプラン。
//   「中身（1 行ずつ）」の文字の欄は置かない。形式は、上げたファイルの拡張子から自動で入る（同じ拡張子を受ける形式が 2 つ在る時だけ、選び直せる）。
//   その場で作る道は、メールの文だけ（メールは文そのものが実物）：できあがりの形の上で、件名と文面を押して直す（template-preview.tsx の onMail）。
//   どのスキルが使うかは、ここでは決めない（スキルの中身の「使えるテンプレ」で選ぶ）。
//   直す：名前・ファイルの差し替え（メールの文は、できあがりの形の上で直す）・この版で変えた事・配るプラン。直した物は次の版の下書きになり、いまの版は配ったまま。誤りは欄の下。
//   ファイルを落とす所は共通の features/V2/drop-zone.tsx。ファイルを読むのは入れ物（use-templates.ts → template-file.ts）
import { useRef } from "react";
import { FileUp, PenLine } from "lucide-react";
import { Badge, Button, Callout, Select, TextField } from "@/components/k";
import { DropZone } from "@/features/V2/drop-zone";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { type PlanName } from "./abilities";
import { FormDialog } from "./form-dialog";
import { PlanChecks } from "./plan-checks";
import { TEMPLATE_FORMAT, type TemplateBody, type TemplateForm, type TemplateFormErrors } from "./template";
import { TEMPLATE_EXT, fileSizeText, formatsOf } from "./template-file";
import { TemplatePreview } from "./template-preview";

export interface TemplateFormDialogProps {
  form: TemplateForm;
  errors?: TemplateFormErrors | undefined;
  /** 配るプランの印の並び */
  plans: readonly PlanName[];
  onChange?: ((next: TemplateForm) => void) | undefined;
  /** ファイルを選んだ時（入れ物が読んで、形式と実物の見え方を入れる） */
  onFile?: ((file: File) => void) | undefined;
  /** 「ファイルなしで、メールの文をここで書く」を押した時 */
  onWrite?: (() => void) | undefined;
  onSave: (() => void) | undefined;
  onClose: (() => void) | undefined;
}

/** ファイルを上げる所：落とす所の中に「ファイルを選ぶ」（隠した input を開く）。作る時だけ、メールの文をここで書く道も出す */
function FileField({ p }: { p: TemplateFormDialogProps }) {
  const picker = useRef<HTMLInputElement>(null);
  const f = p.form;
  return (
    <Stack gap="sm">
      <DropZone
        title={f.file ? `${f.file.name}（${fileSizeText(f.file.size)}）` : "テンプレのファイルを、ここに置く"}
        note={`受けるファイル：${TEMPLATE_EXT.join("・")}（形式は、ファイルから自動で入ります）`}
      >
        <Button
          variant="outlined"
          icon={<FileUp size={14} />}
          loading={f.reading ?? false}
          onClick={() => picker.current?.click()}
        >
          {f.file ? "別のファイルに差し替える" : "ファイルを選ぶ"}
        </Button>
        {f.id === null && !f.file ? (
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
        aria-label="テンプレのファイル"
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

/** 上げた物の実物：形式（自動）と、できあがりの形 */
function Real({ p, body }: { p: TemplateFormDialogProps; body: TemplateBody }) {
  const f = p.form;
  if (!f.file) return null;
  const fits = formatsOf(f.file.name);
  const editable = f.write === true && body.kind === "mail";
  return (
    <Stack gap="sm">
      {fits.length > 1 ? (
        <Select
          label="形式"
          name="template-format"
          description="ファイルから自動で入れました。違う時は選び直せます"
          options={fits.map((k) => ({ value: k, label: TEMPLATE_FORMAT[k].label }))}
          value={f.format}
          onValueChange={(v) => {
            const format = fits.find((k) => k === v);
            if (format && format !== f.format) p.onChange?.({ ...f, format });
          }}
        />
      ) : (
        <Inline>
          <Note>形式（ファイルから自動）</Note>
          <Badge>{TEMPLATE_FORMAT[f.format].label}</Badge>
        </Inline>
      )}
      <Note>
        {editable
          ? "できあがりの形です。件名と文面の行を押すと、そのまま直せます。"
          : "上げたファイルの実物です。自分のAIは、この実物を見て、同じ形で作ります。"}
      </Note>
      <TemplatePreview
        file={f.file}
        body={body}
        onMail={editable ? (next) => p.onChange?.({ ...f, body: next }) : undefined}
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
          ? "テンプレの実物のファイルを 1 つ上げます。作った物は下書きになり、版を出すと配られます。どのスキルで使うかは、スキルの「使えるテンプレ」で選びます"
          : "差し替えた実物は、次の版の下書きになります。版を出すまで、いまの版を配ったままです"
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
        {f.body ? <Real p={p} body={f.body} /> : null}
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
