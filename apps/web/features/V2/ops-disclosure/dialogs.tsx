"use client";
// 運営：開示資料の小窓 2 つ（K-2026）。値と押したときの関数を props で受けて描くだけ（口は呼ばない）。
//   PublishConfirm：新しい版を出す・前の版に戻すの前の確かめ（全社に出て取り消せない）
//   SubprocessorDialog：サブプロセッサを足す（会社・目的・所在・扱うデータ・有効になる日）
import { Button, Callout, Dialog, TextField } from "@/components/k";
import { Note, Stack } from "@/features/V2/parts";
import { subFormBlank, type SubprocessorForm } from "./disclosure-shape";

export const PUBLISH_GO = "出す（全社にお知らせ）";

export interface PublishConfirmProps {
  /** 「第 8 版を出す」「第 6 版に戻す」 */
  title: string;
  /** その版の何が変わったかの字 */
  changed: string;
  /** 口の断りの文（無ければ出さない） */
  error?: string | null;
  /** 断りに付く名前（知らせる日数が足りないサブプロセッサ） */
  errorNames?: readonly string[];
  busy?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}

export function PublishConfirm(p: PublishConfirmProps) {
  const busy = p.busy === true;
  return (
    <Dialog
      open
      title={p.title}
      onOpenChange={(o) => {
        if (!o && !busy) p.onCancel();
      }}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={p.onCancel}>
            やめる
          </Button>
          <Button loading={busy} onClick={p.onSubmit}>
            {PUBLISH_GO}
          </Button>
        </>
      }
    >
      <Stack>
        {p.error ? (
          <Callout tone="danger">
            {p.error}
            {p.errorNames && p.errorNames.length > 0 ? `（${p.errorNames.join("・")}）` : ""}
          </Callout>
        ) : null}
        <Note>{p.changed}</Note>
        <Callout>出すと、全社にお知らせが出ます。取り消せません</Callout>
      </Stack>
    </Dialog>
  );
}

export interface SubprocessorDialogProps {
  form: SubprocessorForm;
  onChange: (key: keyof SubprocessorForm, value: string) => void;
  /** 有効になる日の欄の min（最初の版を出す前は付けない） */
  minEffective?: string | undefined;
  /** 何日前に知らせるか（運営が決めた値） */
  noticeDays: number;
  error?: string | null;
  busy?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}

const FIELDS: readonly { key: keyof SubprocessorForm; label: string }[] = [
  { key: "name", label: "会社" },
  { key: "purpose", label: "目的" },
  { key: "region", label: "所在" },
  { key: "data", label: "扱うデータ" },
];

export function SubprocessorDialog(p: SubprocessorDialogProps) {
  const busy = p.busy === true;
  return (
    <Dialog
      open
      title="サブプロセッサを足す"
      onOpenChange={(o) => {
        if (!o && !busy) p.onCancel();
      }}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={p.onCancel}>
            やめる
          </Button>
          <Button loading={busy} disabled={subFormBlank(p.form)} onClick={p.onSubmit}>
            足す
          </Button>
        </>
      }
    >
      <Stack>
        {p.error ? <Callout tone="danger">{p.error}</Callout> : null}
        {FIELDS.map((f) => (
          <TextField
            key={f.key}
            label={f.label}
            name={f.key}
            required
            value={p.form[f.key]}
            readOnly={busy}
            onChange={(e) => p.onChange(f.key, e.target.value)}
          />
        ))}
        <TextField
          label="有効になる日"
          name="from"
          type="date"
          required
          value={p.form.from}
          readOnly={busy}
          {...(p.minEffective ? { min: p.minEffective } : {})}
          onChange={(e) => p.onChange("from", e.target.value)}
        />
        <Note>
          {p.minEffective
            ? `有効になる ${p.noticeDays} 日前に全社へお知らせします`
            : "最初の版を出すと、全社に知らせます"}
        </Note>
      </Stack>
    </Dialog>
  );
}
