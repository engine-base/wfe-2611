"use client";
// 台帳の 1 件の小窓（K-2064）：「〈台帳の名前〉を足す」と「直接編集」が同じ物を使う。欄は台帳の形の項目から作る（台帳ごとに画面を作らない・D-039）。
//   外枠はチケットの設定の「足す」小窓と同じ部品（AddDialog）・欄は共通の部品。入れた値と入力の確かめは小窓が持ち、口は呼ばない（決めた値を入れ物に渡す）。
//   段階は足す時だけ選ぶ。直す時の段階は「次の段階へ」で動かす
import { useState } from "react";
import {
  Button,
  KSelect,
  TextArea,
  TextField,
  TextLink,
  type ColorKey,
  type ColorLook,
  type KOption,
} from "@/components/k";
import { AddDialog } from "@/features/F9/settings/settings-dialogs";
import { Note } from "@/features/V2/parts";
import type { PersonA } from "./answer";
import { checkForm, hasOptions, noStageText, type FormErrors, type FormField } from "./record-form-shape";
import type { FormSpec, FormValues } from "./record-form-shape";

/** 選ばない（空に戻す）選び肢の値 */
const NONE = "__none__";
/** 色は record-form-shape.ts が colorOf で決めた鍵 */
const stageLook = (name: string, color: ColorKey): ColorLook => ({ kind: "stage", name, color });

/** 「メンバー」の欄の選び肢と、その読み方 */
export interface FormPeople {
  list: readonly PersonA[];
  state: "loading" | "ok" | "failed";
  onRetry?: () => void;
}
export interface RecordFormProps {
  title: string;
  submitLabel?: string;
  spec: FormSpec;
  init: FormValues;
  /** 直す小窓か（段階を出さない・変えた欄だけ確かめる） */
  edit?: boolean;
  people: FormPeople;
  /** いまの担当（選べる人の並びに居なくても、欄に名前を出す） */
  owner?: PersonA | null;
  busy?: boolean;
  /** 口の断り（小窓の上の赤い箱・欄の下） */
  notice?: string | undefined;
  apiErrors?: FormErrors;
  /** 段階が無い台帳の時の「台帳の形を決める」の行き先（形を変えられる人だけ） */
  stagesHref?: string;
  onDone: (v: FormValues) => void;
  onClose: () => void;
}

const plain = (value: string, name: string): KOption => ({ value, label: name, look: { kind: "plain", name } });

function FieldInput(p: {
  f: FormField;
  value: string;
  error: string | undefined;
  people: FormPeople;
  owner: PersonA | null | undefined;
  onChange: (v: string) => void;
}) {
  const { f, value } = p;
  const common = { name: `field-${f.id}`, required: f.required, error: p.error ?? null };
  if (f.type === "member" || f.column === "owner") {
    const here = p.people.list.some((m) => m.id === value);
    const known = p.owner?.id === value ? p.owner : { id: value, name: "いまは選べない人" };
    const list = value === "" || here || p.people.state !== "ok" ? p.people.list : [known, ...p.people.list];
    const options: KOption[] = [
      ...(f.required ? [] : [plain(NONE, "なし")]),
      ...list.map((m): KOption => ({ value: m.id, label: m.name, look: { kind: "person", id: m.id, name: m.name } })),
    ];
    const failed = p.people.state === "failed";
    return (
      <>
        <KSelect
          label={f.name}
          {...common}
          options={options}
          value={value || null}
          searchable
          placeholder={p.people.state === "loading" ? "読んでいます" : "選んでください"}
          onChange={(v) => p.onChange(v === null || v === NONE ? "" : v)}
          {...(failed ? { error: "メンバーを読めませんでした。読み直すと選べます" } : {})}
        />
        {failed && p.people.onRetry ? (
          <Button variant="outlined" size="sm" onClick={p.people.onRetry}>
            メンバーをもう一度読む
          </Button>
        ) : null}
      </>
    );
  }
  if (hasOptions(f)) {
    const options = f.options ?? [];
    // 形から外した選び肢の値が残っている 1 件：いまの値も出す（黙って空にしない）
    const list = value === "" || options.includes(value) ? options : [value, ...options];
    return (
      <KSelect
        label={f.name}
        {...common}
        options={[...(f.required ? [] : [plain(NONE, "なし")]), ...list.map((o) => plain(o, o))]}
        value={value || null}
        placeholder="選んでください"
        onChange={(v) => p.onChange(v === null || v === NONE ? "" : v)}
      />
    );
  }
  const money = f.column === "amount" || f.type === "money";
  const unit = money ? "（円）" : f.type === "percent" ? "（%）" : "";
  return (
    <TextField
      label={`${f.name}${unit}`}
      {...common}
      value={value}
      onChange={(e) => p.onChange(e.target.value)}
      {...(f.type === "date" ? { type: "date" } : {})}
      {...(f.type === "link" ? { inputMode: "url" as const, placeholder: "https://" } : {})}
      {...(money ? { inputMode: "numeric" as const } : f.type === "percent" ? { inputMode: "decimal" as const } : {})}
    />
  );
}

export function RecordFormDialog(p: RecordFormProps) {
  const [v, setV] = useState<FormValues>(p.init);
  const [errors, setErrors] = useState<FormErrors>({});
  const shown: FormErrors = { ...p.apiErrors, ...errors };
  const noStage = !p.edit && p.spec.stages.length === 0;
  const submit = (): void => {
    const bad = checkForm(p.spec, v, p.edit ? p.init : undefined);
    setErrors(bad);
    if (Object.keys(bad).length === 0) p.onDone(v);
  };
  return (
    <AddDialog
      open
      title={p.title}
      notice={noStage ? noStageText() : p.notice}
      busy={p.busy === true}
      {...(p.submitLabel ? { submitLabel: p.submitLabel } : {})}
      onSubmit={submit}
      onClose={p.onClose}
    >
      {noStage && p.stagesHref ? <TextLink href={p.stagesHref}>台帳の形を決める</TextLink> : null}
      <TextField
        label={p.spec.titleLabel}
        name="record-title"
        value={v.title}
        required
        error={shown["title"] ?? null}
        onChange={(e) => setV({ ...v, title: e.target.value })}
      />
      {p.edit || noStage ? null : (
        <KSelect
          label="段階"
          name="record-stage"
          options={p.spec.stages.map((s) => ({
            value: s.id,
            label: s.name,
            look: stageLook(s.name, s.color),
          }))}
          value={v.stage}
          error={shown["stage"] ?? null}
          onChange={(id) => (id ? setV({ ...v, stage: id }) : undefined)}
        />
      )}
      {p.spec.fields.map((f) => (
        <FieldInput
          key={f.id}
          f={f}
          value={v.fields[f.id] ?? ""}
          error={shown[f.id]}
          people={p.people}
          owner={p.owner}
          onChange={(next) => setV({ ...v, fields: { ...v.fields, [f.id]: next } })}
        />
      ))}
      <TextArea
        label="本文"
        name="record-body"
        value={v.body}
        rows={4}
        error={shown["body"] ?? null}
        onChange={(e) => setV({ ...v, body: e.target.value })}
      />
      {p.edit ? <Note>段階は「次の段階へ」で動かします。</Note> : null}
    </AddDialog>
  );
}
