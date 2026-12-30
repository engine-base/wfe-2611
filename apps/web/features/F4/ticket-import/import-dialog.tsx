"use client";
// 一覧の「CSV で取り込む」の小窓（K-2067・D-219）。値を受け取って描くだけ（口は use-ticket-import.tsx が呼ぶ）。
//   段の形と部品は台帳の「リストを取り込む」（features/V2/records/list-import.tsx）と同じ：
//   1 ファイルを入れる → 2 列を合わせる → 3 中身を確かめる（入る行・入らない行と訳）→ 4 結果。3 で押すまで 1 件も入らない
import { Button, Callout, Dialog, KSelect, Select, TextField, TextLink } from "@/components/k";
import { jstToday } from "@/features/F7/due/due-dates";
import type { NameItem } from "@/features/F7/saved/use-list-names";
import { CsvFile } from "@/features/V2/csv-file";
import { Card, Grid, Item, KV, List, Note, Stack, Steps } from "@/features/V2/parts";
import type { ImportAnswer, ImportRow } from "./answer";
import { FIELDS, columnLabel, type FieldKey, type Mapping } from "./columns";

export type ImportStep = "file" | "map" | "check" | "done";
const STEPS: readonly ImportStep[] = ["file", "map", "check", "done"];
const STEP_NAMES = ["ファイルを入れる", "列を合わせる", "中身を確かめる", "結果"] as const;

export interface ImportFile {
  name: string;
  columns: readonly string[];
  /** 行の数 */
  lines: number;
  backlog: boolean;
}
/** 列を合わせる段で決める物 */
export interface ImportChoice {
  scope: string | null;
  mapping: Mapping;
  kind: string | null;
  assignee: string | null;
  due: string;
  onUnknown: "skip" | "default";
}
export interface ImportDialogProps {
  step: ImportStep;
  file: ImportFile | null;
  choice: ImportChoice;
  /** 書けるグループ */
  scopes: readonly NameItem[];
  kinds: readonly NameItem[];
  people: readonly NameItem[];
  /** 下見か結果 */
  answer: ImportAnswer | null;
  busy: boolean;
  error: string | null;
  onFile: (file: File) => void;
  onChoice: (next: Partial<ImportChoice>) => void;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}

const NONE = "none";
const orNone = (label: string, all: readonly NameItem[]) => [
  { value: NONE, label },
  ...all.map((x) => ({ value: x.id, label: x.name })),
];
const pickOf = (v: string | null): string | null => (v === NONE ? null : v);

function FileStep({ file, onFile }: ImportDialogProps) {
  return (
    <>
      <CsvFile
        title="ここに CSV を落とす、または選ぶ"
        note="Backlog の課題の書き出しと、1 行目が列の名前の CSV を入れられます（2 MB まで）"
        inputLabel="取り込む CSV のファイル"
        picked={file !== null}
        onFile={onFile}
      />
      {file ? <KV items={[{ k: "入れるファイル", v: `${file.name}（${file.lines} 行）` }]} /> : null}
    </>
  );
}

/** 空の時に入れる値と、使えない値の扱い */
function Fallbacks({ choice, kinds, people, onChoice }: ImportDialogProps) {
  return (
    <Card title="CSV に値が無い時">
      <Grid>
        <Select
          label="空の時の種別"
          name="import_kind"
          options={orNone("決めない（その行は入れない）", kinds)}
          value={choice.kind ?? NONE}
          onValueChange={(v) => onChoice({ kind: pickOf(v) })}
        />
        <KSelect
          label="空の時の担当者"
          name="import_assignee"
          searchable
          options={[
            {
              value: NONE,
              label: "決めない（その行は入れない）",
              look: { kind: "plain", name: "決めない（その行は入れない）" },
            },
            ...people.map((p) => ({
              value: p.id,
              label: p.name,
              look: { kind: "person" as const, id: p.id, name: p.name },
            })),
          ]}
          value={choice.assignee ?? NONE}
          onChange={(v) => onChoice({ assignee: pickOf(v) })}
        />
        <TextField
          label="空の時の期限"
          name="import_due"
          type="date"
          min={jstToday(new Date())}
          value={choice.due}
          onChange={(e) => onChoice({ due: e.target.value })}
        />
        <Select
          label="使えない値が在った時"
          name="import_unknown"
          options={[
            { value: "skip", label: "その行を入れない" },
            { value: "default", label: "上の値か空に替えて入れる" },
          ]}
          value={choice.onUnknown}
          onValueChange={(v) => onChoice({ onUnknown: v === "default" ? "default" : "skip" })}
        />
      </Grid>
      <Note>使えない値は、会社に無い担当者や状態、読めない日付、過ぎた期限などです</Note>
    </Card>
  );
}

function MapStep(p: ImportDialogProps) {
  const { file, choice, scopes, onChoice } = p;
  const columns = file?.columns ?? [];
  const options = [
    { value: NONE, label: "使わない" },
    ...columns.map((c, i) => ({ value: String(i), label: columnLabel(c, i) })),
  ];
  const set = (key: FieldKey, v: string | null) =>
    onChoice({ mapping: { ...choice.mapping, [key]: v === null || v === NONE ? null : Number(v) } });
  return (
    <>
      <KV items={[{ k: "入れるファイル", v: `${file?.name ?? ""}（${file?.lines ?? 0} 行）` }]} />
      <Select
        label="入れるグループ"
        name="import_scope"
        required
        options={scopes.map((s) => ({ value: s.id, label: s.name }))}
        value={choice.scope}
        onValueChange={(v) => onChoice({ scope: v })}
      />
      <Card title="CSV の列">
        {file?.backlog ? <Note>Backlog の書き出しなので、列を自動で合わせました</Note> : null}
        <Grid>
          {FIELDS.map((f) => {
            const at = choice.mapping[f.key];
            return (
              <Select
                key={f.key}
                label={`${f.label}の列`}
                name={`import_col_${f.key}`}
                required={f.key === "title"}
                options={options}
                value={at === null ? NONE : String(at)}
                onValueChange={(v) => set(f.key, v)}
              />
            );
          })}
        </Grid>
      </Card>
      <Fallbacks {...p} />
      <Note>次の段で中身を確かめます。「取り込む」を押すまで、チケットは 1 件も増えません</Note>
    </>
  );
}

const rowTitle = (r: ImportRow): string => `${r.line} 行目　${r.title === "" ? "（題名なし）" : r.title}`;
/** 入る行の値の 1 行（種別・担当者・期限・状態・優先度）と、替えた値 */
function rowNote(r: ImportRow): string {
  const vals = [
    r.kind,
    r.assignee,
    r.due_on === null ? null : `期限 ${r.due_on}`,
    r.stage,
    r.priority === null ? null : `優先度 ${r.priority}`,
  ].filter((v): v is string => v !== null && v !== "");
  return [vals.join("・"), ...r.notes].filter((s) => s !== "").join(" ／ ");
}

function Refused({ label, rows }: { label: string; rows: readonly ImportRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Card title={`${label}（${rows.length} 件）`}>
      <List label={label}>
        {rows.map((r) => (
          <Item key={r.line} title={rowTitle(r)} note={r.reason} tone="warning" />
        ))}
      </List>
    </Card>
  );
}

function CheckStep({ file, answer, scopes, choice }: ImportDialogProps) {
  if (!answer) return null;
  const good = answer.rows.filter((r) => r.ok);
  return (
    <>
      <KV
        items={[
          { k: "入れるファイル", v: `${file?.name ?? ""}（${answer.total} 行）` },
          { k: "入れるグループ", v: scopes.find((s) => s.id === choice.scope)?.name ?? "" },
          { k: "入る行", v: `${answer.ok_count} 件` },
          { k: "入らない行", v: `${answer.error_count} 件` },
        ]}
      />
      {answer.ok_count === 0 ? (
        <Callout tone="warn">入れられる行がありません。列の合わせ方か、CSV を直してください</Callout>
      ) : null}
      <Refused label="入らない行" rows={answer.rows.filter((r) => !r.ok)} />
      {good.length > 0 ? (
        <Card title={`入る行（${good.length} 件）`}>
          <List label="入る行">
            {good.map((r) => (
              <Item key={r.line} title={rowTitle(r)} note={rowNote(r)} />
            ))}
          </List>
        </Card>
      ) : null}
    </>
  );
}

function DoneStep({ answer }: ImportDialogProps) {
  if (!answer) return null;
  const good = answer.rows.filter((r) => r.ok);
  return (
    <>
      <Callout tone={answer.error_count > 0 ? "warn" : "info"}>
        {answer.error_count > 0
          ? `${answer.ok_count} 件を取り込みました。${answer.error_count} 件は入りませんでした`
          : `${answer.ok_count} 件を取り込みました`}
      </Callout>
      <Refused label="入らなかった行" rows={answer.rows.filter((r) => !r.ok)} />
      {good.length > 0 ? (
        <Card title={`入ったチケット（${good.length} 件）`}>
          <List label="入ったチケット">
            {good.map((r) => (
              <Item
                key={r.line}
                title={r.id ? <TextLink href={`/tickets/${r.id}`}>{`${r.number ?? ""} ${r.title}`}</TextLink> : r.title}
                note={r.notes.length > 0 ? r.notes.join(" ／ ") : undefined}
              />
            ))}
          </List>
        </Card>
      ) : null}
    </>
  );
}

const canNext = (p: ImportDialogProps): boolean => {
  if (p.busy || p.file === null) return false;
  if (p.step === "map") return p.choice.scope !== null && p.choice.mapping.title !== null;
  return p.step !== "check" || (p.answer?.ok_count ?? 0) > 0;
};
const nextLabel = (p: ImportDialogProps): string => {
  if (p.step === "file") return "次へ";
  return p.step === "map" ? "中身を確かめる" : `${p.answer?.ok_count ?? 0} 件を取り込む`;
};

function Actions(p: ImportDialogProps) {
  if (p.step === "done") return <Button onClick={p.onClose}>閉じる</Button>;
  return (
    <>
      <Button variant="ghost" disabled={p.busy} onClick={p.onClose}>
        やめる
      </Button>
      {p.step === "file" ? null : (
        <Button variant="outlined" disabled={p.busy} onClick={p.onBack}>
          戻る
        </Button>
      )}
      <Button loading={p.busy} disabled={!canNext(p)} onClick={p.onNext}>
        {nextLabel(p)}
      </Button>
    </>
  );
}

export function TicketImportDialog(p: ImportDialogProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // 答えを待つ間は閉じない（取り込めたかが分からなくなる）
        if (!open && !p.busy) p.onClose();
      }}
      size="connect"
      title="CSV で取り込む"
      subtitle="CSV の 1 行を 1 枚のチケットにします。中身を確かめてから入れます"
      actions={<Actions {...p} />}
    >
      <Stack>
        <Steps items={STEP_NAMES} now={STEPS.indexOf(p.step)} />
        {p.error ? <Callout tone="danger">{p.error}</Callout> : null}
        {p.step === "file" ? <FileStep {...p} /> : null}
        {p.step === "map" ? <MapStep {...p} /> : null}
        {p.step === "check" ? <CheckStep {...p} /> : null}
        {p.step === "done" ? <DoneStep {...p} /> : null}
      </Stack>
    </Dialog>
  );
}
