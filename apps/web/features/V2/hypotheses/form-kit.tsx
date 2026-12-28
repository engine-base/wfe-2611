"use client";
// 仮説と施策・自分の目標（K-2054）の小窓の共通の枠と欄。見た目だけ（口を呼ばない）。
//   いつ出すか：右の面や題の横の操作を押した時。どの形で出すか：題・欄・いちばん下に「やめる」と送る物。
//   押した後：答えを待つ間は押せない。口が断ったら小窓を開いたまま、欄の下に訳を出す（欄の無い訳は末に 1 行）
import { useState, type ReactNode } from "react";
import { Button, DateField, Dialog, KSelect, TextArea, TextField, type KOption } from "@/components/k";
import { Note, Stack } from "@/features/V2/parts";
import { onClosed } from "@/features/V2/soon";
import { numberIn } from "./words";

/** 口か画面の確かめの断り */
export interface FormError {
  fields: Readonly<Record<string, string>>;
  text?: string;
}
export interface FormBase {
  busy: boolean;
  error: FormError | null;
  onClose: () => void;
}
type Values = Readonly<Record<string, string>>;
export type Body = Record<string, unknown>;

const NUMBER = "数字で入れてください";
const NEEDED = "入れてください";

export interface Fields {
  values: Values;
  set: (key: string, value: string) => void;
  errorOf: (key: string) => string | null;
  /** 欄の下に出ていない断りの文 */
  rest: string | null;
  /** 要る欄と数の欄を確かめる。通れば true */
  check: (required: readonly string[], numbers: readonly string[]) => boolean;
}

/** 欄の値と、欄ごとの訳。prefix は口が返す欄の名前の頭（measure. など）を外すため */
export function useFields(init: Values, error: FormError | null): Fields {
  const [values, setValues] = useState<Values>(init);
  const [own, setOwn] = useState<Values>({});
  const said = error?.fields ?? {};
  const names = Object.keys(values);
  const unseen = Object.keys(said).filter((k) => !names.includes(k));
  return {
    values,
    set: (key, value) => {
      setValues((v) => ({ ...v, [key]: value }));
      setOwn((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)));
    },
    errorOf: (key) => own[key] ?? said[key] ?? null,
    rest: error?.text ?? (unseen[0] ? (said[unseen[0]] ?? null) : null),
    check: (required, numbers) => {
      const bad = [
        ...required.filter((k) => (values[k] ?? "").trim() === "").map((k) => [k, NEEDED] as const),
        ...numbers.filter((k) => numberIn(values[k] ?? "") === undefined).map((k) => [k, NUMBER] as const),
      ];
      setOwn(Object.fromEntries(bad));
      return bad.length === 0;
    },
  };
}

/** 字の欄 → 口に送る値（空は null） */
export const textIn = (v: string | undefined): string | null => (v ?? "").trim() || null;
export const numIn = (v: string | undefined): number | null => numberIn(v ?? "") ?? null;
/** 口の値 → 欄の字 */
export const inText = (v: string | number | null | undefined): string =>
  v === null || v === undefined ? "" : String(v);

export function FormDialog(
  p: FormBase & {
    title: string;
    target?: string;
    go: string;
    rest: string | null;
    onGo: () => void;
    children: ReactNode;
  },
) {
  return (
    <Dialog
      open
      onOpenChange={onClosed(p.onClose)}
      title={p.title}
      {...(p.target ? { target: p.target } : {})}
      actions={
        <>
          <Button variant="ghost" onClick={p.onClose}>
            やめる
          </Button>
          <Button loading={p.busy} onClick={p.onGo}>
            {p.go}
          </Button>
        </>
      }
    >
      <Stack>
        {p.children}
        {p.rest ? (
          <p className="k-err" role="alert">
            {p.rest}
          </p>
        ) : null}
      </Stack>
    </Dialog>
  );
}

interface One {
  f: Fields;
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
}
export function Line({
  f,
  name,
  label,
  required = false,
  hint,
  numeric = false,
  max,
}: One & { numeric?: boolean; max?: number }) {
  return (
    <TextField
      name={name}
      label={label}
      required={required}
      value={f.values[name] ?? ""}
      onChange={(e) => f.set(name, e.target.value)}
      error={f.errorOf(name)}
      {...(hint ? { description: hint } : {})}
      {...(numeric ? { inputMode: "decimal" as const } : {})}
      {...(max ? { maxLength: max } : {})}
    />
  );
}
export function Lines({ f, name, label, required = false, hint, max }: One & { max?: number }) {
  return (
    <TextArea
      name={name}
      label={label}
      required={required}
      rows={3}
      value={f.values[name] ?? ""}
      onChange={(e) => f.set(name, e.target.value)}
      error={f.errorOf(name)}
      {...(hint ? { description: hint } : {})}
      {...(max ? { maxLength: max } : {})}
    />
  );
}
export function Day({ f, name, label, required = false, today }: One & { today: string }) {
  return (
    <DateField
      name={name}
      label={label}
      required={required}
      today={today}
      value={(f.values[name] ?? "") || null}
      onChange={(d) => f.set(name, d ?? "")}
      error={f.errorOf(name)}
      clearable={!required}
    />
  );
}
export function Pick({ f, name, label, required = false, options }: One & { options: readonly KOption[] }) {
  return (
    <KSelect
      name={name}
      label={label}
      required={required}
      options={options}
      searchable
      value={(f.values[name] ?? "") || null}
      onChange={(v) => f.set(name, v ?? "")}
      error={f.errorOf(name)}
    />
  );
}
export { Note };
