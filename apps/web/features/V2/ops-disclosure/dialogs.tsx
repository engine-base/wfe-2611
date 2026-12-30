"use client";
// 運営：開示資料の小窓 3 つ（K-2026・K-2063）。値と押したときの関数を props で受けて描くだけ（口は呼ばない）。
//   PublishConfirm：新しい版を出す・前の版に戻すの前の確かめ（全社に出て取り消せない）
//   SubprocessorDialog：サブプロセッサを足す（会社・目的・所在・扱うデータ・有効になる日）
//   DpaDialog：DPA の雛形を置く・差し替える（PDF・法務が確かめた日・確かめた中身）
import { Button, Callout, Dialog, TextField } from "@/components/k";
import { DropZone } from "@/features/V2/drop-zone";
import { FilePick } from "@/features/V2/knowledge-upload/views";
import { Item, List, Note, Stack } from "@/features/V2/parts";
import {
  DPA_NOTE_MAX,
  PDF_TYPE,
  SUB_MAX,
  dpaDayProblem,
  dpaFileText,
  dpaFormReady,
  dpaLimit,
  subFormBlank,
  type DpaForm,
  type SubprocessorForm,
} from "./disclosure-shape";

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

const FIELDS: readonly { key: keyof typeof SUB_MAX; label: string }[] = [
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
            maxLength={SUB_MAX[f.key]}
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

/** 置く小窓の進み：入れている・PDF を上げている（やめると止まる）・口が確かめて置いている（もう止められない） */
export type DpaPhase = "idle" | "uploading" | "placing";
const DPA_PHASE_TEXT: Record<Exclude<DpaPhase, "idle">, string> = {
  uploading: "PDF を上げています…「やめる」を押すと、置かずに止まります",
  placing: "PDF を確かめて置いています…",
};

export interface DpaDialogProps {
  /** もう雛形が在る（差し替える） */
  replacing: boolean;
  form: DpaForm;
  /** 選んだ・落としたファイル（1 つ目だけ使う） */
  onFile: (file: File) => void;
  onChange: (key: "checkedOn" | "note", value: string) => void;
  /** 置ける大きさの上限（口の値） */
  maxBytes: number;
  /** 日の欄の max（日本の今日） */
  today: string;
  phase?: DpaPhase;
  error?: string | null;
  onCancel: () => void;
  onSubmit: () => void;
}

export function DpaDialog(p: DpaDialogProps) {
  const phase = p.phase ?? "idle";
  const busy = phase !== "idle";
  const pick = (files: File[]): void => {
    if (!busy && files[0]) p.onFile(files[0]);
  };
  return (
    <Dialog
      open
      title={p.replacing ? "雛形を差し替える" : "雛形を置く"}
      onOpenChange={(o) => {
        if (!o && phase !== "placing") p.onCancel();
      }}
      actions={
        <>
          <Button variant="outlined" disabled={phase === "placing"} onClick={p.onCancel}>
            やめる
          </Button>
          <Button loading={busy} disabled={!dpaFormReady(p.form, p.today)} onClick={p.onSubmit}>
            {p.replacing ? "差し替える" : "置く"}
          </Button>
        </>
      }
    >
      <Stack>
        {p.error ? <Callout tone="danger">{p.error}</Callout> : null}
        <DropZone title="ここに PDF を落とす、または選ぶ" note={dpaLimit(p.maxBytes)} onFiles={pick}>
          <FilePick disabled={busy} multiple={false} accept={PDF_TYPE} label="DPA の雛形の PDF" onFiles={pick} />
        </DropZone>
        {p.form.file ? (
          <List label="選んだファイル">
            <Item title={dpaFileText(p.form.file)} />
          </List>
        ) : null}
        <TextField
          label="法務が確かめた日"
          name="checked_on"
          type="date"
          required
          max={p.today}
          value={p.form.checkedOn}
          readOnly={busy}
          error={dpaDayProblem(p.form, p.today)}
          onChange={(e) => p.onChange("checkedOn", e.target.value)}
        />
        <TextField
          label="確かめた中身"
          name="checked_note"
          required
          maxLength={DPA_NOTE_MAX}
          value={p.form.note}
          readOnly={busy}
          onChange={(e) => p.onChange("note", e.target.value)}
        />
        {phase === "idle" ? (
          <Note>置いただけでは会社に出ません。次に新しい版を出した時に会社に出ます。</Note>
        ) : (
          <div role="status">
            <Note>{DPA_PHASE_TEXT[phase]}</Note>
          </div>
        )}
      </Stack>
    </Dialog>
  );
}
